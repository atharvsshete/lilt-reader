# Lilt Reader 2.0

Listen to English articles and text PDFs in desktop Firefox 140 or later. Choose from 16 voices and follow the highlighted words as you listen. Once you download a voice pack, speech runs offline in Firefox.

## Watch Lilt in Firefox

[![Silent preview of Lilt reading an article, switching voices and continuing through a two-page PDF](docs/lilt-firefox.gif)](https://github.com/atharvsshete/lilt-reader/raw/refs/heads/main/docs/lilt-firefox.mp4)

**[Watch or download the 40-second demo with sound](https://github.com/atharvsshete/lilt-reader/raw/refs/heads/main/docs/lilt-firefox.mp4)** · MP4, 720p, 911 KB

The demo shows the earlier 2.0 preview, before in-page playback and the original-layout PDF viewer. It combines two Firefox recordings and skips loading time.

## Choose a reading background

Open **Aa** in the focused reader to choose White, Paper, Sepia, Sage, Dusk or Midnight. Choose **System** to follow your device’s light or dark setting. Lilt remembers your choice locally and applies it to the reading surface. Website styling and original PDF page colors stay intact.

![Lilt Reader with the Sage background, highlighted text and reading background menu](review/themes.png)

## Try the unsigned preview

If you cloned this repository, follow the [build instructions](#development-and-review) first. In Firefox, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select `dist/lilt-reader.zip`. Temporary installations end when Firefox restarts. A signed release is required for normal persistent installation.

1. Open an article and click Lilt or press Alt+Shift+L. The bottom dock reads directly on the page. Select text first to start at that passage, or right-click and choose **Listen from here with Lilt**. Use **Alt+Shift+R** or **Open focused reader** for a separate reading view. On protected pages, open a text PDF from the reader instead.
2. Approve **Download US** for the default voice, or open the voice menu to preview another. Eight aliases share each pack. US LibriTTS-R is 78.6 MB and UK VCTK is 77.0 MB. Star voices for quick access. Names are display aliases.
3. Inside the focused reader, click a sentence, select a passage and choose **Read from selection**, or use previous and next. Space toggles playback and arrow keys navigate when focus is outside controls. Speed ranges from 0.5× to 2.5×. Sentence highlighting follows playback. Word timing is estimated from text and elapsed audio.
4. On a PDF tab, invoke Lilt to open its original-layout PDF.js viewer in the same tab (Firefox protects its built-in viewer from extension scripts). You can read aloud directly over original pages with in-place highlights, or switch to **Focused text** with themes. The PDF toolbar also includes **Thumbnails & Table of Contents**, **Zoom** (`-`/`+`/Fit Width/Fit Page/`Ctrl+Wheel`), **Rotate 90°**, **Two-page spread**, **Page jump**, **Highlight**, **Draw** (ink colors & thickness), **Add Text**, **Comments / Sticky Notes**, **Erase**, **Undo / Redo**, **Print**, and offline **Save** (embedding annotations and rotations locally via `pdf-lib`). Use **Open PDF** for a local file, or grant one-time host access for a direct HTTP(S) PDF. Redirects and authenticated documents may require a local copy. Image-only pages need OCR. Multi-column documents may read out of order.

## Privacy and offline use

The toolbar action uses activeTab on demand. The menus permission provides reading commands. Lilt reads the current page locally. Only focused mode extracts an article into a separate reader tab. Unclaimed documents expire from background memory after one minute. Lilt does not upload text, selections, audio or local PDFs. No telemetry or remote scripts. Firefox may retain reader titles in history.

Choosing a pack contacts Hugging Face and its delivery network. A direct PDF request contacts the specified host and includes its URL. These requests omit credentials and referrers. Servers receive standard network information including the IP address. HTTP(S) permissions are optional and used for direct PDF links. Lilt requests one host and attempts to remove that grant after fetching. Redirects may contact additional hosts.

Lilt validates SHA-256 before caching model bytes and again when loading a cached pack. An invalid pack is discarded. Retry with Play and download again. Cache Storage holds models, local storage holds preferences, and generated audio remains in memory. Clearing extension data, eviction or removing Lilt may require another download. Once cached, local PDFs and available article text work offline. First synthesis can take several seconds. CPU, available storage and memory affect playback. Use a regular Firefox window with WebAssembly SIMD and persistent storage available.

## Development and review

With Node.js, npm, Bash, zip, unzip and sha256sum installed, run these commands from the repository root.

```sh
npm ci --ignore-scripts
bash build.sh
```

The build verifies and copies the phonemizer files from the pinned `@diffusionstudio/piper-wasm` dependency and packages the extension in `dist/lilt-reader.zip`. These three files are excluded from Git. See [third-party credits](THIRD_PARTY.md) for licenses. Before distributing a built ZIP, assemble and verify matching GPL corresponding source and build instructions for the phonemizer and its dependencies.

The Linux integration harness uses Node, Ghostscript, Firefox at /usr/bin/firefox and geckodriver. Set GECKODRIVER to its executable path and run `bash tests/run.sh`. The test uses disposable profiles, downloads both real models, writes screenshots in review/ and tests offline synthesis and integrity rejection. The extension itself has no OS-specific executable paths. Other platforms require validation.

The static site is in site/. Before deployment verify the production origin and add absolute canonical, og:url and sitemap URLs plus a Sitemap directive in robots.txt. The preview assumes no production domain. STORE.md is an unpublished listing draft.

## Saving and printing

Save downloads a separate annotated PDF. Check the file in Downloads before closing the tab, especially if you cancelled the download. Lilt warns about edits before replacing a document and requests the browser’s standard warning before leaving a changed document. Browser policy controls whether that warning appears. There is no automatic backup.

Sticky notes use Unicode PDF strings. Text lines outside the built-in font’s character set are drawn as images using available system fonts. These lines are not searchable. Check complex scripts, rotations and wrapping in the saved copy. To print long documents, save a copy and use your system PDF viewer if the browser runs short of memory.

## Release checks

Read [the privacy notice](PRIVACY.md) and [reviewer instructions](REVIEW.md). Run `bash scripts/review-archive.sh` to prepare the extension review sources. Extract that ZIP to a clean directory before running the reviewer build, which reinstalls dependencies there. The review archive does not replace the GPL source distribution.

The main harness includes a print check. To repeat it separately use `HOME="$PWD/.test/home" GECKODRIVER=/tmp/geckodriver-0.37.1 node tests/print-large.cjs` to check 120-page navigation and Firefox print-to-PDF. Both tests use disposable Firefox profiles.

For an optional live-network check, run `HOME="$PWD/.test/home" GECKODRIVER=/tmp/geckodriver-0.37.1 node tests/public.cjs` after building. It visits public NASA, Wikipedia, arXiv and IRS pages, grants access to the two PDF hosts in an isolated browser, downloads one speech pack and saves local screenshots under .test. Those sites and their content may change independently of Lilt.

### Speech source archive

Run `bash scripts/phonemizer-sources.sh` to assemble `dist/phonemizer-sources.zip` separately, and `./scripts/verify-phonemizer.sh` (requires Docker) to verify the bit-for-bit Emscripten `3.1.47` rebuild from source. See [source provenance](docs/PHONEMIZER.md) and [rebuild verification](docs/REBUILD-RESULT.md) for hashes, container toolchain details, and remaining limitations. This archive is for review and source distribution. It is not an installable extension. Run `bash scripts/release.sh` to build all three archives and check their hashes.
