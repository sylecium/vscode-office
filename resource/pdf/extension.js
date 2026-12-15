// Glue between the official pdf.js viewer (web/viewer.html) and the extension host: opening, saving,
// VS Code theme, sidebar state. Runs before viewer.mjs and never edits the pdf.js files.
(function () {
  'use strict';

  const KEYS = {
    sidebarWidth: 'vscode-office.pdf.sidebarWidth',
    sidebarOpen: 'vscode-office.pdf.sidebarOpen',
    adaptive: 'office-pdf-adaptive-theme',
    dark: 'office-pdf-dark-mode',
  };
  const store = {
    get(key) { try { return localStorage.getItem(key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch { /* storage unavailable */ } },
  };

  // The viewer is configured here instead of through pdf.js preferences, which live in localStorage.
  function configure(options) {
    const open = store.get(KEYS.sidebarOpen);
    const values = {
      defaultUrl: '',
      disablePreferences: true,
      // Annotation tools stay; signatures, comments and alt text stay off, scripting is never needed.
      enableScripting: false,
      disableAutoFetch: true,
      enableHighlightFloatingButton: true,
      supportsPrinting: false,
      cursorToolOnLoad: 0,
      scrollModeOnLoad: 0,
      spreadModeOnLoad: 0,
      sidebarViewOnLoad: (open === null ? window.innerWidth > 900 : open === '1') ? 1 : 0,
    };
    Object.assign(values, {});
    for (const [name, value] of Object.entries(values)) options.set(name, value);
  }

  // pdf.js dispatches this on parent.document when it can reach it, on document otherwise.
  let configured = false;
  const onViewerLoaded = () => {
    if (configured) return;
    configured = true;
    configure(window.PDFViewerApplicationOptions);
  };
  document.addEventListener('webviewerloaded', onViewerLoaded);
  try { parent.document.addEventListener('webviewerloaded', onViewerLoaded); } catch { /* cross-origin parent */ }

  // ---- theme: adaptive colors follow VS Code, dark mode inverts the rendered pages

  const svg = (path) => `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
  const ICONS = {
    adaptive: svg('<path d="M13.2 6.8a5 5 0 1 0-8.5 4.2c.3.7 1.2 1.3 2.5 1.3.5 0 1-.1 1.5-.25"/><circle cx="5.75" cy="7" r=".65" fill="currentColor" stroke="none"/><circle cx="8" cy="5.5" r=".65" fill="currentColor" stroke="none"/><circle cx="10.25" cy="7.25" r=".65" fill="currentColor" stroke="none"/>'),
    dark: svg('<path d="M14 8.53A6 6 0 1 1 7.48 2 4.67 4.67 0 0 0 14 8.53z"/>'),
  };
  const body = () => document.body;
  const isVscodeDark = () => /vscode-(dark|high-contrast)(?!-light)/.test(body().className);
  const syncColorScheme = () => {
    const adaptive = body().classList.contains('office-adaptive');
    document.documentElement.style.colorScheme = adaptive && isVscodeDark() ? 'dark' : 'light';
  };

  function setupTheme() {
    const toggles = {
      adaptive: { id: 'officeAdaptiveToggle', cls: 'office-adaptive', key: KEYS.adaptive, label: 'Follow VS Code colors (Ctrl/Cmd+Shift+L)' },
      dark: { id: 'officeDarkToggle', cls: 'office-dark', key: KEYS.dark, label: 'Dark PDF pages' },
    };
    const apply = (toggle, on) => {
      body().classList.toggle(toggle.cls, on);
      document.getElementById(toggle.id)?.classList.toggle('toggled', on);
      document.getElementById(toggle.id)?.setAttribute('aria-pressed', String(on));
    };
    const set = (name, on) => {
      const toggle = toggles[name];
      store.set(toggle.key, on ? '1' : '0');
      apply(toggle, on);
      // Dark pages only make sense next to adapted colors.
      if (name === 'dark' && on) set('adaptive', true);
      syncColorScheme();
    };
    const group = document.createElement('div');
    group.className = 'toolbarHorizontalGroup';
    for (const [name, toggle] of Object.entries(toggles)) {
      const button = document.createElement('button');
      button.id = toggle.id;
      button.type = 'button';
      button.className = 'toolbarButton officeToggle';
      button.innerHTML = ICONS[name];
      button.title = toggle.label;
      button.setAttribute('aria-label', toggle.label);
      button.addEventListener('click', () => set(name, !body().classList.contains(toggle.cls)));
      group.append(button);
      apply(toggle, store.get(toggle.key) === '1');
    }
    const right = document.getElementById('toolbarViewerRight');
    right.insertBefore(group, document.getElementById('editorModeButtons'));
    syncColorScheme();
    // Ctrl+L belongs to Cursor, so only the shifted shortcut is bound.
    window.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey && event.key.toLowerCase() === 'l') {
        event.preventDefault();
        set('adaptive', !body().classList.contains('office-adaptive'));
      }
    });
    // VS Code switches the body class when the color theme changes.
    new MutationObserver(syncColorScheme).observe(body(), { attributes: true, attributeFilter: ['class'] });
  }

  // ---- sidebar: width and open state are remembered, the outline opens when the document has one

  function setupSidebar(app) {
    const views = app.viewsManager;
    const width = parseInt(store.get(KEYS.sidebarWidth), 10);
    if (width > 0) views.width = width;
    const stopResizing = views.onStopResizing.bind(views);
    views.onStopResizing = () => {
      stopResizing();
      store.set(KEYS.sidebarWidth, String(Math.round(views.width)));
    };
    let ready = false;
    app.eventBus.on('pagesinit', () => { ready = true; });
    app.eventBus.on('sidebarviewchanged', ({ view }) => {
      if (ready) store.set(KEYS.sidebarOpen, view === 0 ? '0' : '1');
    });
    app.eventBus.on('outlineloaded', ({ outlineCount }) => {
      if (outlineCount > 1) views.switchView(2, true);
    });
  }

  // ---- document: opened by URL when the file is local, from bytes otherwise; saved as an appended delta

  let currentUrl = '';
  // Size of the file as pdf.js read it, the base of the delta; 0 when unknown.
  let loadedLength = 0;
  let notifiedChange = false;

  const modifiedMessage = () => {
    if (notifiedChange) return;
    notifiedChange = true;
    vscodeEvent.emit('change');
  };

  async function sha256Hex(bytes) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  // pdf.js saves by appending to the original bytes, so only the appended part needs to reach the host,
  // together with a digest of the part it extends for the host to compare with the file on disk.
  // The host does not send a virtual file again after saving it, so what was saved is shown again from here.
  let savedBytes;
  let currentScheme = '';

  async function savePayload(saved) {
    if (!currentUrl) savedBytes = saved;
    if (loadedLength && saved.length >= loadedLength && crypto.subtle) {
      return {
        pdfDelta: {
          baseLength: loadedLength,
          baseDigest: await sha256Hex(saved.subarray(0, loadedLength)),
          bytes: saved.slice(loadedLength),
        },
      };
    }
    return saved;
  }

  function setupDocumentEvents(app) {
    app.eventBus.on('documentloaded', () => {
      notifiedChange = false;
      const storage = app.pdfDocument.annotationStorage;
      const previous = storage.onSetModified;
      storage.onSetModified = () => {
        previous?.();
        modifiedMessage();
      };
      loadedLength ||= app._contentLength || 0;
    });
    // The viewer's own save button: the host then asks VS Code to save, which comes back as requestSave or reuses this content.
    // Ctrl/Cmd+S also reaches VS Code, whose save command comes back as requestSave: a second save from here would race it.
    let keyboardSaveAt = 0;
    window.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.code === 'KeyS') keyboardSaveAt = performance.now();
    }, true);
    app.downloadManager.download = async (data, _url, _name, isSaved) => {
      if (isSaved && performance.now() - keyboardSaveAt > 5000) vscodeEvent.emit('save', await savePayload(data));
    };
    vscodeEvent.on('requestSave', async () => {
      try {
        if (!app.pdfDocument || app.pdfDocument.annotationStorage.size === 0) {
          vscodeEvent.emit('saveSkipped');
          return;
        }
        app.pdfViewer._layerProperties.annotationEditorUIManager?.endCurrentEditing();
        const saved = await app.pdfDocument.saveDocument();
        // Edits that cancel out leave the bytes untouched: nothing to write.
        if (loadedLength && saved.length === loadedLength) vscodeEvent.emit('saveSkipped');
        else vscodeEvent.emit('save', await savePayload(saved));
      } catch (error) {
        vscodeEvent.emit('saveSkipped', error instanceof Error ? error.message : 'The file was not saved.');
      }
    });
    // The file now holds the annotations: reload it so the next save extends it.
    vscodeEvent.on('saveDone', () => (currentUrl ? openPath(currentUrl) : savedBytes && openBytes(savedBytes, currentScheme)));
    // Read-only files go through the Save As dialog of the host.
    vscodeEvent.on('saveAs', ({ content }) => vscodeEvent.emit('saveAs', { content, ext: 'pdf' }));
  }

  // pdf.js resolves these against window.location, which ignores <base>, so they must be absolute.
  const resourceOptions = ['cMapUrl', 'iccUrl', 'standardFontDataUrl', 'wasmUrl'];

  // new Worker() on a vscode-resource URL is refused (another origin), so the worker script is fetched and run from a blob.
  // The worker's own requests would not reach the resource server either: the main thread fetches the fonts, cmaps and wasm.
  let workerSrc;

  async function openPdf(source) {
    const options = window.PDFViewerApplicationOptions;
    for (const name of resourceOptions) {
      options.set(name, new URL(options.get(name), document.baseURI).href);
    }
    if (!workerSrc) {
      const code = await (await fetch(new URL(options.get('workerSrc'), document.baseURI))).text();
      workerSrc = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    }
    options.set('workerSrc', workerSrc);
    return PDFViewerApplication.open({ useWorkerFetch: false, ...source });
  }

  // The webview resource server answers range requests but does not announce them (no Accept-Ranges), so pdf.js
  // would stream the whole file. Big files are read by range here instead, which keeps only the pages in use in memory.
  const RANGE_MIN_BYTES = 8 * 1024 * 1024;
  const FIRST_CHUNK = 64 * 1024;

  async function openPath(path) {
    // The same URL could be served from the browser cache after the file changed on disk.
    const url = new URL(path);
    url.searchParams.set('t', String(Date.now()));
    currentUrl = path;
    loadedLength = 0;
    const fetchRange = (begin, end) => fetch(url, { headers: { Range: `bytes=${begin}-${end - 1}` } });
    const first = await fetchRange(0, FIRST_CHUNK);
    const total = Number(/\/(\d+)$/.exec(first.headers.get('content-range') ?? '')?.[1]);
    if (first.status !== 206 || total < RANGE_MIN_BYTES) {
      first.body?.cancel();
      return openPdf({ url: url.href });
    }
    const transport = new pdfjsLib.PDFDataRangeTransport(total, new Uint8Array(await first.arrayBuffer()));
    transport.requestDataRange = (begin, end) => fetchRange(begin, end)
      .then((response) => response.arrayBuffer())
      .then((chunk) => transport.onDataRange(begin, new Uint8Array(chunk)));
    loadedLength = total;
    return openPdf({ range: transport, length: total });
  }

  function openBytes(buffer, scheme) {
    currentUrl = '';
    currentScheme = scheme;
    // A typed array or an ArrayBuffer, or a plain array from a host that does not know it can send bytes.
    const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    // The host reads the git scheme with another reader than the one it saves with, so its bytes cannot be compared.
    loadedLength = scheme === 'git' ? 0 : data.length;
    return openPdf({ data });
  }

  window.addEventListener('load', () => {
    const app = PDFViewerApplication;
    setupTheme();
    app.initializedPromise.then(() => {
      setupSidebar(app);
      setupDocumentEvents(app);
      vscodeEvent.on('open', ({ buffer, path, scheme, error }) => {
        if (error) return console.error(error);
        return buffer?.length ? openBytes(buffer, scheme) : openPath(path);
      });
      vscodeEvent.emit('init');
    });
  }, { once: true });
}());
