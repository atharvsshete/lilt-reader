#!/bin/bash
set -eu
rm -f -- "$HOME/.mozilla/native-messaging-hosts/lilt.reader.json"
rm -rf -- "$HOME/.local/share/lilt-reader"
echo "Removed the Lilt helper and voices. Remove the extension in about:addons."
