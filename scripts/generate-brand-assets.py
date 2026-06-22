from __future__ import annotations

import subprocess
import tempfile
from pathlib import Path
from typing import Iterable

from PIL import Image


ROOT_DIR = Path(__file__).resolve().parent.parent
IMAGES_DIR = ROOT_DIR / "assets" / "images"
DESKTOP_DIR = ROOT_DIR / "assets" / "desktop-icons"
ANDROID_RES_DIR = ROOT_DIR / "android" / "app" / "src" / "main" / "res"

SOURCE_PATH = IMAGES_DIR / "keaiji-logo-source.svg"


def to_transparent_square(image: Image.Image) -> Image.Image:
    image = image.convert("RGBA")

    if image.width == image.height:
        return image

    size = max(image.width, image.height)
    canvas = Image.new("RGBA", (size, size), (255, 255, 255, 0))
    offset = ((size - image.width) // 2, (size - image.height) // 2)
    canvas.alpha_composite(image, offset)
    return canvas


def load_master_icon() -> Image.Image:
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as temp_output:
        temp_output_path = Path(temp_output.name)

    try:
        subprocess.run(
            [
                "node",
                "-e",
                (
                    "const sharp = require('sharp');"
                    "sharp(process.argv[1])"
                    ".resize({ width: 2048, fit: 'contain' })"
                    ".png()"
                    ".toFile(process.argv[2])"
                    ".catch((error) => { console.error(error); process.exit(1); });"
                ),
                str(SOURCE_PATH),
                str(temp_output_path),
            ],
            cwd=ROOT_DIR,
            check=True,
        )
        image = to_transparent_square(Image.open(temp_output_path))
    finally:
        temp_output_path.unlink(missing_ok=True)

    if image.size == (1024, 1024):
        return image
    return image.resize((1024, 1024), Image.Resampling.LANCZOS)


def save_resized(image: Image.Image, path: Path, size: int, *, format_name: str | None = None) -> None:
    output = image.convert("RGBA").resize((size, size), Image.Resampling.LANCZOS)
    path.parent.mkdir(parents=True, exist_ok=True)
    output.save(path, format=format_name)


def save_opaque_icon(
    image: Image.Image,
    path: Path,
    *,
    size: int = 1024,
    background_color: tuple[int, int, int] = (255, 255, 255),
) -> None:
    output = image.convert("RGBA").resize((size, size), Image.Resampling.LANCZOS)
    background = Image.new("RGBA", output.size, (*background_color, 255))
    background.alpha_composite(output)
    path.parent.mkdir(parents=True, exist_ok=True)
    background.convert("RGB").save(path)


def save_desktop_icons(image: Image.Image) -> None:
    DESKTOP_DIR.mkdir(parents=True, exist_ok=True)

    for size in (16, 32, 48, 64, 128, 256, 512, 1024):
        save_resized(image, DESKTOP_DIR / f"keaiji-logo-{size}.png", size)

    ico_sizes = [(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
    image.save(DESKTOP_DIR / "keaiji-logo.ico", format="ICO", sizes=ico_sizes)
    image.save(DESKTOP_DIR / "keaiji-logo.icns", format="ICNS")


def save_android_native_icons(image: Image.Image) -> None:
    if not ANDROID_RES_DIR.exists():
        return

    for path in iter_android_bitmap_targets("ic_launcher.webp", "ic_launcher_round.webp"):
        width, _ = Image.open(path).size
        save_resized(image, path, width, format_name="WEBP")

    for path in iter_android_bitmap_targets("ic_launcher_foreground.webp", "ic_launcher_monochrome.webp"):
        width, _ = Image.open(path).size
        save_resized(image, path, width, format_name="WEBP")

    for path in iter_android_bitmap_targets("splashscreen_logo.png"):
        width, _ = Image.open(path).size
        save_resized(image, path, width)


def iter_android_bitmap_targets(*names: str) -> Iterable[Path]:
    for path in ANDROID_RES_DIR.rglob("*"):
        if path.is_file() and path.name in names:
            yield path


def main() -> None:
    master = load_master_icon()

    save_opaque_icon(master, IMAGES_DIR / "ios-icon.png")
    save_opaque_icon(master, IMAGES_DIR / "icon.png")
    master.save(IMAGES_DIR / "keaiji-logo-source.png")
    master.save(IMAGES_DIR / "splash-icon.png")
    master.save(IMAGES_DIR / "android-icon-foreground.png")
    master.save(IMAGES_DIR / "android-icon-monochrome.png")

    save_resized(master, IMAGES_DIR / "favicon.png", 256)
    save_desktop_icons(master)
    save_android_native_icons(master)

    print(f"Brand assets generated from {SOURCE_PATH}")


if __name__ == "__main__":
    main()
