# Labs media: preparing and validating images

Implements the "sanitise-then-upload helper" and "build gate" from `IMAGE-SANITISING-PROPOSAL.md` with the owner's M2 limits.

## Rules

- Formats: JPEG (`.jpg`), PNG (`.png`), WebP (`.webp`). SVG, GIF, animation and anything else are rejected.
- No EXIF, GPS, XMP, IPTC, ICC, text or time metadata.
- Longest side at most 2560 px. File at most 2 MB (2 097 152 bytes).
- File name: lowercase kebab-case, `^[a-z0-9]+(-[a-z0-9]+)*\.(jpg|png|webp)$`.

## Before upload (prevention): `scripts/labs-prepare-image.py`

Requires Python 3 and Pillow.

```sh
python3 scripts/labs-prepare-image.py ~/Pictures/IMG_1234.JPG --name my-cover --out-dir ~/labs-outbox
```

Upload only the file written to the outbox. The helper decodes the input (format is detected from content, not the extension), applies EXIF orientation, rebuilds the image from raw pixels so no metadata can carry over, converts an embedded ICC profile to sRGB, scales to 2560 px, re-encodes (lowering quality stepwise for JPEG/WebP to fit 2 MB), and decodes the result again to verify format, dimensions, size and absence of metadata. Transparency is kept for PNG/WebP; JPEG output is flattened onto white. It writes atomically, refuses to overwrite without `--force`, and on any failure (corrupt, animated, wrong type, cannot fit 2 MB, residual metadata) exits non-zero and leaves no output. A PNG that cannot fit 2 MB fails with advice to use `--format webp` or `jpeg`.

## After commit (detection): `scripts/labs-media-check.mjs`

`node scripts/labs-media-check.mjs content/labs/media` runs in the `labs-checks` workflow before the build. It is zero-dependency and structural: file signature and container validity (PNG CRCs and pixel-data length, JPEG segment stream and end marker, WebP RIFF and bitstream header), dimensions, size, name, and an allowlist of segments/chunks (anything carrying metadata is rejected). It does not decode pixels. PNG pixel data is inflated only after the header is valid and within 2560 px, with output capped at the exact expected size (Adam7 included), so a decompression bomb is rejected without large allocations; duplicate IHDR/PLTE/tRNS/sRGB/gAMA, non-contiguous IDAT, unsupported interlace/compression and missing PLTE fail closed. A missing media directory passes.

## Limits you must know

- Sveltia uploads straight from the browser to GitHub. CI runs after the bytes are in the repository, so the gate fails the pull request and blocks publication but cannot un-expose a blob. Only the helper prevents exposure; editors must use it.
- The gate runs in `labs-checks` (PR-controlled code, unprivileged). It is a regression check, not the authoritative publication decision (`labs-policy`).
- The build does not re-encode images at publish time. The gate and helper make unclean media unmergeable instead.
- `labs-checks` installs Pillow 12.3.0 into a throwaway venv with `--require-hashes --only-binary=:all: --no-deps` (`scripts/requirements-labs-media.txt`, hashes for CPython 3.12–3.14 x86_64 manylinux wheels) and runs `tests/test_prepare_image.py`. The step fails if any helper test is skipped, so a missing Pillow cannot pass silently. The test file itself still skips when Pillow is absent so a plain local `python3 -m unittest` does not error. The Node gate tests (`tests/labs/media-check.test.mjs`) always run. Intentional skips elsewhere: the 6 live-URL routing tests (need `BASE_URL`) and the env-gated preview-export test.
- An incident (private photo pushed to a public branch) still requires closing the PR, deleting the branch and asking GitHub Support to purge `refs/pull/*`.
