#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p dist
sha256sum -c native/SHA256SUMS
rm -f dist/lilt-reader.zip dist/Lilt-Reader-Arch-x86_64.zip
(cd extension && zip -q -r ../dist/lilt-reader.zip .)
zip -qr dist/Lilt-Reader-Arch-x86_64.zip README.md LICENSE THIRD_PARTY.md extension native/{host.py,voices,requirements.txt,SHA256SUMS} install.sh uninstall.sh build.sh package*.json tests
(cd dist && unzip -tq lilt-reader.zip && unzip -tq Lilt-Reader-Arch-x86_64.zip && sha256sum *.zip > SHA256SUMS)
