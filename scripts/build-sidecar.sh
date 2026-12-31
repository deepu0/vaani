#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SIDECAR_DIR="$ROOT/sidecar/vaani-asr"
TINYASR_DIR="$ROOT/third_party/tinyasr"
OUT_DIR="$ROOT/resources/bin"
VAD_SRC="$TINYASR_DIR/models/silero_vad.onnx.gz"
LID_SRC="$TINYASR_DIR/models/tinylid.bin.gz"

mkdir -p "$OUT_DIR"

if [ ! -d "$TINYASR_DIR" ]; then
  echo "Cloning dkaraush/tinyasr into $TINYASR_DIR..."
  mkdir -p "$ROOT/third_party"
  git clone --depth 1 https://github.com/dkaraush/tinyasr.git "$TINYASR_DIR"
fi

echo "Building vaani-asr sidecar (with original dkaraush/tinyasr + tinylid)..."
(cd "$SIDECAR_DIR" && cargo build --release)

cp "$SIDECAR_DIR/target/release/vaani-asr" "$OUT_DIR/vaani-asr"
chmod +x "$OUT_DIR/vaani-asr"

if [ -f "$VAD_SRC" ]; then
  cp "$VAD_SRC" "$OUT_DIR/silero_vad.onnx.gz"
  echo "Bundled silero_vad.onnx.gz -> $OUT_DIR/silero_vad.onnx.gz"
fi

if [ -f "$LID_SRC" ]; then
  cp "$LID_SRC" "$OUT_DIR/tinylid.bin.gz"
  echo "Bundled tinylid.bin.gz -> $OUT_DIR/tinylid.bin.gz"
fi

echo "Done! Ready at $OUT_DIR/vaani-asr"
