# Credits and licenses

Lilt's own code is distributed under GPL-3.0-only. See LICENSE.

- Mozilla Readability 0.6.0, Apache-2.0. The original script and license are in extension/vendor/Readability.js and LICENSE.md. Source https://github.com/mozilla/readability
- Mozilla PDF.js 4.10.38, Apache-2.0. The two packaged distribution modules and pdf-LICENSE are in extension/vendor. Source https://github.com/mozilla/pdf.js/tree/v4.10.38
- Piper en_US-libritts_r-medium model and configuration from https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/libritts_r/medium are unmodified. See native/voices/MODEL_CARD. LibriTTS-R by Koizumi et al., https://www.openslr.org/141/ (CC BY 4.0, included in native/voices). The upstream repository declares MIT in its README metadata. The model card separately identifies the dataset license and training history.
- The installer obtains Piper TTS 1.4.2 (GPL-3.0, https://github.com/OHF-Voice/piper1-gpl), including its eSpeak NG phonemizer, ONNX Runtime and Python dependencies from PyPI. The Python packages are not redistributed in the archives. Installed license files are under the virtual environment's site-packages directories. Python 3.12 is managed by uv.
- Test-only Node dependencies are identified in package-lock.json. No Node runtime is needed for playback.
