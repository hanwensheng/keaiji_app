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
python3 - "$IMAGES_DIR/icon.png" "$IMAGES_DIR/ios-icon.png" <<'PY'
import pathlib
import struct
import sys
import zlib

src_path = pathlib.Path(sys.argv[1])
out_path = pathlib.Path(sys.argv[2])
data = src_path.read_bytes()
pos = 8
width = height = None
idat = bytearray()

while pos < len(data):
    length = struct.unpack(">I", data[pos:pos + 4])[0]
    chunk_type = data[pos + 4:pos + 8]
    chunk_data = data[pos + 8:pos + 8 + length]
    pos += 12 + length

    if chunk_type == b"IHDR":
      width, height = struct.unpack(">II", chunk_data[:8])
    elif chunk_type == b"IDAT":
      idat.extend(chunk_data)
    elif chunk_type == b"IEND":
      break

if width != 1024 or height != 1024:
    raise SystemExit("iOS icon source must be 1024x1024")

raw = zlib.decompress(bytes(idat))
stride = width * 4
rows = []
offset = 0
previous = bytearray(stride)
transparent_color = (255, 254, 242, 255)
min_x, min_y, max_x, max_y = width, height, -1, -1

for y in range(height):
    filter_type = raw[offset]
    offset += 1
    row = bytearray(raw[offset:offset + stride])
    offset += stride

    for x in range(stride):
        left = row[x - 4] if x >= 4 else 0
        up = previous[x]
        upper_left = previous[x - 4] if x >= 4 else 0

        if filter_type == 1:
            row[x] = (row[x] + left) & 255
        elif filter_type == 2:
            row[x] = (row[x] + up) & 255
        elif filter_type == 3:
            row[x] = (row[x] + ((left + up) >> 1)) & 255
        elif filter_type == 4:
            predictor = left + up - upper_left
            pa = abs(predictor - left)
            pb = abs(predictor - up)
            pc = abs(predictor - upper_left)
            row[x] = (row[x] + (left if pa <= pb and pa <= pc else up if pb <= pc else upper_left)) & 255

    for x in range(width):
        alpha = row[x * 4 + 3]
        if alpha:
            min_x = min(min_x, x)
            min_y = min(min_y, y)
            max_x = max(max_x, x)
            max_y = max(max_y, y)

    rows.append(row)
    previous = row

crop_w = max_x - min_x + 1
crop_h = max_y - min_y + 1
out = bytearray(transparent_color * (width * height))
scale = min(width / crop_w, height / crop_h)
out_w = round(crop_w * scale)
out_h = round(crop_h * scale)
off_x = (width - out_w) // 2
off_y = (height - out_h) // 2

for y in range(out_h):
    src_y = min(height - 1, min_y + int(y / scale))
    src_row = rows[src_y]
    for x in range(out_w):
        src_x = min(width - 1, min_x + int(x / scale))
        src_i = src_x * 4
        dst_i = ((off_y + y) * width + off_x + x) * 4
        alpha = src_row[src_i + 3] / 255
        for channel in range(3):
            out[dst_i + channel] = round(src_row[src_i + channel] * alpha + out[dst_i + channel] * (1 - alpha))
        out[dst_i + 3] = 255

def chunk(kind, payload):
    return (
        struct.pack(">I", len(payload)) +
        kind +
        payload +
        struct.pack(">I", zlib.crc32(kind + payload) & 0xFFFFFFFF)
    )

encoded = bytearray()
for y in range(height):
    encoded.append(0)
    start = y * stride
    encoded.extend(out[start:start + stride])

png = (
    b"\\x89PNG\\r\\n\\x1a\\n" +
    chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)) +
    chunk(b"IDAT", zlib.compress(bytes(encoded), 9)) +
    chunk(b"IEND", b"")
)
out_path.write_bytes(png)
PY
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
