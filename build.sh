#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
phonemizer=node_modules/@diffusionstudio/piper-wasm/build
if [[ ! -d "$phonemizer" ]]; then
  echo 'Run npm ci --ignore-scripts before building.' >&2
  exit 1
fi
(
  cd "$phonemizer"
  sha256sum -c - <<'SUMS'
29f1025eb23a5b5c192cd14a6efbce4509402ff265405072ee6f7d1a09b78f8c  piper_phonemize.data
fef0c2fc442d24fdef5c7c7cc37d5da2314407640fe11ab1bfe347c723dff19b  piper_phonemize.js
b777cd107a91d2bcc6a1ea46f2c26a662a7407394fe84589198aeaa83dd7a9d6  piper_phonemize.wasm
SUMS
)
cp "$phonemizer"/piper_phonemize.{data,js,wasm} extension/vendor/speech/
cmp THIRD_PARTY.md extension/credits/THIRD_PARTY.md
mkdir -p dist
rm -f dist/lilt-reader.zip
(cd extension && zip -q -r ../dist/lilt-reader.zip .)
(cd dist && unzip -tq lilt-reader.zip && sha256sum lilt-reader.zip > SHA256SUMS)
