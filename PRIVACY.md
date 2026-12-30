# Lilt Reader privacy notice

Lilt Reader generates speech on your device. It does not send article text, selections, local PDF files, annotations or generated audio to a speech service. There is no account, advertising or analytics.

## Network requests you initiate

- Downloading a voice pack sends a request for a fixed model file to Hugging Face and its delivery network. They receive ordinary connection details such as your IP address and the requested model. The download does not contain your reading text. Lilt verifies the model’s SHA-256 digest before caching it.
- Opening a PDF by link requests the document from the supplied URL. The server and any redirect destinations receive network details and the URL requested from them, including query parameters. Avoid sharing sensitive links. Use the local file picker to avoid this request. Lilt requests optional site access for the download and attempts to remove it afterward. Requests omit credentials and referrers.

## Browser access and storage

The toolbar, shortcuts and context menus allow Lilt to read the active page when invoked. The page’s own scripts may observe changes to selections and highlights. The focused reader and PDF viewer use local extension pages. Firefox may retain titles, history and download records. The PDF viewer keeps navigation information, including the original address, in tab session storage.

Voice models are stored in Cache Storage. Preferences, including voice choice, favorites, speed and theme, are stored locally. Clearing extension data or removing the extension may delete these settings and cached packs. Unsaved edits and generated audio are held in memory. Saved PDF files remain wherever you download them.
