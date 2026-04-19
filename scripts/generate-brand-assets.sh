#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
IMAGES_DIR="$ROOT_DIR/assets/images"
DESKTOP_DIR="$ROOT_DIR/assets/desktop-icons"
SOURCE_SVG="$IMAGES_DIR/keaiji-logo-source.svg"
ADAPTIVE_SVG="$IMAGES_DIR/keaiji-logo-adaptive.svg"
TMP_DIR="$(mktemp -d)"
ICONSET_DIR="$TMP_DIR/keaiji-logo.iconset"

cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

mkdir -p "$DESKTOP_DIR" "$ICONSET_DIR"

command -v rsvg-convert >/dev/null 2>&1 || {
  echo "rsvg-convert is required but was not found." >&2
  exit 1
}

command -v iconutil >/dev/null 2>&1 || {
  echo "iconutil is required but was not found." >&2
  exit 1
}

render_png() {
  local svg_path="$1"
  local output_path="$2"
  local size="$3"

  rsvg-convert \
    --keep-aspect-ratio \
    --width "$size" \
    --height "$size" \
    "$svg_path" \
    > "$output_path"
}

render_png "$SOURCE_SVG" "$IMAGES_DIR/keaiji-logo-source.png" 1024
cp "$IMAGES_DIR/keaiji-logo-source.png" "$IMAGES_DIR/icon.png"
cp "$IMAGES_DIR/keaiji-logo-source.png" "$IMAGES_DIR/splash-icon.png"
render_png "$SOURCE_SVG" "$IMAGES_DIR/favicon.png" 256

render_png "$ADAPTIVE_SVG" "$IMAGES_DIR/android-icon-foreground.png" 1024
cp "$IMAGES_DIR/android-icon-foreground.png" "$IMAGES_DIR/android-icon-monochrome.png"

for size in 16 32 48 64 128 256 512 1024; do
  render_png "$SOURCE_SVG" "$DESKTOP_DIR/keaiji-logo-${size}.png" "$size"
done

cp "$DESKTOP_DIR/keaiji-logo-16.png" "$ICONSET_DIR/icon_16x16.png"
cp "$DESKTOP_DIR/keaiji-logo-32.png" "$ICONSET_DIR/icon_16x16@2x.png"
cp "$DESKTOP_DIR/keaiji-logo-32.png" "$ICONSET_DIR/icon_32x32.png"
cp "$DESKTOP_DIR/keaiji-logo-64.png" "$ICONSET_DIR/icon_32x32@2x.png"
cp "$DESKTOP_DIR/keaiji-logo-128.png" "$ICONSET_DIR/icon_128x128.png"
cp "$DESKTOP_DIR/keaiji-logo-256.png" "$ICONSET_DIR/icon_128x128@2x.png"
cp "$DESKTOP_DIR/keaiji-logo-256.png" "$ICONSET_DIR/icon_256x256.png"
cp "$DESKTOP_DIR/keaiji-logo-512.png" "$ICONSET_DIR/icon_256x256@2x.png"
cp "$DESKTOP_DIR/keaiji-logo-512.png" "$ICONSET_DIR/icon_512x512.png"
cp "$DESKTOP_DIR/keaiji-logo-1024.png" "$ICONSET_DIR/icon_512x512@2x.png"

iconutil -c icns "$ICONSET_DIR" -o "$DESKTOP_DIR/keaiji-logo.icns"

python3 - "$DESKTOP_DIR" <<'PY'
import pathlib
import struct
import sys

desktop_dir = pathlib.Path(sys.argv[1])
sizes = [16, 32, 48, 64, 128, 256]
images = []
for size in sizes:
    path = desktop_dir / f"keaiji-logo-{size}.png"
    images.append((size, path.read_bytes()))

entries = []
offset = 6 + 16 * len(images)
for size, data in images:
    ico_size = 0 if size >= 256 else size
    entries.append(
        struct.pack(
            "<BBBBHHII",
            ico_size,
            ico_size,
            0,
            0,
            1,
            32,
            len(data),
            offset,
        )
    )
    offset += len(data)

with (desktop_dir / "keaiji-logo.ico").open("wb") as f:
    f.write(struct.pack("<HHH", 0, 1, len(images)))
    for entry in entries:
        f.write(entry)
    for _, data in images:
        f.write(data)
PY

echo "Brand assets generated in:"
echo "  $IMAGES_DIR"
echo "  $DESKTOP_DIR"
