# Lilt Reader

Listen to articles and text PDFs in Firefox with 16 English voices. Speech is generated locally, even offline after a voice download.

## Description

Press Alt+Shift+L to listen on the current web page. Select a passage to start there, or use Alt+Shift+R for a focused reading view. Follow the highlighted sentence and approximate word position as you listen. Click to jump, pause when you need to, or adjust the pace from 0.5× to 2.5×.

Preview voices and save favorites. Download the US or UK voice pack on demand, about 78 MB each. No account or desktop companion is required.

Follow the original page layout in Lilt’s PDF.js viewer, or switch to Focused text with reading backgrounds. Annotate PDFs offline with Highlight, Draw, Add Text, Sticky Notes, Erase, Undo/Redo, Thumbnails & Table of Contents, Zoom, Rotate, Two-page spread, Print, and Save (embedding edits locally in the exported PDF). Open local text PDFs or grant access for a direct PDF link. Scanned documents need OCR first. Offline reading requires cached voices and locally available content.

## Privacy and permissions

Lilt uses menus for reading commands and temporary active-tab access when you invoke it. Direct PDF links require optional access to the document host, requested for removal after the request. Redirects may contact additional hosts. Pack downloads contact Hugging Face and its delivery network. Those services and requested PDF hosts see normal network details including your IP address. Reading text, local files and generated speech stay on your device. Lilt stores voice packs, favorites, voice choice, speed and reading background locally, and keeps PDF return-navigation state in tab session storage. No analytics. See the accompanying privacy notice for storage and deletion details.

## Reviewer notes

Desktop Firefox 140+. Use a regular window. The extension bundles its JS and WebAssembly. The only voice downloads are fixed SHA-256-checked ONNX models. The add-on contains no native messaging host. See README.md for temporary installation and test steps. Confirm source submission, licenses and Mozilla review requirements before publication.

Supply the separate phonemizer-sources.zip, docs/PHONEMIZER.md, docs/REBUILD-RESULT.md, and scripts/verify-phonemizer.sh alongside the extension review sources (bit-for-bit Emscripten 3.1.47 rebuild verified in disposable debian:11.3 Docker).
