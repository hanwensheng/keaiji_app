#!/usr/bin/env python3
"""Build the four static Source Han Sans GB2312 subsets uploaded by the font API."""

from pathlib import Path

from subset_font import DEFAULT_CHARSET, DEFAULT_SOURCE, create_subset


OUTPUT_DIRECTORY = Path(__file__).resolve().parents[1] / "fonts/output"
WEIGHTS = {
    "ExtraLight": 250,
    "Light": 300,
    "Normal": 350,
    "Regular": 400,
    "Medium": 500,
    "Bold": 700,
    "Heavy": 900,
}


def main() -> None:
    for name, weight in WEIGHTS.items():
        output = OUTPUT_DIRECTORY / f"SourceHanSansSC-GB2312-{name}.otf"
        create_subset(
            DEFAULT_SOURCE,
            DEFAULT_CHARSET,
            output,
            weight=weight,
            allow_missing=False,
        )


if __name__ == "__main__":
    main()
