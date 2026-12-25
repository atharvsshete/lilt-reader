# Phonemizer End-to-End Emscripten 3.1.47 Rebuild Verification

## Summary

End-to-end rebuilding of the bundled WebAssembly phonemizer (`piper_phonemize.data`, `piper_phonemize.js`, `piper_phonemize.wasm`) from `dist/phonemizer-sources.zip` using **Emscripten `3.1.47`** inside a disposable `debian:11.3` Docker container **succeeded with 100% bit-for-bit reproducibility across all three artifacts** (two independent full runs: initial verification run in 2m48s and clean `./scripts/verify-phonemizer.sh` run in 2m50s).

- **Byte-for-byte parity**: `3 / 3` artifacts (`piper_phonemize.data`, `piper_phonemize.js`, `piper_phonemize.wasm`) match both `phonemizer-sources/TARGET_BINARIES.sha256` and the shipped binaries in `extension/vendor/speech/` (copied from `@diffusionstudio/piper-wasm@1.0.0`) with zero byte differences (`cmp` and `sha256sum` verified).
- **Functional verification**: Node.js execution invoking `createPiperPhonemize` with the same CLI interface used by `extension/speech.js` (`-l <voice> --input <json> --espeak_data /espeak-ng-data`) passed all `en-us` and `en-gb-x-rp` English test cases with identical phonemes and `phoneme_ids` outputs between shipped and rebuilt artifacts.
- **Reproducible script**: [`scripts/verify-phonemizer.sh`](../scripts/verify-phonemizer.sh) automates the entire disposable container rebuild, archive checksum verification, hash/byte comparison, and Node.js functional equivalence test without modifying shipped binaries or host configuration.

## Artifact Hash Comparison

Source archive verified during the rebuild runs:
- `dist/phonemizer-sources.zip` (pre-integration snapshot `18,447,328` bytes, SHA-256 `c1ec6df440d4a2e48cc0577a5adfbd078114641436e1ca85e6e159534872752b`; subsequent assemblies include this report and `verify-phonemizer.sh` with current checksums in `dist/SHA256SUMS` and internal `SHA256SUMS.txt`).

| Artifact | Size (bytes) | Shipped / `TARGET_BINARIES.sha256` SHA-256 | Rebuilt (Emscripten 3.1.47 in `debian:11.3`) SHA-256 | Result |
| --- | ---: | --- | --- | --- |
| `piper_phonemize.data` | 18,077,249 | `29f1025eb23a5b5c192cd14a6efbce4509402ff265405072ee6f7d1a09b78f8c` | `29f1025eb23a5b5c192cd14a6efbce4509402ff265405072ee6f7d1a09b78f8c` | **Exact bit-for-bit match (`cmp` exit 0)** |
| `piper_phonemize.js` | 120,714 | `fef0c2fc442d24fdef5c7c7cc37d5da2314407640fe11ab1bfe347c723dff19b` | `fef0c2fc442d24fdef5c7c7cc37d5da2314407640fe11ab1bfe347c723dff19b` | **Exact bit-for-bit match (`cmp` exit 0)** |
| `piper_phonemize.wasm` | 635,212 | `b777cd107a91d2bcc6a1ea46f2c26a662a7407394fe84589198aeaa83dd7a9d6` | `b777cd107a91d2bcc6a1ea46f2c26a662a7407394fe84589198aeaa83dd7a9d6` | **Exact bit-for-bit match (`cmp` exit 0)** |

### Key Provenance Confirmations

1. **`wide-video/piper-phonemize@cfff8e52ebaea37c7e953ae2d06b174acb827ac4` confirmed**: Previously marked as inferred in `docs/PHONEMIZER.md`, building this exact commit from `dist/phonemizer-sources.zip` with Emscripten `3.1.47` reproduced `piper_phonemize.wasm` and `piper_phonemize.js` byte-for-byte.
2. **`rhasspy/espeak-ng@0f65aa301e0d6bae5e172cc74197d32a6182200f` confirmed for both WASM and `espeak-ng-data`**: Building `espeak-ng-data` natively inside `debian:11.3` (`GLIBC 2.31-13+deb11u3`) directly from `rhasspy-espeak-ng-0f65aa30` (without even needing the 7-file `0f65aa30..8593723f` patch) resolved the 8 `*_dict` `qsort` tie-breaking differences previously seen on a newer host glibc, producing an exact `494/494` byte-for-byte match for `piper_phonemize.data`.
3. **Offline `ExternalProject_Add` source substitution confirmed**: Repacking `rhasspy-espeak-ng-0f65aa30` locally to `/wasm/modules/espeak-ng-0f65aa30.zip` and pointing `CMakeLists.txt` at it avoids downloading `0f65aa30.zip` from GitHub while preserving identical output bytes.
4. **Excluded `etc/libtashkeel_model.ort` confirmed unused**: Omitting the 10.3 MB ONNX file from `dist/phonemizer-sources.zip` had zero impact on the build or output binaries.

## Build Environment & Toolchain

- **Docker invocation**: Disposable container (`docker --context default run --rm`), mounting only a dedicated per-run scratch directory under `.test/phonemizer-verify.XXXXXX` at `/wasm`. No host configuration changes were made.
- **Base image**: `debian:11.3` (`debian@sha256:859ea45db307402ee024b153c7a63ad4888eb4751921abbef68679fc73c4c739`, `amd64`)
- **Container OS & native host tools**:
  - `gcc (Debian 10.2.1-6) 10.2.1 20210110`
  - `cmake version 3.18.4`
  - `Python 3.9.2`
  - `ldd (Debian GLIBC 2.31-13+deb11u3) 2.31`
- **Emscripten toolchain**:
  - `emsdk` tag `3.1.47` (verified commit `37b85e9eaee5be090569d018cca77a15cacc11b7`)
  - `emcc (Emscripten gcc/clang-like replacement + linker emulating GNU ld) 3.1.47 (431685f05c67f0424c11473cc16798b9587bb536)`
- **Host Node.js (functional test)**: `v26.15.1`
- **Build pass behavior**:
  - Pass 1 stopped at `[ 24%] Compile intonations` with `Permission denied` (`CMakeFiles/data.dir/build.make:195: espeak-ng-data/intonations`, exit status `1`), matching upstream's documented cross-compilation sequence.
  - Applying the three documented upstream `sed` workarounds (`wchar.h`, `espeak_ng_external-build/CMakeFiles/Makefile2`, and `speechWaveGenerator.cpp`) allowed pass 2 to finish cleanly at `[100%] Built target piper_phonemize_exe`.

### Blocker Encountered & Container-Only Resolution

- **Debian 11 `bullseye-security` HTTP 404**: Running unmodified `apt-get update && apt-get install` in `debian:11.3` failed to download packages from `http://security.debian.org/debian-security` (`404 Not Found` on 30 `.deb` files), because Debian 11 security updates were retired from the live `security.debian.org` endpoint.
- **Resolution**: Removing only the `security.debian.org` line from `/etc/apt/sources.list` inside the disposable container (`sed -i '/security\.debian\.org/d' /etc/apt/sources.list`) allowed `apt-get install` to succeed cleanly from `http://deb.debian.org/debian` (`bullseye` + `bullseye-updates`). `scripts/verify-phonemizer.sh` also includes an automatic container-only fallback to `http://archive.debian.org/debian` (with `Acquire::Check-Valid-Until=false`) in case `deb.debian.org` later archives `bullseye`.

## Functional Equivalence Test Results

Although the rebuilt artifacts are bit-for-bit identical to the shipped binaries, `scripts/verify-phonemizer.sh` also executes both the rebuilt and shipped `piper_phonemize.{js,wasm,data}` bundles in Node.js using the exact invocation pattern from `extension/speech.js` (`createPiperPhonemize` with `getPreloadedPackage` + `callMain(["-l", voice, "--input", JSON.stringify([{text}]), "--espeak_data", "/espeak-ng-data"])`).

| Voice | Input Text | Output IPA (`phonemes`) | `phoneme_ids` Count | Shipped vs. Rebuilt |
| --- | --- | --- | ---: | --- |
| `en-us` | `Hello, world! Reading PDFs aloud in Lilt Reader.` | `həlˈoʊ, wˈɜːld!ɹˈiːdɪŋ pˌiːdˌiːˈɛfs ɐlˈaʊd ɪn lˈɪlt ɹˈiːdɚ.` | 124 | Identical JSON (`exit 0`) |
| `en-gb-x-rp` | `Hello, world! Reading PDFs aloud in Lilt Reader.` | `həlˈəʊ, wˈɜːld!ɹˈiːdɪŋ pˌiːdˌiːˈɛfs ɐlˈaʊd ɪn lˈɪlt ɹˈiːdɐ.` | 124 | Identical JSON (`exit 0`) |
| `en-us` | `The quick brown fox jumps over 42 lazy dogs.` | `ðə kwˈɪk bɹˈaʊn fˈɑːks dʒˈʌmps ˌoʊvɚ fˈoːɹɾi tˈuː lˈeɪzi dˈɑːɡz.` | 131 | Identical JSON (`exit 0`) |

## How to Reproduce

From the repository root (requires Docker with an active context, `unzip`, `sha256sum`, `cmp`, and `node`):

```sh
./scripts/verify-phonemizer.sh
```

Useful environment overrides:
- `DOCKER_CONTEXT=default` (default; set to another Docker context if needed)
- `SOURCE_ZIP=dist/phonemizer-sources.zip`
- `SHIPPED_DIR=extension/vendor/speech`
- `BASE_IMAGE=debian:11.3`
- `KEEP_SCRATCH=1` (retains `.test/phonemizer-verify.XXXXXX` after exit for inspection)

## Exact Remaining Limitations

1. **External network dependencies for the compiler & base OS**: `dist/phonemizer-sources.zip` bundles all phonemizer and `espeak-ng` sources, but verification still fetches `debian:11.3` (Docker Hub), Debian `bullseye` apt packages, and `emscripten-core/emsdk` `3.1.47` (plus Emscripten's prebuilt LLVM/Binaryen/Node SDK binaries) over the network. A fully air-gapped rebuild would additionally require archiving the container image/apt mirror and the `emsdk 3.1.47` toolchain artifacts.
2. **Debian 11 `bullseye` archive lifecycle**: `security.debian.org` already returns `404` for `bullseye-security`. `scripts/verify-phonemizer.sh` mitigates this inside the container and falls back to `archive.debian.org` if `deb.debian.org` drops `bullseye`, but future changes to Debian's archive mirrors or Docker Hub retention of `debian:11.3` could require pointing `BASE_IMAGE` at a preserved `debian:11.3` snapshot.
3. **Host glibc sensitivity for `piper_phonemize.data` byte-for-byte parity**: Exact bit-for-bit reproduction of `piper_phonemize.data` requires building `espeak-ng` under Debian 11's `GLIBC 2.31` (as in `debian:11.3`). Building `espeak-ng` natively on newer glibc versions produces functionally valid dictionaries of identical byte lengths, with 8 `*_dict` files differing in internal `qsort` entry order.
4. **Hardcoded `/wasm` container path for bit-for-bit WASM parity**: `piper_phonemize.wasm` embeds compile-time paths under `/wasm/modules/...`; changing the container mount path from `/wasm` will change embedded path strings and therefore alter the `.wasm` SHA-256 even though functionality is unchanged.
5. **Upstream `wchar.h` sysroot patch**: Reproducing the upstream build requires commenting out `isw*` prototypes in Emscripten `3.1.47`'s `cache/sysroot/include/wchar.h` to avoid macro collisions with `espeak-ng/src/include/compat/wctype.h`.
