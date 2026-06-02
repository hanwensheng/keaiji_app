#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"

if command -v python3 >/dev/null 2>&1; then
  python3 "$ROOT_DIR/scripts/generate-brand-assets.py"
elif command -v python >/dev/null 2>&1; then
  python "$ROOT_DIR/scripts/generate-brand-assets.py"
else
  echo "python or python3 is required but was not found." >&2
  exit 1
fi
