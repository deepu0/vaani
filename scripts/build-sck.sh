#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/sidecar/vaani-sck/main.swift"
OUT_DIR="$ROOT/resources/bin"

mkdir -p "$OUT_DIR"

echo "Compiling vaani-sck (macOS ScreenCaptureKit system audio helper)..."
swiftc -O "$SRC" -o "$OUT_DIR/vaani-sck" \
  -framework ScreenCaptureKit \
  -framework CoreMedia \
  -framework AVFoundation \
  -framework Foundation

chmod +x "$OUT_DIR/vaani-sck"
echo "Done! Ready at $OUT_DIR/vaani-sck"
