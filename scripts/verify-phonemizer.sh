#!/bin/bash
set -euo pipefail

export LC_ALL=C
export TZ=UTC

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SOURCE_ZIP="${SOURCE_ZIP:-$ROOT/dist/phonemizer-sources.zip}"
SHIPPED_DIR="${SHIPPED_DIR:-$ROOT/extension/vendor/speech}"
DOCKER_CONTEXT="${DOCKER_CONTEXT:-default}"
BASE_IMAGE="${BASE_IMAGE:-debian:11.3}"
KEEP_SCRATCH="${KEEP_SCRATCH:-0}"

for cmd in docker unzip sha256sum cmp node; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Missing required host tool: $cmd" >&2
    exit 1
  fi
done

if [[ ! -f "$SOURCE_ZIP" ]]; then
  echo "Source archive not found: $SOURCE_ZIP" >&2
  echo "Run: bash scripts/phonemizer-sources.sh" >&2
  exit 1
fi

mkdir -p "$ROOT/.test"
SCRATCH="$(mktemp -d "$ROOT/.test/phonemizer-verify.XXXXXX")"
cleanup() {
  if [[ "$KEEP_SCRATCH" == "1" ]]; then
    echo "Keeping scratch directory: $SCRATCH"
  else
    rm -rf "$SCRATCH"
  fi
}
trap cleanup EXIT

cp "$SOURCE_ZIP" "$SCRATCH/phonemizer-sources.zip"

cat > "$SCRATCH/build-in-container.sh" <<'CONTAINER_EOF'
#!/bin/bash
set -euo pipefail

cleanup_chown() {
  if [[ -n "${HOST_UID:-}" && -n "${HOST_GID:-}" ]]; then
    chown -R "${HOST_UID}:${HOST_GID}" /wasm || true
  fi
}
trap cleanup_chown EXIT

export DEBIAN_FRONTEND=noninteractive

install_apt_deps() {
  local extra_opts=("$@")
  apt-get "${extra_opts[@]}" update
  apt-get "${extra_opts[@]}" install --yes --no-install-recommends \
    build-essential cmake ca-certificates curl pkg-config git python3 \
    autogen automake autoconf libtool unzip zip
}

# Debian 11 bullseye-security packages are no longer served on security.debian.org;
# remove only that entry inside this disposable container. If deb.debian.org later
# archives bullseye, fall back to archive.debian.org automatically.
sed -i '/security\.debian\.org/d' /etc/apt/sources.list
if ! install_apt_deps; then
  echo "Primary Debian bullseye mirror failed; falling back to archive.debian.org..." >&2
  cat > /etc/apt/sources.list <<'APT_EOF'
deb http://archive.debian.org/debian bullseye main
deb http://archive.debian.org/debian bullseye-updates main
APT_EOF
  install_apt_deps -o Acquire::Check-Valid-Until=false
fi

echo "=== Container toolchain versions ==="
gcc --version | awk 'NR==1'
cmake --version | awk 'NR==1'
python3 --version
ldd --version | awk 'NR==1'

mkdir -p /wasm/modules /wasm/src-bundle /wasm/out
unzip -q /wasm/phonemizer-sources.zip -d /wasm/src-bundle
(cd /wasm/src-bundle/phonemizer-sources && sha256sum -c SHA256SUMS.txt >/dev/null)
echo "Verified SHA256SUMS.txt inside phonemizer-sources.zip"

# 1. Install pinned Emscripten SDK 3.1.47 and apply documented wchar.h workaround
git clone --depth 1 --branch 3.1.47 https://github.com/emscripten-core/emsdk.git /wasm/modules/emsdk
EMSDK_HEAD="$(git -C /wasm/modules/emsdk rev-parse HEAD)"
if [[ "$EMSDK_HEAD" != "37b85e9eaee5be090569d018cca77a15cacc11b7" ]]; then
  echo "Unexpected emsdk 3.1.47 commit: $EMSDK_HEAD" >&2
  exit 1
fi
cd /wasm/modules/emsdk
./emsdk install 3.1.47
./emsdk activate 3.1.47
set +u
# shellcheck disable=SC1091
source ./emsdk_env.sh
set -u
emcc --version | awk 'NR<=2'
TOOLCHAIN_FILE="$EMSDK/upstream/emscripten/cmake/Modules/Platform/Emscripten.cmake"

WCHAR_H="$EMSDK/upstream/emscripten/cache/sysroot/include/wchar.h"
sed -i -E 's/int\s+(iswalnum|iswalpha|iswblank|iswcntrl|iswgraph|iswlower|iswprint|iswpunct|iswspace|iswupper|iswxdigit)\(wint_t\)/\/\/\0/g' "$WCHAR_H"
if ! grep -Eq '//int[[:space:]]+iswalnum\(wint_t\)' "$WCHAR_H"; then
  echo "Failed to apply wchar.h workaround to $WCHAR_H" >&2
  exit 1
fi

# 2. Build host espeak-ng natively to compile /espeak-ng-data
cp -a /wasm/src-bundle/phonemizer-sources/rhasspy-espeak-ng-0f65aa30 /wasm/modules/espeak-ng
cd /wasm/modules/espeak-ng
./autogen.sh
./configure
make

# 3. Prepare wide-video/piper-phonemize using the bundled espeak-ng source archive offline
cp -a /wasm/src-bundle/phonemizer-sources/wide-video-piper-phonemize /wasm/modules/piper-phonemize
(cd /wasm/src-bundle/phonemizer-sources && zip -q -r -y /wasm/modules/espeak-ng-0f65aa30.zip rhasspy-espeak-ng-0f65aa30)
sed -i 's|https://github.com/rhasspy/espeak-ng/archive/0f65aa301e0d6bae5e172cc74197d32a6182200f.zip|/wasm/modules/espeak-ng-0f65aa30.zip|' \
  /wasm/modules/piper-phonemize/CMakeLists.txt

cd /wasm/modules/piper-phonemize
emmake cmake -Bbuild -DCMAKE_INSTALL_PREFIX=install \
  -DCMAKE_TOOLCHAIN_FILE="$TOOLCHAIN_FILE" \
  -DBUILD_TESTING=OFF -G "Unix Makefiles" \
  -DCMAKE_CXX_FLAGS="-O3 -s INVOKE_RUN=0 -s MODULARIZE=1 -s EXPORT_NAME='createPiperPhonemize' -s EXPORTED_FUNCTIONS='[_main]' -s EXPORTED_RUNTIME_METHODS='[callMain, FS]' --preload-file /wasm/modules/espeak-ng/espeak-ng-data@/espeak-ng-data"

# Pass 1 stops when cross-compiled espeak-ng tries to execute host data compilation
set +e
emmake cmake --build build --config Release
set -e

MAKEFILE2="/wasm/modules/piper-phonemize/build/e/src/espeak_ng_external-build/CMakeFiles/Makefile2"
SWG_CPP="/wasm/modules/piper-phonemize/build/e/src/espeak_ng_external/src/speechPlayer/src/speechWaveGenerator.cpp"
if [[ ! -f "$MAKEFILE2" || ! -f "$SWG_CPP" ]]; then
  echo "Expected intermediate build files not found after pass 1" >&2
  exit 1
fi
sed -i 's+$(MAKE) $(MAKESILENT) -f CMakeFiles/data.dir/build.make CMakeFiles/data.dir/build+#\0+g' "$MAKEFILE2"
sed -i 's/using namespace std/\/\/\0/g' "$SWG_CPP"
if ! grep -Fq '#$(MAKE) $(MAKESILENT) -f CMakeFiles/data.dir/build.make CMakeFiles/data.dir/build' "$MAKEFILE2"; then
  echo "Failed to apply Makefile2 workaround" >&2
  exit 1
fi
if ! grep -Fq '//using namespace std' "$SWG_CPP"; then
  echo "Failed to apply speechWaveGenerator.cpp workaround" >&2
  exit 1
fi

# Pass 2 produces piper_phonemize.{data,js,wasm}
emmake cmake --build build --config Release

cp /wasm/modules/piper-phonemize/build/piper_phonemize.{data,js,wasm} /wasm/out/
echo "=== Rebuilt artifact sizes & SHA-256 ==="
ls -l /wasm/out/piper_phonemize.{data,js,wasm}
sha256sum /wasm/out/piper_phonemize.{data,js,wasm}
CONTAINER_EOF
chmod +x "$SCRATCH/build-in-container.sh"

echo "Running disposable Docker build ($BASE_IMAGE, context=$DOCKER_CONTEXT, scratch=$SCRATCH)..."
docker --context "$DOCKER_CONTEXT" run --rm \
  -e HOST_UID="$(id -u)" \
  -e HOST_GID="$(id -g)" \
  -v "$SCRATCH:/wasm" \
  -w /wasm \
  "$BASE_IMAGE" \
  bash /wasm/build-in-container.sh

echo ""
echo "=== Checking rebuilt SHA-256 against TARGET_BINARIES.sha256 ==="
unzip -p "$SOURCE_ZIP" phonemizer-sources/TARGET_BINARIES.sha256 > "$SCRATCH/TARGET_BINARIES.sha256"
HASH_OK=1
if (cd "$SCRATCH/out" && sha256sum -c "$SCRATCH/TARGET_BINARIES.sha256"); then
  echo "All 3 rebuilt artifacts match TARGET_BINARIES.sha256 bit-for-bit."
else
  HASH_OK=0
  echo "WARNING: Rebuilt artifact hashes differ from TARGET_BINARIES.sha256:" >&2
  cat "$SCRATCH/TARGET_BINARIES.sha256" >&2
  (cd "$SCRATCH/out" && sha256sum piper_phonemize.{data,js,wasm}) >&2
fi

if [[ -d "$SHIPPED_DIR" && -f "$SHIPPED_DIR/piper_phonemize.wasm" ]]; then
  echo ""
  echo "=== Comparing rebuilt artifacts byte-for-byte against $SHIPPED_DIR ==="
  for f in piper_phonemize.data piper_phonemize.js piper_phonemize.wasm; do
    if cmp -s "$SHIPPED_DIR/$f" "$SCRATCH/out/$f"; then
      printf "EXACT MATCH: %s (%s bytes)\n" "$f" "$(stat -c %s "$SCRATCH/out/$f")"
    else
      HASH_OK=0
      printf "DIFFERS: %s (shipped=%s bytes, rebuilt=%s bytes)\n" \
        "$f" "$(stat -c %s "$SHIPPED_DIR/$f")" "$(stat -c %s "$SCRATCH/out/$f")" >&2
    fi
  done
fi

echo ""
echo "=== Running Node functional equivalence test ==="
node - "$SCRATCH/out" "$SHIPPED_DIR" <<'NODE_EOF'
const fs = require("fs");
const path = require("path");

async function runPhonemizer(dir, voice, text) {
  const jsPath = path.join(dir, "piper_phonemize.js");
  const jsCode = fs.readFileSync(jsPath, "utf8");
  const wasmBytes = fs.readFileSync(path.join(dir, "piper_phonemize.wasm"));
  const dataBytes = fs.readFileSync(path.join(dir, "piper_phonemize.data"));

  const mod = { exports: {} };
  const factory = new Function("require", "module", "exports", "__dirname", "__filename", jsCode + "\nreturn createPiperPhonemize;");
  const createPiperPhonemize = factory(require, mod, mod.exports, dir, jsPath);

  const lines = [];
  const dataBuf = dataBytes.buffer.slice(dataBytes.byteOffset, dataBytes.byteOffset + dataBytes.byteLength);
  const wasmBuf = wasmBytes.buffer.slice(wasmBytes.byteOffset, wasmBytes.byteOffset + wasmBytes.byteLength);

  const phonemizer = await createPiperPhonemize({
    wasmBinary: new Uint8Array(wasmBuf),
    getPreloadedPackage: () => dataBuf.slice(0),
    locateFile: (file) => path.join(dir, file),
    print: (line) => lines.push(line),
  });

  const exitCode = phonemizer.callMain([
    "-l", voice,
    "--input", JSON.stringify([{ text }]),
    "--espeak_data", "/espeak-ng-data",
  ]);
  if (exitCode !== 0) {
    throw new Error(`callMain exited with ${exitCode} for voice=${voice} in ${dir}`);
  }
  const parsed = lines.map((line) => JSON.parse(line));
  if (!parsed.length || !Array.isArray(parsed[0].phoneme_ids) || parsed[0].phoneme_ids.length === 0) {
    throw new Error(`Empty phoneme_ids for voice=${voice} in ${dir}`);
  }
  return parsed;
}

(async () => {
  const [rebuiltDir, shippedDir] = process.argv.slice(2);
  const hasShipped = shippedDir && fs.existsSync(path.join(shippedDir, "piper_phonemize.wasm"));

  const testCases = [
    {
      voice: "en-us",
      text: "Hello, world! Reading PDFs aloud in Lilt Reader.",
      expectedPhonemes: "həlˈoʊ, wˈɜːld!ɹˈiːdɪŋ pˌiːdˌiːˈɛfs ɐlˈaʊd ɪn lˈɪlt ɹˈiːdɚ.",
    },
    {
      voice: "en-gb-x-rp",
      text: "Hello, world! Reading PDFs aloud in Lilt Reader.",
      expectedPhonemes: "həlˈəʊ, wˈɜːld!ɹˈiːdɪŋ pˌiːdˌiːˈɛfs ɐlˈaʊd ɪn lˈɪlt ɹˈiːdɐ.",
    },
    {
      voice: "en-us",
      text: "The quick brown fox jumps over 42 lazy dogs.",
      expectedPhonemes: "ðə kwˈɪk bɹˈaʊn fˈɑːks dʒˈʌmps ˌoʊvɚ fˈoːɹɾi tˈuː lˈeɪzi dˈɑːɡz.",
    },
  ];

  for (const tc of testCases) {
    const rebuilt = await runPhonemizer(rebuiltDir, tc.voice, tc.text);
    const actualPhonemes = rebuilt[0].phonemes.join("");
    if (actualPhonemes !== tc.expectedPhonemes) {
      throw new Error(`Unexpected phonemes for ${tc.voice}: got ${JSON.stringify(actualPhonemes)}, expected ${JSON.stringify(tc.expectedPhonemes)}`);
    }
    if (hasShipped) {
      const shipped = await runPhonemizer(shippedDir, tc.voice, tc.text);
      if (JSON.stringify(shipped) !== JSON.stringify(rebuilt)) {
        throw new Error(`Functional mismatch between shipped and rebuilt for ${tc.voice}`);
      }
    }
    console.log(`PASS [${tc.voice}] ${rebuilt[0].phoneme_ids.length} phoneme_ids (${hasShipped ? "matches shipped + expected IPA" : "matches expected IPA"})`);
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
NODE_EOF

if [[ "$HASH_OK" -ne 1 ]]; then
  echo "FAIL: Functional tests passed, but rebuilt binaries did not match TARGET_BINARIES.sha256 bit-for-bit." >&2
  exit 1
fi

echo ""
echo "VERIFICATION PASSED: Rebuilt phonemizer artifacts are bit-for-bit identical and functionally equivalent."
