#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p dist
rm -f dist/lilt-review-source.zip
zip -qr dist/lilt-review-source.zip extension tests scripts/review-*.sh scripts/release.sh scripts/phonemizer-sources.sh docs/PHONEMIZER.md build.sh package*.json README.md LICENSE THIRD_PARTY.md PRIVACY.md REVIEW.md STORE.md site -x 'extension/vendor/speech/piper_phonemize.*'
