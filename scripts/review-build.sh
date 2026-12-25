#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
npm ci --ignore-scripts --no-fund --no-audit
# Check each bundled upstream runtime against its lockfile-pinned npm distribution.
compare() { cmp "extension/vendor/$1" "node_modules/$2"; }
compare Readability.js @mozilla/readability/Readability.js
compare pdf.min.mjs pdfjs-dist/build/pdf.min.mjs
compare pdf.worker.min.mjs pdfjs-dist/build/pdf.worker.min.mjs
compare pdf-lib.esm.min.js pdf-lib/dist/pdf-lib.esm.min.js
compare speech/ort.wasm.min.js onnxruntime-web/dist/ort.wasm.min.js
compare speech/ort-wasm-simd.wasm onnxruntime-web/dist/ort-wasm-simd.wasm
bash build.sh
