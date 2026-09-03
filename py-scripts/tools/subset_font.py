#!/usr/bin/env python3
"""Generate a verified TTF/OTF subset from a UTF-8 character list."""

from __future__ import annotations

import argparse
import os
import tempfile
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont


SCRIPT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_SOURCE = SCRIPT_ROOT / "fonts/source/SourceHanSansSC-VF.otf"
DEFAULT_CHARSET = SCRIPT_ROOT / "fonts/charset/gb2312.txt"
DEFAULT_OUTPUT = SCRIPT_ROOT / "fonts/output/SourceHanSansSC-GB2312-VF.otf"


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Create a verified OTF variable-font subset with fontTools.",
    )
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE, help="source TTF or OTF font")
    parser.add_argument("--charset", type=Path, default=DEFAULT_CHARSET, help="UTF-8 character list")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="output TTF or OTF font")
    parser.add_argument(
        "--weight",
        type=float,
        help="freeze the source variable font at this wght axis value before subsetting",
    )
    parser.add_argument(
        "--allow-missing",
        action="store_true",
        help="generate a partial subset when the source font lacks requested characters",
    )
    return parser.parse_args()


def load_characters(charset_path: Path) -> str:
    if not charset_path.is_file():
        raise ValueError(f"character list does not exist: {charset_path}")

    try:
        raw_characters = charset_path.read_text(encoding="utf-8")
    except UnicodeDecodeError as error:
        raise ValueError(f"character list must be UTF-8: {charset_path}") from error

    # Newlines make the character list readable; a literal space remains a subset character.
    characters = "".join(dict.fromkeys(raw_characters.replace("\r", "").replace("\n", "")))
    if not characters:
        raise ValueError(f"character list is empty: {charset_path}")
    return characters


def verify_subset(
    source_path: Path,
    output_path: Path,
    characters: str,
    *,
    source_is_variable: bool,
    expect_variable: bool,
    allow_missing: bool,
) -> list[str]:
    if output_path.stat().st_size == 0:
        raise ValueError(f"subset font is empty: {output_path}")
    if output_path.stat().st_size >= source_path.stat().st_size:
        raise ValueError("subset font is not smaller than the source font")

    with TTFont(output_path, lazy=True) as font:
        if expect_variable and "fvar" not in font:
            raise ValueError("subset font is missing the fvar variable-font table")

        cmap = font.getBestCmap() or {}
        missing = [character for character in characters if ord(character) not in cmap]
        if missing and not allow_missing:
            preview = "".join(missing[:10])
            raise ValueError(f"subset font is missing {len(missing)} requested character(s): {preview}")
        return missing


def create_subset(
    source_path: Path,
    charset_path: Path,
    output_path: Path,
    *,
    weight: float | None,
    allow_missing: bool,
) -> None:
    if not source_path.is_file():
        raise ValueError(f"source font does not exist: {source_path}")

    characters = load_characters(charset_path)
    with TTFont(source_path, lazy=True) as source_font:
        source_is_variable = "fvar" in source_font
        if weight is not None and not source_is_variable:
            raise ValueError("--weight requires a variable source font with an fvar table")
        if weight is not None:
            weight_axis = next((axis for axis in source_font["fvar"].axes if axis.axisTag == "wght"), None)
            if weight_axis is None:
                raise ValueError("--weight requires a source font with a wght axis")
            if not weight_axis.minValue <= weight <= weight_axis.maxValue:
                raise ValueError(
                    f"weight must be between {weight_axis.minValue:g} and {weight_axis.maxValue:g}"
                )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(
        dir=output_path.parent,
        prefix=f".{output_path.stem}-",
        suffix=output_path.suffix or ".otf",
        delete=False,
    ) as temporary_file:
        temporary_path = Path(temporary_file.name)

    instance_path: Path | None = None
    try:
        subset_source_path = source_path
        if weight is not None:
            with tempfile.NamedTemporaryFile(
                dir=output_path.parent,
                prefix=f".{output_path.stem}-instance-",
                suffix=source_path.suffix,
                delete=False,
            ) as instance_file:
                instance_path = Path(instance_file.name)

            variable_font = TTFont(source_path)
            instantiated_font = instantiateVariableFont(variable_font, {"wght": weight}, inplace=False)
            instantiated_font.save(instance_path)
            subset_source_path = instance_path

        subset.main(
            [
                str(subset_source_path),
                f"--text-file={charset_path}",
                f"--output-file={temporary_path}",
                "--layout-features=*",
                "--name-IDs=*",
                "--name-languages=*",
            ]
        )
        missing = verify_subset(
            source_path,
            temporary_path,
            characters,
            source_is_variable=source_is_variable,
            expect_variable=source_is_variable and weight is None,
            allow_missing=allow_missing,
        )
        os.replace(temporary_path, output_path)
    finally:
        temporary_path.unlink(missing_ok=True)
        if instance_path:
            instance_path.unlink(missing_ok=True)

    print(f"Generated: {output_path}")
    print(f"Characters: {len(characters)}")
    if missing:
        print(f"Warning: source font omitted {len(missing)} requested character(s)")
    print(f"Size: {output_path.stat().st_size} bytes")


def main() -> None:
    arguments = parse_arguments()
    try:
        create_subset(
            arguments.source,
            arguments.charset,
            arguments.output,
            weight=arguments.weight,
            allow_missing=arguments.allow_missing,
        )
    except ValueError as error:
        raise SystemExit(f"Error: {error}") from error


if __name__ == "__main__":
    main()
