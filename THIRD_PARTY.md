# Credits and licenses

Lilt Reader is GPL-3.0-only. See LICENSE and the packaged credits/GPL.txt.

- Mozilla Readability 0.6.0, Apache-2.0. See vendor/Readability.js and vendor/LICENSE.md. https://github.com/mozilla/readability
- Mozilla PDF.js 4.10.38, Apache-2.0. See vendor/pdf*.mjs and vendor/pdf-LICENSE. https://github.com/mozilla/pdf.js/tree/v4.10.38
- pdf-lib 1.17.1, MIT. See vendor/pdf-lib.esm.min.js and vendor/pdf-lib-LICENSE. https://github.com/Hopding/pdf-lib
- ONNX Runtime Web 1.17.3, MIT. See vendor/speech/ORT-LICENSE and ORT-NOTICES. https://github.com/microsoft/onnxruntime/tree/v1.17.3
- @diffusionstudio/piper-wasm 1.0.0 by Konstantin Paulus, npm wrapper marked MIT. The phonemizer includes GPL-licensed eSpeak NG and its data. See credits/GPL.txt, https://github.com/diffusionstudio/piper-wasm, https://github.com/rhasspy/piper-phonemize and https://github.com/espeak-ng/espeak-ng. Retain the GPL terms for the combined distribution.
- On-demand, unmodified Piper models from https://huggingface.co/rhasspy/piper-voices (repository marked MIT, see credits/upstream-README.md and MIT.txt). The model cards identify training history and dataset licenses separately. Voice names in Lilt are aliases.
- US English uses en/en_US/libritts_r/medium, trained on LibriTTS-R by Koizumi et al. https://www.openslr.org/141/ (CC BY 4.0, credits/MODEL_CARD).
- UK English uses en/en_GB/vctk/medium, trained on CSTR VCTK Corpus 0.92 by Yamagishi, Veaux and MacDonald. https://datashare.ed.ac.uk/handle/10283/3443 (CC BY 4.0, credits/VCTK_CARD). See credits/CC-BY-4.0.txt.

Paths above are relative to the extension root. No speech models are included in the ZIP.
