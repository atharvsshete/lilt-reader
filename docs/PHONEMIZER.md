# Phonemizer GPL Source & Provenance

Lilt Reader bundles three WebAssembly phonemizer artifacts under `extension/vendor/speech/` (copied during `build.sh` from `node_modules/@diffusionstudio/piper-wasm/build/`):

| File | Size (bytes) | SHA-256 |
| --- | ---: | --- |
| `piper_phonemize.data` | 18,077,249 | `29f1025eb23a5b5c192cd14a6efbce4509402ff265405072ee6f7d1a09b78f8c` |
| `piper_phonemize.js` | 120,714 | `fef0c2fc442d24fdef5c7c7cc37d5da2314407640fe11ab1bfe347c723dff19b` |
| `piper_phonemize.wasm` | 635,212 | `b777cd107a91d2bcc6a1ea46f2c26a662a7407394fe84589198aeaa83dd7a9d6` |

Although the `@diffusionstudio/piper-wasm` npm package declares `"license": "MIT"`, `piper_phonemize.wasm` statically links **eSpeak NG** (GPL-3.0-or-later) and `piper_phonemize.data` packages compiled eSpeak NG phoneme tables and dictionaries. The combined phonemizer binary is therefore subject to **GPL-3.0-or-later** (compatible with Lilt Reader's **GPL-3.0-only** license), requiring corresponding source code and build instructions for distribution.

## Assembling the Source Bundle

Run from the repository root:

```sh
bash scripts/phonemizer-sources.sh
```

This deterministically assembles `dist/phonemizer-sources.zip` (verifying bundled binary hashes, pinning exact upstream commits, recording `PROVENANCE.json`, `TARGET_BINARIES.sha256`, and `SHA256SUMS.txt`, and normalizing file timestamps via `SOURCE_DATE_EPOCH`). If local clones containing the pinned commits exist under `.test/piper-src`, `.test/piper-phonemize`, and `.test/espeak-ng` (or via `PIPER_WASM_SRC`, `PIPER_PHONEMIZE_SRC`, and `ESPEAK_NG_SRC`), the script reads them offline; otherwise it fetches the pinned commits from GitHub into a temporary directory.

## Component Inventory & Verification Status

Each component below records its exact pinned revision, license, and verification status (verified end-to-end with **100% bit-for-bit parity** across all three artifacts via `scripts/verify-phonemizer.sh`; see `docs/REBUILD-RESULT.md`).

| Component | Upstream URL | Revision / Version | License | Included in ZIP | Verification Status |
| --- | --- | --- | --- | --- | --- |
| `@diffusionstudio/piper-wasm` (wrapper & recipe) | `https://github.com/diffusion-studio/piper-wasm` | `022edba0455ef024574747e1134ef893f1d71b76` (npm `1.0.0`, 2024-07-05) | Package marked MIT | Yes (metadata/README only; `build/*` prebuilts excluded) | **Verified**: `build/piper_phonemize.{data,js,wasm}` match bundled SHA-256 hashes byte-for-byte; npm tarball integrity `sha512-4Hgh7wJ1PuGEVgVi1CpducESnyXwjFRJN4zXjYRpxgquM+Zh6Eqq8ZaiGpCKm4yXvT1Y2SPQXbv0dEckFD9NaQ==`. |
| `wide-video/piper-phonemize` (fork of `rhasspy/piper-phonemize`) | `https://github.com/wide-video/piper-phonemize` | `cfff8e52ebaea37c7e953ae2d06b174acb827ac4` (branch `wide.video`, 2024-04-02) | MIT (`LICENSE.md`) | Yes (`wide-video-piper-phonemize/`; excludes unused `etc/libtashkeel_model.ort`) | **Verified bit-for-bit**: rebuilt with Emscripten `3.1.47` inside `debian:11.3` via `scripts/verify-phonemizer.sh`, reproducing `piper_phonemize.wasm` and `piper_phonemize.js` byte-for-byte. |
| `nlohmann/json` (vendored in `piper-phonemize`) | `src/json.hpp` inside `wide-video/piper-phonemize` | `3.11.2` | MIT | Yes (in-tree) | **Verified bit-for-bit**: compiled in-tree into identical `piper_phonemize.wasm`. |
| `uni-algo` (vendored in `piper-phonemize`) | `src/uni_algo.h` inside `wide-video/piper-phonemize` | `0.8.1` (Unicode `15.0.0`) | MIT or Public Domain (`licenses/uni-algo/LICENSE.md`) | Yes (in-tree) | **Verified bit-for-bit**: compiled in-tree into identical `piper_phonemize.wasm`. |
| `rhasspy/espeak-ng` (C/C++ library & data compiled to WASM) | `https://github.com/rhasspy/espeak-ng` | `0f65aa301e0d6bae5e172cc74197d32a6182200f` (2023-09-13, version `1.52-dev` / `1.52.0.1`) | GPL-3.0-or-later (`COPYING`); `src/ucd-tools` GPL-3.0-or-later + Unicode data (`COPYING.UCD`); `src/speechPlayer` GPL-3.0-or-later; Windows `getopt.c` BSD-2-Clause (`COPYING.BSD2`); unused `android/` Apache-2.0 (`COPYING.APACHE`) | Yes (`rhasspy-espeak-ng-0f65aa30/`) | **Verified bit-for-bit**: pinned in upstream `CMakeLists.txt`; rebuilt offline inside `debian:11.3` (`GLIBC 2.31`) via `scripts/verify-phonemizer.sh`, reproducing both `piper_phonemize.wasm` and all 494/494 files in `piper_phonemize.data` byte-for-byte. |
| `rhasspy/espeak-ng` (host data build revision) | `https://github.com/rhasspy/espeak-ng` | `8593723f10cfd9befd50de447f14bf0a9d2a14a4` (branch `master`, 2023-11-27) | Same as above | Yes (exact diff `patches/rhasspy-espeak-ng-0f65aa30-to-8593723f.patch`) | **Verified equivalent**: differs from `0f65aa30` in only 7 CMake/compat/symlink files (zero diff in C sources, autotools, `dictsource/`, `phsource/`, or `espeak-ng-data/`). |
| `wide-video/piper-wasm` (origin of build instructions) | `https://github.com/wide-video/piper-wasm` | `7a9170ab4b58c241e472fea8d6f67d0e5ca5ac21` | No license file in repo (README recipe only) | Referenced only | Recipe copied verbatim into `diffusion-studio/piper-wasm/README.md`. |
| Emscripten SDK (`emsdk`) | `https://github.com/emscripten-core/emsdk` | `3.1.47` (tag commit `37b85e9eaee5be090569d018cca77a15cacc11b7`, releases hash `39ade279e75e6d17dd6b7eb9fba2006e61fe966b`) | MIT / NCSA | **No (external compiler toolchain)** | **Verified via Docker rebuild**: executed inside disposable `debian:11.3` container (`scripts/verify-phonemizer.sh`) with documented one-line `wchar.h` workaround; produced byte-identical outputs. |
| Build OS & host tools | Docker `debian:11.3` (`build-essential`, `cmake`, `autoconf`, `automake`, `libtool`, `autogen`, `python3`, `pkg-config`, `curl`, `git`, `ca-certificates`) | Debian 11.3 (`GLIBC 2.31`) | Various FOSS | **No (external build environment)** | **Verified via Docker rebuild**: `security.debian.org` retired `bullseye-security`, so `scripts/verify-phonemizer.sh` strips that line inside the container (with automatic `archive.debian.org` fallback). |

### Explicitly Excluded Unused Files

1. `diffusion-studio/piper-wasm/build/piper_phonemize.{data,js,wasm}`: prebuilt binary outputs (not source). Their expected SHA-256 checksums are recorded in `TARGET_BINARIES.sha256` and `PROVENANCE.json`.
2. `wide-video/piper-phonemize/etc/libtashkeel_model.ort` (10,261,536 bytes, SHA-256 `9f27090af3e0f661913af048a739632a3f577b3233512551d8c90580ccad4aa8`): pre-trained ONNX Runtime neural weights for Arabic diacritization (`mush42/libtashkeel`). Commit `cfff8e52` removed `src/tashkeel.cpp` and `onnxruntime` from the CMake build; the model is neither compiled into `piper_phonemize.wasm` nor preloaded into `piper_phonemize.data`. It is only referenced by `add_test` (disabled via `-DBUILD_TESTING=OFF`) and `install(FILES ...)` (never run by the WASM build).

## Forensic Evidence Summary

Inspection of the bundled artifacts in `extension/vendor/speech/` established:

- `piper_phonemize.wasm` contains embedded compile-time paths `/wasm/modules/piper-phonemize/build/e/src/espeak_ng_external/src/libespeak-ng/dictionary.c` and `/wasm/modules/piper-phonemize/src/json.hpp`, matching the container path `/wasm/modules/` and CMake `ExternalProject_Add` layout in upstream `README.md`.
- `piper_phonemize.wasm` contains the `--input` CLI option introduced in `wide-video/piper-phonemize@cfff8e52` and `nlohmann::json_abi_v3_11_2` matching vendored `src/json.hpp`.
- `piper_phonemize.js` preloads 494 files totaling 18,077,249 bytes from `/espeak-ng-data` into `piper_phonemize.data`. Of those 494 files:
  - 327 static files (`lang/`, `voices/`, etc.) are byte-for-byte identical to `rhasspy/espeak-ng/espeak-ng-data/`.
  - Compiling `rhasspy/espeak-ng` natively (`./autogen.sh && ./configure && make`) generates all 167 compiled files (113 `*_dict` including extended `cmn_dict`, `ru_dict`, and `yue_dict`; 49 `mbrola_ph/*_phtrans`; plus `intonations`, `phondata`, `phondata-manifest`, `phonindex`, `phontab`) with 486/494 total files byte-for-byte identical and the remaining 8 (`chr_dict`, `da_dict`, `ja_dict`, `kok_dict`, `my_dict`, `sd_dict`, `shn_dict`, `vi_dict`) matching in exact byte length.

## Upstream Build Instructions (From Source Archive)

These instructions reproduce the upstream build documented in `diffusion-studio/piper-wasm/README.md` (adapted from `wide-video/piper-wasm`) using the sources inside `dist/phonemizer-sources.zip` without fetching unpinned Git HEADs.

### Prerequisites

- Docker with `debian:11.3` (or an equivalent Linux environment with `build-essential`, `cmake`, `ca-certificates`, `curl`, `pkg-config`, `git`, `python3`, `autogen`, `automake`, `autoconf`, `libtool`).
- Emscripten SDK `3.1.47` (`https://github.com/emscripten-core/emsdk`, tag `3.1.47`).

### Step-by-Step Build

```sh
# 1. Start container with an empty workspace mounted at /wasm and unpack dist/phonemizer-sources.zip
docker run -it -v "$(pwd)":/wasm -w /wasm debian:11.3
apt-get update
apt-get install --yes --no-install-recommends \
  build-essential cmake ca-certificates curl pkg-config git python3 \
  autogen automake autoconf libtool unzip zip

mkdir -p /wasm/modules
unzip -q /wasm/phonemizer-sources.zip -d /wasm/src-bundle

# 2. Install Emscripten 3.1.47 and apply the documented wchar.h workaround
git clone --depth 1 --branch 3.1.47 https://github.com/emscripten-core/emsdk.git /wasm/modules/emsdk
cd /wasm/modules/emsdk
./emsdk install 3.1.47
./emsdk activate 3.1.47
source ./emsdk_env.sh
TOOLCHAIN_FILE="$EMSDK/upstream/emscripten/cmake/Modules/Platform/Emscripten.cmake"
sed -i -E 's/int\s+(iswalnum|iswalpha|iswblank|iswcntrl|iswgraph|iswlower|iswprint|iswpunct|iswspace|iswupper|iswxdigit)\(wint_t\)/\/\/\0/g' \
  ./upstream/emscripten/cache/sysroot/include/wchar.h

# 3. Build host espeak-ng to compile /espeak-ng-data (uses rhasspy/espeak-ng 0f65aa30;
#    optionally apply patches/rhasspy-espeak-ng-0f65aa30-to-8593723f.patch with `git apply`,
#    which has zero effect on autotools or espeak-ng-data outputs)
cp -a /wasm/src-bundle/phonemizer-sources/rhasspy-espeak-ng-0f65aa30 /wasm/modules/espeak-ng
cd /wasm/modules/espeak-ng
./autogen.sh
./configure
make

# 4. Prepare wide-video/piper-phonemize and point ExternalProject_Add at the local espeak-ng archive
#    (to build offline without re-downloading 0f65aa30.zip from GitHub)
cp -a /wasm/src-bundle/phonemizer-sources/wide-video-piper-phonemize /wasm/modules/piper-phonemize
(cd /wasm/src-bundle/phonemizer-sources && zip -q -r -y /wasm/modules/espeak-ng-0f65aa30.zip rhasspy-espeak-ng-0f65aa30)
sed -i 's|https://github.com/rhasspy/espeak-ng/archive/0f65aa301e0d6bae5e172cc74197d32a6182200f.zip|/wasm/modules/espeak-ng-0f65aa30.zip|' \
  /wasm/modules/piper-phonemize/CMakeLists.txt

cd /wasm/modules/piper-phonemize
emmake cmake -Bbuild -DCMAKE_INSTALL_PREFIX=install \
  -DCMAKE_TOOLCHAIN_FILE="$TOOLCHAIN_FILE" \
  -DBUILD_TESTING=OFF -G "Unix Makefiles" \
  -DCMAKE_CXX_FLAGS="-O3 -s INVOKE_RUN=0 -s MODULARIZE=1 -s EXPORT_NAME='createPiperPhonemize' -s EXPORTED_FUNCTIONS='[_main]' -s EXPORTED_RUNTIME_METHODS='[callMain, FS]' --preload-file /wasm/modules/espeak-ng/espeak-ng-data@/espeak-ng-data"

# First build pass compiles espeak-ng up to the host-exec data step, which fails under WASM ("Permission denied")
emmake cmake --build build --config Release || true

# Apply the two documented upstream workarounds for cross-compiling espeak_ng_external
sed -i 's+$(MAKE) $(MAKESILENT) -f CMakeFiles/data.dir/build.make CMakeFiles/data.dir/build+#\0+g' \
  /wasm/modules/piper-phonemize/build/e/src/espeak_ng_external-build/CMakeFiles/Makefile2
sed -i 's/using namespace std/\/\/\0/g' \
  /wasm/modules/piper-phonemize/build/e/src/espeak_ng_external/src/speechPlayer/src/speechWaveGenerator.cpp

# Final build produces build/piper_phonemize.{data,js,wasm}
emmake cmake --build build --config Release
```

## Verified Rebuild & Remaining Limitations

Run `./scripts/verify-phonemizer.sh` from the repository root to repeat the full disposable `debian:11.3` + Emscripten `3.1.47` rebuild, checksum comparison, byte-for-byte `cmp` check, and Node.js functional equivalence check. Full hashes, toolchain versions, and logs are recorded in `docs/REBUILD-RESULT.md`.

1. **Verified 100% bit-for-bit parity**: Two independent disposable-container runs rebuilt `piper_phonemize.data`, `piper_phonemize.js`, and `piper_phonemize.wasm` with identical SHA-256 hashes and zero byte differences against `extension/vendor/speech/` and passed `en-us` / `en-gb-x-rp` functional equivalence checks in Node.js.
2. **External network dependencies for compiler & base OS**: `dist/phonemizer-sources.zip` bundles all phonemizer and `espeak-ng` sources, but `./scripts/verify-phonemizer.sh` fetches `debian:11.3`, Debian `bullseye` packages (stripping retired `security.debian.org` inside the container, with automatic `archive.debian.org` fallback), and `emsdk 3.1.47` over the network. An air-gapped build additionally requires archiving the container image/apt mirror and `emsdk 3.1.47`.
3. **Bit-for-bit environment sensitivities**: Byte-identical `piper_phonemize.data` requires Debian 11's `GLIBC 2.31` `qsort` ordering, byte-identical `piper_phonemize.wasm` requires the `/wasm` container mount path, and Emscripten `3.1.47` still requires the upstream one-line `wchar.h` sysroot `sed` workaround.
4. **Release distribution**: Publish `dist/phonemizer-sources.zip` (and its SHA-256) alongside `dist/lilt-reader.zip` in release assets and AMO source submission so GPL-3.0 Section 6 corresponding source obligations are satisfied.
