#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p dist
rm -f dist/lilt-review-source.zip
zip -qr dist/lilt-review-source.zip extension tests scripts/review-*.sh scripts/release.sh scripts/phonemizer-sources.sh scripts/verify-phonemizer.sh docs/PHONEMIZER.md docs/REBUILD-RESULT.md build.sh package*.json README.md LICENSE THIRD_PARTY.md PRIVACY.md REVIEW.md STORE.md site -x 'extension/vendor/speech/piper_phonemize.*'
