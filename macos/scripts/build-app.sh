#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
MACOS_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
APP_NAME="JiminFinance"
APP_BUNDLE="${MACOS_DIR}/dist/${APP_NAME}.app"

cd "${MACOS_DIR}"
swift build -c release

BIN_DIR="$(swift build -c release --show-bin-path)"
EXECUTABLE_PATH="${BIN_DIR}/JiminFinanceMac"

if [[ ! -x "${EXECUTABLE_PATH}" ]]; then
  echo "Error: executable not found at ${EXECUTABLE_PATH}" >&2
  exit 1
fi

rm -rf "${APP_BUNDLE}"
mkdir -p "${APP_BUNDLE}/Contents/MacOS" "${APP_BUNDLE}/Contents/Resources"

cp "${EXECUTABLE_PATH}" "${APP_BUNDLE}/Contents/MacOS/JiminFinanceMac"
cp "${MACOS_DIR}/Resources/Info.plist" "${APP_BUNDLE}/Contents/Info.plist"

# Ad-hoc sign so macOS Gatekeeper / Keychain work cleanly locally
if command -v codesign >/dev/null 2>&1; then
  codesign --force --deep --sign - "${APP_BUNDLE}" >/dev/null 2>&1 || true
fi

echo "Built macOS app bundle: ${APP_BUNDLE}"
