from __future__ import annotations

from pathlib import Path
from typing import Iterable

from PIL import Image


ROOT_DIR = Path(__file__).resolve().parent.parent
IMAGES_DIR = ROOT_DIR / "assets" / "images"
DESKTOP_DIR = ROOT_DIR / "assets" / "desktop-icons"
ANDROID_RES_DIR = ROOT_DIR / "android" / "app" / "src" / "main" / "res"

SOURCE_PATH = DESKTOP_DIR / "keaiji-logo-256.png"


def load_master_icon() -> Image.Image:
    image = Image.open(SOURCE_PATH).convert("RGBA")
    if image.size == (1024, 1024):
        return image
    return image.resize((1024, 1024), Image.Resampling.LANCZOS)


def save_resized(image: Image.Image, path: Path, size: int, *, format_name: str | None = None) -> None:
    output = image.resize((size, size), Image.Resampling.LANCZOS)
    path.parent.mkdir(parents=True, exist_ok=True)
    output.save(path, format=format_name)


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

    master.save(IMAGES_DIR / "ios-icon.png")
    master.save(IMAGES_DIR / "keaiji-logo-source.png")
    master.save(IMAGES_DIR / "icon.png")
    master.save(IMAGES_DIR / "splash-icon.png")
    master.save(IMAGES_DIR / "android-icon-foreground.png")
    master.save(IMAGES_DIR / "android-icon-monochrome.png")

    save_resized(master, IMAGES_DIR / "favicon.png", 256)
    save_desktop_icons(master)
    save_android_native_icons(master)

    print(f"Brand assets generated from {SOURCE_PATH}")


if __name__ == "__main__":
    main()
