# Lilt Reader

Read English articles and text PDFs aloud in Firefox or Zen on Arch Linux x86_64. Piper runs locally with the included LibriTTS-R medium model. No speech service, account, token, usage quota, speech-dispatcher or system eSpeak installation is needed.

## Start listening

1. Extract the full Lilt-Reader-Arch-x86_64.zip into its own folder. Open a terminal there. With **uv** (Arch package `uv`) and Python available, run **`bash install.sh`**. First setup uses the internet for Python 3.12 if missing and the pinned speech packages. It verifies the model, tests loading it, then registers the helper for your user. No sudo.
2. In Firefox or Zen (Firefox engine 140+), open `about:debugging#/runtime/this-firefox`. Choose **Load Temporary Add-on** and select **extension/manifest.json**. The separate lilt-reader.zip also works as the temporary add-on. It contains only the browser files.
3. On an article, click **Listen with Lilt** in Extensions or press **Alt+Shift+L**. Pin the button for easy access. Select text first to start there. If the passage isn't in the extracted article, Lilt reads just the selection. Press Play if autoplay is blocked.

**Temporary installation ends when the browser exits.** Repeat step 2 after restarting. The speech installation persists. This build is unsigned and unpublished. Permanent installation in standard Firefox requires Mozilla signing.

## Reading controls

The article opens in a dedicated tab. Click a sentence to jump there or select text and choose **Read from selection**. Space toggles playback and the arrow keys skip when focus is outside the controls. Change speed from 0.5× to 2.5× or pick one of 904 speaker profiles. Quality and accents vary. Changing voice restarts the passage. Speed and voice are remembered locally. Close the reader tab to stop and release the speech process.

Open the voice button in the dock to search by alias or original voice number (1–904). The nature-inspired aliases are labels only. They convey no information about the speaker’s identity, gender or accent. The star saves favorites on this device. Preview plays a short local sample while reading is paused. Close the chooser to return to the same position. Choosing a different voice starts the current passage over.

The sentence follows the playing clip. The word marker estimates timing from word length, punctuation and the current playback clock. It can drift within a sentence. Long sentences are split into shorter clips. Complex websites, embedded frames and browser-protected pages may not extract correctly.

## PDFs

Firefox protects its built-in PDF viewer. Lilt opens a separate text view. You can invoke Lilt on a PDF tab, or use **Open PDF** in any Lilt reader.

- For local files, choose the PDF yourself. Lilt has no general filesystem access.
- For online documents, check or paste the direct HTTP(S) link and choose **Load PDF**. Approve the host access prompt. Lilt requests removal of the grant when the download finishes or fails. It omits credentials and refuses redirects. For login-required, redirected or restricted links, download the file and choose **Open PDF**.
- Scans need OCR elsewhere. Unlock protected documents first. Empty pages are skipped. Tables, multiple columns, headers, ligatures and unusual font mappings can affect reading order. Large PDFs may take time and memory because the text is extracted before playback.

## Privacy and removal

The toolbar action reads only the invoked page using activeTab. Article text passes through extension memory to the reader and then to the local native host. The helper uses standard input/output and opens no listening port. There is no analytics or document history. Reopening or refreshing the reader requires loading the source again. The PDF link workflow contacts the chosen server. No page or PDF text is sent to a speech service.

Remove Lilt in `about:addons` and run **`bash uninstall.sh`**. This deletes the dedicated directory `~/.local/share/lilt-reader` and registration `~/.mozilla/native-messaging-hosts/lilt.reader.json`. Shared uv downloads remain. Sandboxed browsers may need native messaging integration outside this setup.

## Rebuild and test

Run `bash build.sh` with zip and unzip to package the checked-in browser sources, vendored libraries and model. See THIRD_PARTY.md and LICENSE. The smoke tests use Node, npm, Ghostscript, geckodriver 0.37.1 and Firefox. Use an isolated home for setup and testing.

```sh
npm ci --ignore-scripts
mkdir -p .test/home
HOME="$PWD/.test/home" bash install.sh
HOME="$PWD/.test/home" python tests/native.py
GECKODRIVER=/absolute/path/to/geckodriver bash tests/run.sh
```

Set BROWSER_BIN to a Zen executable to target Zen. The driver uses an ephemeral profile and privileged browser automation to activate the extension and approve only the test server on loopback. The tests check audio, selection, article cleanup, navigation, word timing, speed, pause/resume, voice aliases, favorites, previews, local and HTTP two-page PDFs, automatic page transitions, skipping between pages, and handling of blank and image-only files. Screenshots go to the `review/` directory.
