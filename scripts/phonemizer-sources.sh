#!/bin/bash
set -euo pipefail

export LC_ALL=C
export TZ=UTC

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT_ZIP="${OUT_ZIP:-$ROOT/dist/phonemizer-sources.zip}"

# Pinned upstream revisions
PIPER_WASM_REPO="https://github.com/diffusion-studio/piper-wasm.git"
PIPER_WASM_COMMIT="022edba0455ef024574747e1134ef893f1d71b76"

PIPER_PHONEMIZE_REPO="https://github.com/wide-video/piper-phonemize.git"
PIPER_PHONEMIZE_COMMIT="cfff8e52ebaea37c7e953ae2d06b174acb827ac4"

ESPEAK_NG_REPO="https://github.com/rhasspy/espeak-ng.git"
ESPEAK_NG_EXTERNAL_COMMIT="0f65aa301e0d6bae5e172cc74197d32a6182200f"
ESPEAK_NG_DATA_COMMIT="8593723f10cfd9befd50de447f14bf0a9d2a14a4"

# Deterministic timestamp: 2024-07-05T10:54:31Z (@diffusionstudio/piper-wasm@1.0.0 commit date)
SOURCE_DATE_EPOCH="${SOURCE_DATE_EPOCH:-1720176871}"

# Expected SHA-256 hashes of bundled phonemizer binaries (must match build.sh)
EXPECTED_DATA_SHA256="29f1025eb23a5b5c192cd14a6efbce4509402ff265405072ee6f7d1a09b78f8c"
EXPECTED_JS_SHA256="fef0c2fc442d24fdef5c7c7cc37d5da2314407640fe11ab1bfe347c723dff19b"
EXPECTED_WASM_SHA256="b777cd107a91d2bcc6a1ea46f2c26a662a7407394fe84589198aeaa83dd7a9d6"
EXPECTED_TASHKEEL_SHA256="9f27090af3e0f661913af048a739632a3f577b3233512551d8c90580ccad4aa8"

for cmd in git tar zip unzip sha256sum python3; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Missing required tool: $cmd" >&2
    exit 1
  fi
done

if [[ ! -f "$ROOT/docs/PHONEMIZER.md" || ! -f "$ROOT/LICENSE" ]]; then
  echo "Expected docs/PHONEMIZER.md and LICENSE in $ROOT" >&2
  exit 1
fi

verify_binary_dir() {
  local dir="$1"
  local label="$2"
  (
    cd "$dir"
    sha256sum -c - >/dev/null <<EOF
${EXPECTED_DATA_SHA256}  piper_phonemize.data
${EXPECTED_JS_SHA256}  piper_phonemize.js
${EXPECTED_WASM_SHA256}  piper_phonemize.wasm
EOF
  ) || {
    echo "Bundled binary SHA-256 verification failed in $label ($dir)" >&2
    exit 1
  }
  echo "Verified bundled phonemizer hashes in $label"
}

# Verify any local copies of the target binaries present in the workspace
if [[ -f "$ROOT/extension/vendor/speech/piper_phonemize.wasm" ]]; then
  verify_binary_dir "$ROOT/extension/vendor/speech" "extension/vendor/speech"
fi
if [[ -f "$ROOT/node_modules/@diffusionstudio/piper-wasm/build/piper_phonemize.wasm" ]]; then
  verify_binary_dir "$ROOT/node_modules/@diffusionstudio/piper-wasm/build" "node_modules/@diffusionstudio/piper-wasm/build"
fi

WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/phonemizer-sources.XXXXXX")"
trap 'rm -rf "$WORK_DIR"' EXIT

# Resolve a git repository containing one or more required commit SHAs.
# Uses an existing local clone read-only if all required commits are present;
# otherwise fetches the exact pinned commits into $WORK_DIR.
resolve_repo() {
  local name="$1"
  local url="$2"
  local local_dir="$3"
  shift 3
  local commits=("$@")

  if [[ -d "$local_dir/.git" || -f "$local_dir/.git" ]]; then
    local ok=1
    for c in "${commits[@]}"; do
      if ! git -C "$local_dir" cat-file -e "${c}^{commit}" 2>/dev/null; then
        ok=0
        break
      fi
    done
    if [[ "$ok" -eq 1 ]]; then
      echo "$local_dir"
      return 0
    fi
  fi

  local dst="$WORK_DIR/repos/$name"
  mkdir -p "$dst"
  git -C "$dst" init -q
  git -C "$dst" remote add origin "$url"
  for c in "${commits[@]}"; do
    git -C "$dst" fetch --quiet --depth 1 origin "$c"
    git -C "$dst" rev-parse --verify "${c}^{commit}" >/dev/null
  done
  echo "$dst"
}

PIPER_WASM_DIR="$(resolve_repo "piper-wasm" "$PIPER_WASM_REPO" "${PIPER_WASM_SRC:-$ROOT/.test/piper-src}" "$PIPER_WASM_COMMIT")"
PIPER_PHONEMIZE_DIR="$(resolve_repo "piper-phonemize" "$PIPER_PHONEMIZE_REPO" "${PIPER_PHONEMIZE_SRC:-$ROOT/.test/piper-phonemize}" "$PIPER_PHONEMIZE_COMMIT")"
ESPEAK_NG_DIR="$(resolve_repo "espeak-ng" "$ESPEAK_NG_REPO" "${ESPEAK_NG_SRC:-$ROOT/.test/espeak-ng}" "$ESPEAK_NG_EXTERNAL_COMMIT" "$ESPEAK_NG_DATA_COMMIT")"

# Verify that upstream diffusion-studio/piper-wasm@022edba prebuilt blobs match our bundled hashes
PIPER_WASM_CHECK="$WORK_DIR/piper-wasm-check"
mkdir -p "$PIPER_WASM_CHECK"
git -C "$PIPER_WASM_DIR" archive "$PIPER_WASM_COMMIT" build/piper_phonemize.data build/piper_phonemize.js build/piper_phonemize.wasm | tar -x -C "$PIPER_WASM_CHECK"
verify_binary_dir "$PIPER_WASM_CHECK/build" "diffusion-studio/piper-wasm@${PIPER_WASM_COMMIT:0:7}/build"

# Stage reproducible archive directory
STAGE="$WORK_DIR/stage/phonemizer-sources"
mkdir -p \
  "$STAGE/diffusion-studio-piper-wasm" \
  "$STAGE/wide-video-piper-phonemize" \
  "$STAGE/rhasspy-espeak-ng-0f65aa30" \
  "$STAGE/patches"

cp "$ROOT/docs/PHONEMIZER.md" "$STAGE/README.md"
[[ -f "$ROOT/docs/REBUILD-RESULT.md" ]] && cp "$ROOT/docs/REBUILD-RESULT.md" "$STAGE/REBUILD-RESULT.md"
[[ -f "$ROOT/scripts/verify-phonemizer.sh" ]] && cp "$ROOT/scripts/verify-phonemizer.sh" "$STAGE/verify-phonemizer.sh"
cp "$ROOT/LICENSE" "$STAGE/LICENSE-GPL-3.0.txt"

# 1. diffusion-studio/piper-wasm metadata & build instructions (excluding prebuilt build/* binaries)
git -C "$PIPER_WASM_DIR" archive "$PIPER_WASM_COMMIT" README.md package.json .gitignore \
  | tar -x -C "$STAGE/diffusion-studio-piper-wasm"

# 2. wide-video/piper-phonemize source tree (excluding unused 10.3 MB etc/libtashkeel_model.ort)
git -C "$PIPER_PHONEMIZE_DIR" archive "$PIPER_PHONEMIZE_COMMIT" \
  | tar -x -C "$STAGE/wide-video-piper-phonemize"

TASHKEEL_FILE="$STAGE/wide-video-piper-phonemize/etc/libtashkeel_model.ort"
if [[ -f "$TASHKEEL_FILE" ]]; then
  ACTUAL_TASHKEEL_SHA256="$(sha256sum "$TASHKEEL_FILE" | awk '{print $1}')"
  if [[ "$ACTUAL_TASHKEEL_SHA256" != "$EXPECTED_TASHKEEL_SHA256" ]]; then
    echo "Unexpected etc/libtashkeel_model.ort SHA-256: $ACTUAL_TASHKEEL_SHA256" >&2
    exit 1
  fi
  rm -f "$TASHKEEL_FILE"
  rmdir "$STAGE/wide-video-piper-phonemize/etc" 2>/dev/null || true
fi

# 3. rhasspy/espeak-ng pinned ExternalProject_Add commit (0f65aa30)
git -C "$ESPEAK_NG_DIR" archive "$ESPEAK_NG_EXTERNAL_COMMIT" \
  | tar -x -C "$STAGE/rhasspy-espeak-ng-0f65aa30"

# 4. Exact git diff from 0f65aa30 to 8593723f (HEAD used for host espeak-ng-data build)
git -C "$ESPEAK_NG_DIR" diff "$ESPEAK_NG_EXTERNAL_COMMIT" "$ESPEAK_NG_DATA_COMMIT" \
  > "$STAGE/patches/rhasspy-espeak-ng-0f65aa30-to-8593723f.patch"

# 5. Documented upstream build workarounds
cat > "$STAGE/patches/upstream-build-patches.txt" <<'EOF'
Upstream build workarounds from diffusion-studio/piper-wasm@022edba0455ef024574747e1134ef893f1d71b76
(adapted from wide-video/piper-wasm@7a9170ab4b58c241e472fea8d6f67d0e5ca5ac21):

1. Emscripten 3.1.47 sysroot wchar.h (avoids macro collision with espeak-ng/src/include/compat/wctype.h):
   sed -i -E 's/int\s+(iswalnum|iswalpha|iswblank|iswcntrl|iswgraph|iswlower|iswprint|iswpunct|iswspace|iswupper|iswxdigit)\(wint_t\)/\/\/\0/g' \
     "$EMSDK/upstream/emscripten/cache/sysroot/include/wchar.h"

2. espeak_ng_external CMake Makefile2 (skips cross-compiled host execution of espeak-ng data compilation,
   since espeak-ng-data is pre-compiled natively and preloaded via --preload-file):
   sed -i 's+$(MAKE) $(MAKESILENT) -f CMakeFiles/data.dir/build.make CMakeFiles/data.dir/build+#\0+g' \
     /wasm/modules/piper-phonemize/build/e/src/espeak_ng_external-build/CMakeFiles/Makefile2

3. espeak_ng_external speechWaveGenerator.cpp (needed at rhasspy/espeak-ng@0f65aa30 where speechPlayer
   is built unconditionally; resolves Emscripten C++ std namespace collision):
   sed -i 's/using namespace std/\/\/\0/g' \
     /wasm/modules/piper-phonemize/build/e/src/espeak_ng_external/src/speechPlayer/src/speechWaveGenerator.cpp
EOF

# 6. Target binary hashes (files shipped in extension/vendor/speech/, not inside this source zip)
cat > "$STAGE/TARGET_BINARIES.sha256" <<EOF
${EXPECTED_DATA_SHA256}  piper_phonemize.data
${EXPECTED_JS_SHA256}  piper_phonemize.js
${EXPECTED_WASM_SHA256}  piper_phonemize.wasm
EOF

# 7. Machine-readable provenance manifest (deterministic, no wall-clock timestamp)
cat > "$STAGE/PROVENANCE.json" <<EOF
{
  "schema_version": 1,
  "package": "lilt-reader-phonemizer-sources",
  "combined_license": "GPL-3.0-or-later (distributed in Lilt Reader under GPL-3.0-only)",
  "source_date_epoch": ${SOURCE_DATE_EPOCH},
  "target_binaries": {
    "npm_package": "@diffusionstudio/piper-wasm@1.0.0",
    "npm_integrity": "sha512-4Hgh7wJ1PuGEVgVi1CpducESnyXwjFRJN4zXjYRpxgquM+Zh6Eqq8ZaiGpCKm4yXvT1Y2SPQXbv0dEckFD9NaQ==",
    "extension_path": "extension/vendor/speech/",
    "files": [
      {
        "name": "piper_phonemize.data",
        "bytes": 18077249,
        "sha256": "${EXPECTED_DATA_SHA256}"
      },
      {
        "name": "piper_phonemize.js",
        "bytes": 120714,
        "sha256": "${EXPECTED_JS_SHA256}"
      },
      {
        "name": "piper_phonemize.wasm",
        "bytes": 635212,
        "sha256": "${EXPECTED_WASM_SHA256}"
      }
    ]
  },
  "included_sources": [
    {
      "name": "diffusion-studio/piper-wasm",
      "archive_path": "diffusion-studio-piper-wasm/",
      "repo_url": "https://github.com/diffusion-studio/piper-wasm",
      "commit": "${PIPER_WASM_COMMIT}",
      "commit_date": "2024-07-05T10:54:31Z",
      "declared_license": "MIT",
      "verification": "verified_binary_match",
      "notes": "Contains package.json, README.md, .gitignore. Prebuilt build/piper_phonemize.{data,js,wasm} verified against target_binaries and excluded from this source archive."
    },
    {
      "name": "wide-video/piper-phonemize",
      "archive_path": "wide-video-piper-phonemize/",
      "repo_url": "https://github.com/wide-video/piper-phonemize",
      "branch": "wide.video",
      "commit": "${PIPER_PHONEMIZE_COMMIT}",
      "commit_date": "2024-04-02T12:25:30Z",
      "declared_license": "MIT",
      "vendored_dependencies": [
        {
          "name": "nlohmann/json",
          "version": "3.11.2",
          "path": "wide-video-piper-phonemize/src/json.hpp",
          "license": "MIT",
          "verification": "verified_in_wasm_symbols_and_path"
        },
        {
          "name": "uni-algo",
          "version": "0.8.1",
          "unicode_version": "15.0.0",
          "path": "wide-video-piper-phonemize/src/uni_algo.h",
          "license": "MIT OR Public Domain",
          "verification": "verified_bit_for_bit_emscripten_3_1_47"
        }
      ],
      "excluded_files": [
        {
          "path": "etc/libtashkeel_model.ort",
          "bytes": 10261536,
          "sha256": "${EXPECTED_TASHKEEL_SHA256}",
          "reason": "Pre-trained Arabic ONNX model unused in WASM build (tashkeel.cpp and onnxruntime removed in cfff8e52)"
        }
      ],
      "verification": "verified_bit_for_bit_emscripten_3_1_47",
      "notes": "Verified end-to-end inside disposable debian:11.3 container with Emscripten 3.1.47 (scripts/verify-phonemizer.sh): piper_phonemize.{data,js,wasm} match target_binaries bit-for-bit and pass Node.js en-us/en-gb-x-rp functional equivalence tests."
    },
    {
      "name": "rhasspy/espeak-ng (ExternalProject_Add WASM build revision)",
      "archive_path": "rhasspy-espeak-ng-0f65aa30/",
      "repo_url": "https://github.com/rhasspy/espeak-ng",
      "commit": "${ESPEAK_NG_EXTERNAL_COMMIT}",
      "commit_date": "2023-09-13T20:13:13Z",
      "version": "1.52-dev (CMake 1.52.0.1)",
      "declared_license": "GPL-3.0-or-later (COPYING); ucd-tools GPL-3.0-or-later + Unicode data (COPYING.UCD); speechPlayer GPL-3.0-or-later; Windows getopt.c BSD-2-Clause (COPYING.BSD2); unused android/ Apache-2.0 (COPYING.APACHE)",
      "verification": "verified_bit_for_bit_emscripten_3_1_47",
      "notes": "Pinned directly in wide-video/piper-phonemize/CMakeLists.txt; rebuilt offline inside debian:11.3 (GLIBC 2.31) via scripts/verify-phonemizer.sh, reproducing both piper_phonemize.wasm and all 494/494 files in piper_phonemize.data bit-for-bit."
    },
    {
      "name": "rhasspy/espeak-ng (host espeak-ng-data build revision diff)",
      "archive_path": "patches/rhasspy-espeak-ng-0f65aa30-to-8593723f.patch",
      "repo_url": "https://github.com/rhasspy/espeak-ng",
      "branch": "master",
      "commit": "${ESPEAK_NG_DATA_COMMIT}",
      "commit_date": "2023-11-27T21:00:32Z",
      "verification": "verified_equivalent_zero_data_diff",
      "notes": "Upstream README clones master HEAD (unchanged since 2023-11-27). Zero diff vs 0f65aa30 in C sources, autotools, dictsource/, phsource/, or espeak-ng-data/. Building 0f65aa30 inside debian:11.3 reproduces 494/494 files in piper_phonemize.data bit-for-bit."
    }
  ],
  "external_not_bundled": [
    {
      "name": "emscripten-core/emsdk",
      "repo_url": "https://github.com/emscripten-core/emsdk",
      "version": "3.1.47",
      "tag_commit": "37b85e9eaee5be090569d018cca77a15cacc11b7",
      "emscripten_releases_hash": "39ade279e75e6d17dd6b7eb9fba2006e61fe966b",
      "license": "MIT / NCSA",
      "verification": "verified_via_docker_rebuild",
      "notes": "External compiler toolchain executed inside disposable debian:11.3 container by scripts/verify-phonemizer.sh with the documented one-line sed workaround on cache/sysroot/include/wchar.h."
    },
    {
      "name": "debian:11.3 build container",
      "version": "11.3",
      "verification": "verified_via_docker_rebuild",
      "notes": "Build OS image (GLIBC 2.31) verified in scripts/verify-phonemizer.sh; strips retired security.debian.org inside container with automatic archive.debian.org fallback."
    },
    {
      "name": "wide-video/piper-wasm",
      "repo_url": "https://github.com/wide-video/piper-wasm",
      "commit": "7a9170ab4b58c241e472fea8d6f67d0e5ca5ac21",
      "notes": "README-only repository from which diffusion-studio/piper-wasm copied the build recipe."
    }
  ]
}
EOF

# 8. Deterministic SHA256SUMS.txt covering every regular file in the archive
(
  cd "$STAGE"
  find . -type f ! -name 'SHA256SUMS.txt' | sed 's|^\./||' | sort | xargs -d '\n' sha256sum > SHA256SUMS.txt
)

# 9. Normalize mtimes (including symlinks) and package deterministically
python3 - "$WORK_DIR/stage" "$SOURCE_DATE_EPOCH" <<'PY'
import os, sys

root = sys.argv[1]
ts = int(sys.argv[2])

for dirpath, dirnames, filenames in os.walk(root):
    dirnames.sort()
    filenames.sort()
    for name in filenames:
        p = os.path.join(dirpath, name)
        os.utime(p, (ts, ts), follow_symlinks=False)
    for name in dirnames:
        p = os.path.join(dirpath, name)
        if os.path.islink(p):
            os.utime(p, (ts, ts), follow_symlinks=False)
for dirpath, dirnames, _ in os.walk(root, topdown=False):
    os.utime(dirpath, (ts, ts), follow_symlinks=False)
PY

mkdir -p "$(dirname "$OUT_ZIP")"
rm -f "$OUT_ZIP"
(
  cd "$WORK_DIR/stage"
  find phonemizer-sources -mindepth 1 \( -type f -o -type l \) | sort | zip -q -X -y -@ "$OUT_ZIP"
)

unzip -tq "$OUT_ZIP"
ls -lh "$OUT_ZIP"
sha256sum "$OUT_ZIP"
