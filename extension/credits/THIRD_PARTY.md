# Credits and licenses

Lilt Reader is GPL-3.0-only. See LICENSE and the packaged credits/GPL.txt.

- Mozilla Readability 0.6.0, Apache-2.0. See vendor/Readability.js and vendor/LICENSE.md. https://github.com/mozilla/readability
- Mozilla PDF.js 4.10.38, Apache-2.0. See vendor/pdf*.mjs and vendor/pdf-LICENSE. https://github.com/mozilla/pdf.js/tree/v4.10.38
- pdf-lib 1.17.1, MIT. See vendor/pdf-lib.esm.min.js and vendor/pdf-lib-LICENSE. https://github.com/Hopding/pdf-lib
- ONNX Runtime Web 1.17.3, MIT. See vendor/speech/ORT-LICENSE and ORT-NOTICES. https://github.com/microsoft/onnxruntime/tree/v1.17.3
- @diffusionstudio/piper-wasm 1.0.0 by Konstantin Paulus, npm wrapper marked MIT (https://github.com/diffusion-studio/piper-wasm, commit 022edba0455ef024574747e1134ef893f1d71b76; build recipe adapted from https://github.com/wide-video/piper-wasm). The bundled WebAssembly phonemizer (`vendor/speech/piper_phonemize.{js,wasm,data}`) is reproducibly built from wide-video/piper-phonemize (https://github.com/wide-video/piper-phonemize, branch `wide.video` commit cfff8e52, fork of https://github.com/rhasspy/piper-phonemize, MIT; vendoring nlohmann/json 3.11.2 [MIT] and uni-algo 0.8.1 [MIT/Public Domain]) statically linked with rhasspy/espeak-ng (https://github.com/rhasspy/espeak-ng, commits 0f65aa30 and 8593723f, fork of https://github.com/espeak-ng/espeak-ng, GPL-3.0-or-later, including ucd-tools [GPL-3.0-or-later + Unicode data under COPYING.UCD], speechPlayer [GPL-3.0-or-later], and compiled espeak-ng-data). Retain GPL-3.0 terms (credits/GPL.txt) for the combined distribution. See docs/PHONEMIZER.md, docs/REBUILD-RESULT.md, scripts/phonemizer-sources.sh, scripts/verify-phonemizer.sh, and the generated dist/phonemizer-sources.zip for corresponding source provenance, verified bit-for-bit Emscripten 3.1.47 rebuild instructions, and hashes.
- On-demand, unmodified Piper models from https://huggingface.co/rhasspy/piper-voices (repository marked MIT, see credits/upstream-README.md and MIT.txt). The model cards identify training history and dataset licenses separately. Voice names in Lilt are aliases.
- US English uses en/en_US/libritts_r/medium, trained on LibriTTS-R by Koizumi et al. https://www.openslr.org/141/ (CC BY 4.0, credits/MODEL_CARD).
- UK English uses en/en_GB/vctk/medium, trained on CSTR VCTK Corpus 0.92 by Yamagishi, Veaux and MacDonald. https://datashare.ed.ac.uk/handle/10283/3443 (CC BY 4.0, credits/VCTK_CARD). See credits/CC-BY-4.0.txt.

Paths above are relative to the extension root. No speech models are included in the ZIP.
