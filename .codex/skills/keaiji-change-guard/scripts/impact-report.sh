#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../../../.." && pwd)"

if [[ ! -f "$ROOT_DIR/package.json" || ! -f "$ROOT_DIR/AGENTS.md" ]]; then
  echo "Unable to locate the keaiji_app_hui repository root." >&2
  exit 1
fi

cd "$ROOT_DIR"

BASE_REF="${1:-}"
TMP_FILE="$(mktemp)"
trap 'rm -f "$TMP_FILE"' EXIT

if [[ -n "$BASE_REF" ]]; then
  git rev-parse --verify "$BASE_REF^{commit}" >/dev/null
  git -c core.quotepath=false diff --name-only "$BASE_REF"...HEAD >>"$TMP_FILE"
fi

git -c core.quotepath=false diff --name-only HEAD >>"$TMP_FILE"
git -c core.quotepath=false diff --cached --name-only >>"$TMP_FILE"
git -c core.quotepath=false ls-files --others --exclude-standard >>"$TMP_FILE"
sort -u "$TMP_FILE" -o "$TMP_FILE"

if [[ ! -s "$TMP_FILE" ]]; then
  echo "No changed files detected${BASE_REF:+ since $BASE_REF}."
  exit 0
fi

DOMAINS=""
CHECKS=""

add_unique() {
  local variable_name="$1"
  local value="$2"
  local current_value
  eval "current_value=\${$variable_name:-}"

  if printf '%s\n' "$current_value" | grep -Fqx "$value"; then
    return
  fi

  if [[ -n "$current_value" ]]; then
    eval "$variable_name=\$current_value\$'\n'\$value"
  else
    eval "$variable_name=\$value"
  fi
}

while IFS= read -r file; do
  case "$file" in
    app/_layout.tsx|app/index.tsx|components/onboarding/*|components/screens/legal/*|hooks/use-launch-gates.ts|modules/keaiji-exit-app/*)
      add_unique DOMAINS "boot-privacy"
      add_unique CHECKS "Cold start, legal return, accept/reject, auth readiness, and hidden reset."
      ;;
  esac

  case "$file" in
    components/home/*|components/screens/craft/select-craft-screen.tsx|components/screens/craft/select-device-model-screen.tsx|features/device/*|features/home-entry-animation/*|utils/normalize-device-model.ts)
      add_unique DOMAINS "home-device"
      add_unique CHECKS "Supported/unsupported/undetected device, animation decision, draft creation, deletion, and rapid tab switching."
      ;;
  esac

  case "$file" in
    features/catalog/*|components/screens/craft/select-effect-screen.tsx|components/screens/craft/effect-media-stage.tsx|components/screens/craft/effect-model-preview-screen.tsx|components/screens/craft/select-material-screen.tsx|components/screens/craft/material-model-preview-screen.tsx|components/phone-case/*|components/case-3d/*|features/phone-case/*|features/case-3d/*|features/app-cache/model-cache.ts|assets/case-3d-viewer/*|assets/models/*|scripts/build-phone-case-viewer.js)
      add_unique DOMAINS "catalog-3d"
      add_unique CHECKS "Effect/material selection, full-screen return, low-end quality, model retry, default model, textures, and app focus recovery."
      ;;
  esac

  case "$file" in
    components/diy-editor/*|components/screens/craft/diy-*|components/screens/craft/single-layer-*|components/screens/craft/dual-layer-*|features/diy-editor/*)
      add_unique DOMAINS "diy-editor"
      add_unique CHECKS "Draft create/reopen, crop, gestures, layers, undo/redo, save, and single/dual export."
      ;;
  esac

  case "$file" in
    components/screens/order/*|components/order/*|features/order/*|features/wechat/*)
      add_unique DOMAINS "order-payment"
      add_unique CHECKS "Login return, repeated pay, pending-order reuse, WeChat return, status refresh, refund, receive, review, and My Designs membership."
      ;;
  esac

  case "$file" in
    components/screens/mine/*|components/mine/*|features/account/*|api/auth-*|api/interceptors.ts|patches/react-native-ali-auth-modern/*)
      add_unique DOMAINS "account-auth"
      add_unique CHECKS "SMS, WeChat bind, one-tap fallback, auth expiry, returnTo, logout, and account-scoped caches."
      ;;
  esac

  case "$file" in
    features/factory-tiff/*|modules/keaiji-factory-tiff/*|assets/factory-tiff/*|docs/*tiff*|tif文档.md)
      add_unique DOMAINS "factory-tiff"
      add_unique CHECKS "Expo Go unavailable state plus native iOS/Android single/dual output, retry, reuse, and export."
      ;;
  esac

  case "$file" in
    api/*|接口文档.openapi.json|utils/remote-data.ts)
      add_unique DOMAINS "api-contract"
      add_unique CHECKS "Endpoint DTO, feature mapping, auth, error normalization, redacted logging, and affected screens."
      ;;
  esac

  case "$file" in
    app.json|app.config.js|eas.json|package.json|package-lock.json|babel.config.js|metro.config.js|scripts/*|modules/*|patches/*)
      add_unique DOMAINS "build-native"
      add_unique CHECKS "Expo Go and Dev Client boundaries, native rebuild, iOS/Android configuration, generated assets, and secret review."
      ;;
  esac

  case "$file" in
    components/ui/*|hooks/use-design-scale.ts|hooks/use-bottom-safe-spacing.ts|constants/theme.ts)
      add_unique DOMAINS "shared-ui"
      add_unique CHECKS "Short screen, 320/360 width, safe area, keyboard, modal timing, and global overlay behavior."
      ;;
  esac

  case "$file" in
    docs/*|AGENTS.md|.codex/skills/*|helloagents/*)
      add_unique DOMAINS "docs-workflow"
      add_unique CHECKS "Cross-check documentation against current code and avoid promoting dated HelloAGENTS facts."
      ;;
  esac
done <"$TMP_FILE"

FILE_COUNT="$(wc -l <"$TMP_FILE" | tr -d ' ')"
FILE_DISPLAY_LIMIT=100

echo "Changed files${BASE_REF:+ since $BASE_REF} ($FILE_COUNT):"
sed -n "1,${FILE_DISPLAY_LIMIT}p" "$TMP_FILE" | sed 's/^/- /'
if (( FILE_COUNT > FILE_DISPLAY_LIMIT )); then
  echo "- ... $((FILE_COUNT - FILE_DISPLAY_LIMIT)) more files omitted from this display"
fi
echo
echo "Affected domains:"
if [[ -n "$DOMAINS" ]]; then
  printf '%s\n' "$DOMAINS" | sed 's/^/- /'
else
  echo "- unclassified: inspect ownership manually"
fi
echo
echo "Required checks:"
echo "- npm run lint"
echo "- npx tsc --noEmit"
if [[ -n "$CHECKS" ]]; then
  printf '%s\n' "$CHECKS" | sed 's/^/- /'
fi
