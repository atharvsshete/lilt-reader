#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
command -v uv >/dev/null || { echo 'Install uv first (Arch package uv).'; exit 1; }
sha256sum -c native/SHA256SUMS
root="$HOME/.local/share/lilt-reader"
hosts="$HOME/.mozilla/native-messaging-hosts"
mkdir -p "$root" "$hosts"
cp -r native/{host.py,requirements.txt,voices} "$root/"
uv venv --allow-existing --python 3.12 "$root/env"
uv pip install --python "$root/env/bin/python" -r "$root/requirements.txt"
printf '#!/bin/bash\nexec %q -I %q\n' "$root/env/bin/python" "$root/host.py" > "$root/lilt"
chmod 755 "$root/lilt"
"$root/lilt" </dev/null
python - "$root/lilt" "$hosts/lilt.reader.json" <<'PY'
import json, sys
with open(sys.argv[2], "w") as f:
    json.dump(dict(name="lilt.reader",description="Lilt local speech",path=sys.argv[1],
                   type="stdio",allowed_extensions=["lilt@reader.local"]),f)
PY
echo 'Local speech is ready. Load extension/manifest.json in about:debugging.'
