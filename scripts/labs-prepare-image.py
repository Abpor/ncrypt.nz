#!/usr/bin/env python3
"""Prepare an image for upload to content/labs/media (nCrypt Labs).

Decodes JPEG/PNG/WebP, applies EXIF orientation, rebuilds the image from raw pixels (so no
EXIF/GPS/XMP/IPTC/ICC/text metadata can survive), resizes the longest side to <= 2560 px,
encodes to <= 2 MB and writes a lowercase kebab-case filename. Fails closed: on any error
nothing is written and the exit status is non-zero. Requires Pillow. Output is re-verified
by decoding it again before it is moved into place.

    python3 scripts/labs-prepare-image.py INPUT [--out-dir DIR] [--name NAME] [--format auto|jpeg|png|webp] [--force]
"""
import argparse
import io
import os
import re
import sys
import tempfile
import unicodedata

MAX_BYTES = 2 * 1024 * 1024
MAX_DIMENSION = 2560
MAX_INPUT_PIXELS = 100_000_000
EXTENSIONS = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}
SUPPORTED_MODES = {"1", "L", "LA", "P", "PA", "RGB", "RGBA", "CMYK"}


class PrepareError(Exception):
    pass


def kebab(text):
    ascii_text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii").lower()
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_text).strip("-")[:80].strip("-")
    if not slug:
        raise PrepareError("cannot derive a safe filename; pass --name")
    return slug


def load(path):
    from PIL import Image, ImageCms, ImageOps, UnidentifiedImageError  # noqa: F401

    Image.MAX_IMAGE_PIXELS = MAX_INPUT_PIXELS
    try:
        with open(path, "rb") as handle:
            data = handle.read(64 * 1024 * 1024 + 1)
        if len(data) > 64 * 1024 * 1024:
            raise PrepareError("input file is larger than 64 MiB")
        image = Image.open(io.BytesIO(data))
        source_format = image.format
        if source_format not in EXTENSIONS:
            raise PrepareError("input is %s, not JPEG, PNG or WebP" % source_format)
        if getattr(image, "n_frames", 1) > 1 or getattr(image, "is_animated", False):
            raise PrepareError("animated images are not supported")
        image.load()
    except PrepareError:
        raise
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError, SyntaxError) as error:
        raise PrepareError("cannot decode input: %s" % error)
    if image.mode not in SUPPORTED_MODES:
        raise PrepareError("unsupported colour mode %s" % image.mode)

    icc = image.info.get("icc_profile")
    image = ImageOps.exif_transpose(image)
    if image.mode == "P" or image.mode == "PA":
        image = image.convert("RGBA" if "transparency" in image.info or image.mode == "PA" else "RGB")
    elif image.mode == "1":
        image = image.convert("L")
    if icc and image.mode in ("RGB", "RGBA", "L", "LA"):
        try:
            src = ImageCms.ImageCmsProfile(io.BytesIO(icc))
            dst = ImageCms.createProfile("sRGB")
            base = image.convert("RGB") if image.mode in ("L", "LA") else image
            alpha = image.getchannel("A") if image.mode in ("RGBA", "LA") else None
            converted = ImageCms.profileToProfile(base.convert("RGB"), src, dst, outputMode="RGB")
            image = converted
            if alpha is not None:
                image.putalpha(alpha)
        except Exception:  # unusable profile: keep pixels as-is rather than guess
            pass
    if image.mode == "CMYK":
        image = image.convert("RGB")
    if image.mode not in ("L", "LA", "RGB", "RGBA"):
        raise PrepareError("unsupported colour mode after conversion: %s" % image.mode)
    return image, source_format


def clean_copy(image):
    """Rebuild from raw pixels: no info dict, EXIF, ICC or XMP can carry over."""
    from PIL import Image

    longest = max(image.size)
    if longest > MAX_DIMENSION:
        scale = MAX_DIMENSION / longest
        image = image.resize((max(1, round(image.width * scale)), max(1, round(image.height * scale))), Image.LANCZOS)
    return Image.frombytes(image.mode, image.size, image.tobytes())


def encode(image, fmt):
    from PIL import Image

    has_alpha = image.mode in ("LA", "RGBA")
    attempts = []
    if fmt == "JPEG":
        flat = image
        if has_alpha:
            flat = Image.new("RGB", image.size, (255, 255, 255))
            flat.paste(image.convert("RGBA"), mask=image.getchannel("A"))
        attempts = [dict(quality=q, optimize=True, progressive=False) for q in (88, 82, 76, 70, 62, 55, 48)]
        image = flat
    elif fmt == "WEBP":
        attempts = [dict(quality=q, method=6) for q in (88, 82, 76, 70, 62, 55, 48)]
    else:
        attempts = [dict(optimize=True)]
    for options in attempts:
        buffer = io.BytesIO()
        image.save(buffer, fmt, **options)
        if buffer.tell() <= MAX_BYTES:
            return buffer.getvalue()
    raise PrepareError("cannot encode %s under %d bytes at %dx%d; try --format webp or jpeg" % (fmt, MAX_BYTES, *image.size))


def verify(data, fmt, expect_alpha):
    from PIL import Image

    if len(data) > MAX_BYTES:
        raise PrepareError("output exceeds size limit")
    image = Image.open(io.BytesIO(data))
    image.load()
    if image.format != fmt or max(image.size) > MAX_DIMENSION:
        raise PrepareError("output verification failed (format or dimensions)")
    leftovers = set(image.info) - {"jfif", "jfif_version", "jfif_unit", "jfif_density", "dpi", "gamma", "srgb", "progressive", "progression", "background", "loop", "duration", "timestamp"}
    if leftovers or image.getexif() or image.info.get("icc_profile"):
        raise PrepareError("output verification failed (residual metadata: %s)" % ", ".join(sorted(map(str, leftovers))))
    if expect_alpha and image.mode not in ("RGBA", "LA", "P"):
        raise PrepareError("output verification failed (transparency lost)")


def prepare(source, out_dir, name=None, fmt="auto", force=False):
    image, source_format = load(source)
    has_alpha = image.mode in ("LA", "RGBA") and image.getchannel("A").getextrema()[0] < 255
    if fmt == "auto":
        target = "PNG" if source_format == "PNG" else source_format
    else:
        target = {"jpeg": "JPEG", "png": "PNG", "webp": "WEBP"}[fmt]
    if not has_alpha and image.mode in ("LA", "RGBA"):
        image = image.convert("L" if image.mode == "LA" else "RGB")
    image = clean_copy(image)
    data = encode(image, target)
    expect_alpha = has_alpha and target != "JPEG"
    verify(data, target, expect_alpha)
    stem = kebab(name if name else os.path.splitext(os.path.basename(source))[0])
    destination = os.path.join(out_dir, "%s.%s" % (stem, EXTENSIONS[target]))
    if os.path.exists(destination) and not force:
        raise PrepareError("%s already exists (use --force to replace)" % destination)
    os.makedirs(out_dir, exist_ok=True)
    handle, temporary = tempfile.mkstemp(dir=out_dir, prefix=".prepare-", suffix=".tmp")
    try:
        with os.fdopen(handle, "wb") as out:
            out.write(data)
        os.replace(temporary, destination)
    except BaseException:
        if os.path.exists(temporary):
            os.unlink(temporary)
        raise
    return destination, len(data), image.size


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("input")
    parser.add_argument("--out-dir", default="content/labs/media")
    parser.add_argument("--name", help="output base name (normalised to lowercase kebab-case)")
    parser.add_argument("--format", choices=["auto", "jpeg", "png", "webp"], default="auto")
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args(argv)
    try:
        import PIL  # noqa: F401
    except ImportError:
        print("labs-prepare-image: Pillow is required (pip install pillow)", file=sys.stderr)
        return 2
    try:
        destination, size, dims = prepare(args.input, args.out_dir, args.name, args.format, args.force)
    except PrepareError as error:
        print("labs-prepare-image: FAILED: %s" % error, file=sys.stderr)
        return 1
    except Exception as error:  # fail closed on anything unexpected
        print("labs-prepare-image: FAILED: unexpected %s: %s" % (type(error).__name__, error), file=sys.stderr)
        return 1
    print("labs-prepare-image: wrote %s (%d bytes, %dx%d)" % (destination, size, *dims))
    return 0


if __name__ == "__main__":
    sys.exit(main())
