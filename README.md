# Lilt Reader 2.0

Listen to English articles and text PDFs in desktop Firefox 140 or later. Choose from 16 voices and follow the highlighted words as you listen. Once you download a voice pack, speech runs offline in Firefox.

## Watch Lilt in Firefox

[![Silent preview of Lilt reading an article, switching voices and continuing through a two-page PDF](docs/lilt-firefox.gif)](https://github.com/atharvsshete/lilt-reader/raw/refs/heads/main/docs/lilt-firefox.mp4)

**[Watch or download the 40-second demo with sound](https://github.com/atharvsshete/lilt-reader/raw/refs/heads/main/docs/lilt-firefox.mp4)** · MP4, 720p, 911 KB

The demo shows the initial 2.0 preview. It combines two Firefox recordings and skips loading time.

## Choose a reading background

Open **Aa** in the reader to choose White, Paper, Sepia, Sage, Dusk or Midnight. Choose **System** to follow your device’s light or dark setting. Lilt remembers your choice locally and applies it to both articles and PDFs.

![Lilt Reader with the Sage background, highlighted text and reading background menu](review/themes.png)

## Try the unsigned preview

If you cloned this repository, follow the [build instructions](#development-and-review) first. In Firefox, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select `dist/lilt-reader.zip`. Temporary installations end when Firefox restarts. A signed release is required for normal persistent installation.

1. Open an article and click Lilt or press Alt+Shift+L. Select text first to start at that passage. On protected pages, open a text PDF from the reader instead.
2. Approve **Download US** for the default voice, or open the voice menu to preview another. Eight aliases share each pack. US LibriTTS-R is 78.6 MB and UK VCTK is 77.0 MB. Star voices for quick access. Names are display aliases.
3. Click a sentence, select a passage and choose **Read from selection**, or use previous and next. Space toggles playback and arrow keys navigate when focus is outside controls. Speed ranges from 0.5× to 2.5×. Sentence highlighting follows playback. Word timing is estimated from text and elapsed audio.
4. Use **Open PDF** for a local file. To load a direct HTTP(S) PDF, grant access to its host when prompted. Redirects and authenticated documents may require a local copy. Image-only pages need OCR. Multi-column documents may read out of order.

## Privacy and offline use

The toolbar action uses activeTab on demand. Lilt extracts readable text locally and passes it to a reader tab. Unclaimed documents expire from background memory after one minute. Lilt does not upload text, selections, audio or local PDFs. No telemetry or remote scripts. Firefox may retain reader titles in history.

Choosing a pack contacts Hugging Face and its delivery network. A direct PDF request contacts the specified host and includes its URL. These requests omit credentials and referrers. Servers receive standard network information including the IP address. HTTP(S) permissions are optional and used for direct PDF links. Lilt requests one host and removes that grant after fetching.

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
