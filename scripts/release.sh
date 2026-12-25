#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
bash build.sh
bash scripts/review-archive.sh
bash scripts/phonemizer-sources.sh
cd dist
sha256sum lilt-reader.zip lilt-review-source.zip phonemizer-sources.zip > SHA256SUMS
sha256sum -c SHA256SUMS
