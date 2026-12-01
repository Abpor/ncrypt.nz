"""Tests for scripts/labs-prepare-image.py and the Node gate scripts/labs-media-check.mjs.

Synthetic images only. Needs Pillow; skipped (loudly) when it is missing.
"""
import io
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HELPER = ROOT / "scripts" / "labs-prepare-image.py"
GATE = ROOT / "scripts" / "labs-media-check.mjs"

try:
    from PIL import Image
    HAVE_PIL = True
except ImportError:  # pragma: no cover
    HAVE_PIL = False


def run(*args):
    return subprocess.run(args, capture_output=True, text=True)


def gate(directory):
    return run("node", str(GATE), str(directory))


def gps_exif(orientation=1):
    exif = Image.Exif()
    exif[0x0112] = orientation
    exif[0x010F] = "SecretCam"
    exif[0x8825] = {1: "S", 2: (36.0, 51.0, 0.0), 3: "E", 4: (174.0, 46.0, 0.0)}
    return exif


@unittest.skipUnless(HAVE_PIL, "Pillow not installed: helper tests skipped")
class PrepareImageTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.src = Path(self.tmp.name) / "src"
        self.out = Path(self.tmp.name) / "out"
        self.src.mkdir()

    def prepare(self, source, *extra):
        return run(sys.executable, str(HELPER), str(source), "--out-dir", str(self.out), *extra)

    def noisy(self, size, mode="RGB"):
        return Image.frombytes(mode, size, os.urandom(size[0] * size[1] * len(mode)))

    def test_jpeg_metadata_stripped_resized_orientation_fixed(self):
        path = self.src / "My Holiday Photo (GPS).JPG"
        image = Image.new("RGB", (3000, 1000), (200, 10, 10))
        image.paste((10, 10, 200), (0, 0, 100, 100))
        image.save(path, "JPEG", exif=gps_exif(orientation=6))
        raw = path.read_bytes()
        self.assertIn(b"Exif", raw)
        result = self.prepare(path)
        self.assertEqual(result.returncode, 0, result.stderr)
        produced = list(self.out.iterdir())
        self.assertEqual([p.name for p in produced], ["my-holiday-photo-gps.jpg"])
        data = produced[0].read_bytes()
        for needle in (b"Exif", b"SecretCam", b"xmp", b"http://ns.adobe.com"):
            self.assertNotIn(needle, data)
        with Image.open(produced[0]) as out:
            # 3000x1000 rotated by orientation 6 -> 1000x3000, then capped to 2560 on the long side.
            self.assertEqual(max(out.size), 2560)
            self.assertLess(out.size[0], out.size[1])
            self.assertFalse(out.getexif())
        self.assertEqual(gate(self.out).returncode, 0, gate(self.out).stderr)

    def test_png_alpha_preserved_and_text_chunks_removed(self):
        from PIL.PngImagePlugin import PngInfo
        path = self.src / "Logo.png"
        image = Image.new("RGBA", (64, 64), (255, 0, 0, 0))
        image.paste((0, 255, 0, 255), (0, 0, 32, 64))
        info = PngInfo()
        info.add_text("Author", "Private Person")
        image.save(path, "PNG", pnginfo=info)
        self.assertIn(b"Private Person", path.read_bytes())
        self.assertEqual(self.prepare(path).returncode, 0)
        out = self.out / "logo.png"
        self.assertNotIn(b"Private Person", out.read_bytes())
        with Image.open(out) as result:
            self.assertEqual(result.mode, "RGBA")
            self.assertEqual(result.getpixel((63, 0))[3], 0)
            self.assertEqual(result.getpixel((0, 0))[3], 255)
        self.assertEqual(gate(self.out).returncode, 0)

    def test_webp_with_exif_and_xmp(self):
        path = self.src / "shot.webp"
        Image.new("RGB", (80, 40), (1, 2, 3)).save(path, "WEBP", exif=gps_exif().tobytes(), xmp=b"<x:xmpmeta/>")
        self.assertIn(b"EXIF", path.read_bytes())
        self.assertEqual(self.prepare(path).returncode, 0)
        out = (self.out / "shot.webp").read_bytes()
        self.assertNotIn(b"EXIF", out)
        self.assertNotIn(b"XMP ", out)
        self.assertEqual(gate(self.out).returncode, 0)

    def test_oversize_output_is_reencoded_under_2mb_or_fails_closed(self):
        path = self.src / "noise.jpg"
        self.noisy((2400, 2400)).save(path, "JPEG", quality=100)
        self.assertGreater(path.stat().st_size, 2 * 1024 * 1024)
        result = self.prepare(path)
        if result.returncode == 0:
            self.assertLessEqual((self.out / "noise.jpg").stat().st_size, 2 * 1024 * 1024)
            self.assertEqual(gate(self.out).returncode, 0)
        else:
            self.assertEqual(list(self.out.glob("*")) if self.out.exists() else [], [])

    def test_png_that_cannot_fit_fails_closed_without_output(self):
        path = self.src / "noise.png"
        self.noisy((1800, 1800)).save(path, "PNG")
        result = self.prepare(path)
        self.assertEqual(result.returncode, 1)
        self.assertIn("FAILED", result.stderr)
        self.assertEqual(list(self.out.glob("*")) if self.out.exists() else [], [])

    def test_non_image_and_wrong_format_fail_closed(self):
        for name, content in (("fake.jpg", b"not an image"), ("page.png", b"<svg xmlns='http://www.w3.org/2000/svg'/>"), ("empty.png", b"")):
            path = self.src / name
            path.write_bytes(content)
            result = self.prepare(path)
            self.assertEqual(result.returncode, 1, name)
            self.assertIn("FAILED", result.stderr)
        buffer = io.BytesIO()
        Image.new("RGB", (4, 4)).save(buffer, "GIF")
        (self.src / "anim.png").write_bytes(buffer.getvalue())
        self.assertEqual(self.prepare(self.src / "anim.png").returncode, 1)
        self.assertEqual(list(self.out.glob("*")) if self.out.exists() else [], [])

    def test_truncated_image_fails_closed(self):
        path = self.src / "cut.jpg"
        self.noisy((300, 300)).save(path, "JPEG")
        path.write_bytes(path.read_bytes()[:400])
        self.assertEqual(self.prepare(path).returncode, 1)
        self.assertEqual(list(self.out.glob("*")) if self.out.exists() else [], [])

    def test_filename_normalised_and_no_silent_overwrite(self):
        path = self.src / "x.png"
        Image.new("RGB", (4, 4)).save(path, "PNG")
        self.assertEqual(self.prepare(path, "--name", "  Café--Ünïcode__Shot ../../etc").returncode, 0)
        self.assertEqual([p.name for p in self.out.iterdir()], ["cafe-unicode-shot-etc.png"])
        self.assertEqual(self.prepare(path, "--name", "cafe unicode shot etc").returncode, 1)
        self.assertEqual(self.prepare(path, "--name", "cafe unicode shot etc", "--force").returncode, 0)
        self.assertEqual(self.prepare(path, "--name", "***").returncode, 1)

    def test_gate_rejects_unprepared_originals(self):
        bad = Path(self.tmp.name) / "bad"
        bad.mkdir()
        Image.new("RGB", (64, 64)).save(bad / "gps.jpg", "JPEG", exif=gps_exif())
        Image.new("RGB", (64, 64)).save(bad / "Bad Name.png", "PNG")
        Image.new("RGB", (3000, 10)).save(bad / "wide.webp", "WEBP")
        Image.new("RGB", (8, 8)).save(bad / "anim.gif", "GIF")
        (bad / "vector.svg").write_text("<svg xmlns='http://www.w3.org/2000/svg'><script>1</script></svg>")
        result = gate(bad)
        self.assertEqual(result.returncode, 1)
        for name in ("gps.jpg", "Bad Name.png", "wide.webp", "anim.gif", "vector.svg"):
            self.assertIn(name, result.stderr)


if __name__ == "__main__":
    unittest.main()
