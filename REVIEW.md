# Lilt Reader 2.0 reviewer instructions

From this source archive on Linux with Node.js 22 or later, npm, Bash, cmp, sha256sum, zip and unzip, run `bash scripts/review-build.sh`. Internet access to npm is needed. The result is dist/lilt-reader.zip. Compare extracted file contents, as ZIP timestamps may differ. No API keys, native host or Python runtime are required.

The extension sources are in extension/. The script compares bundled Readability, PDF.js, pdf-lib and ONNX Runtime JS/WASM against pinned npm files. build.sh verifies the three phonemizer files by SHA-256 before copying them from npm. See THIRD_PARTY.md. No runtime script or WASM is fetched remotely. The two optional downloads are SHA-256 checked model weights, loaded by the local speech worker. The WASM CSP allowance enables the bundled phonemizer and ONNX runtime. PDF.js is configured with isEvalSupported false. The first-party HTML templates use static SVG paths, fixed UI labels, allowlisted voice aliases and numeric layout values. Document text and PDF titles are handled as text.

Use regular desktop Firefox 140+ and a readable article. Invoke Alt+Shift+L, choose the US pack on first use and allow time for synthesis. Pause, change rate, then close the dock. Alt+Shift+R opens focused mode. Use Open PDF to select a text PDF. Add a sticky note and save a copy. For an online PDF, invoke Lilt on its tab and approve host access. No login is required. For offline testing, download a voice first and reopen a local PDF while offline. See PRIVACY.md for request and storage details.

## Lint triage

The desktop release produced 22 web-ext warnings. One concerns Android manifest support, eleven refer to first-party markup templates in reader.js and pdf-view.js, and ten refer to bundled upstream Readability, ONNX and PDF.js files. The templates use internal strings, inline SVG path definitions and numeric dimensions. PDF loading explicitly disables PDF.js eval support. The files from upstream npm distributions are preserved byte-for-byte for review.
