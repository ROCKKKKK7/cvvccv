(() => {
  const HOST_ID = 'page-lens-host';
  const WORDS_PER_MINUTE = 200;

  const HIGHLIGHTS = {
    headings: {
      attribute: 'data-page-lens-heading',
      find: () => [...document.querySelectorAll('h1, h2, h3')]
    },
    images: {
      attribute: 'data-page-lens-no-alt',
      find: () => findImagesWithoutAlt()
    }
  };

  const STAT_LABELS = {
    wordCount: 'Слов',
    readingTimeMin: 'Время чтения, мин',
    headingsCount: 'Заголовки H1–H3',
    linksCount: 'Ссылки',
    externalLinksCount: 'Внешние ссылки',
    imagesWithoutAlt: 'Картинки без alt'
  };

  const state = {
    widgetVisible: true,
    collapsed: false,
    highlight: { headings: false, images: false }
  };

  const ui = {};

  function findImagesWithoutAlt() {
    return [...document.images].filter((image) => !image.getAttribute('alt')?.trim());
  }

  function isExternalLink(link) {
    try {
      const url = new URL(link.getAttribute('href'), document.baseURI);
      return ['http:', 'https:'].includes(url.protocol) && url.hostname !== location.hostname;
    } catch {
      return false;
    }
  }

  function collectPageStats() {
    const words = document.body.innerText.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word));
    const links = [...document.querySelectorAll('a[href]')];

    return {
      title: document.title,
      hostname: location.hostname,
      wordCount: words.length,
      readingTimeMin: Math.max(1, Math.ceil(words.length / WORDS_PER_MINUTE)),
      headingsCount: HIGHLIGHTS.headings.find().length,
      linksCount: links.length,
      externalLinksCount: links.filter(isExternalLink).length,
      imagesWithoutAlt: findImagesWithoutAlt().length
    };
  }

  function mountHighlightStyles() {
    const style = document.createElement('style');
    style.textContent = `
      [${HIGHLIGHTS.headings.attribute}] { outline: 2px solid #2563eb !important; }
      [${HIGHLIGHTS.images.attribute}] { outline: 3px solid #dc2626 !important; }
    `;
    document.documentElement.append(style);
  }

  function setHighlight(target, enabled) {
    const { attribute, find } = HIGHLIGHTS[target];

    state.highlight[target] = enabled;
    document.querySelectorAll(`[${attribute}]`).forEach((element) => element.removeAttribute(attribute));

    if (enabled) {
      find().forEach((element) => element.setAttribute(attribute, ''));
    }

    ui[target].checked = enabled;
  }

  function setWidgetVisible(visible) {
    state.widgetVisible = visible;
    ui.host.toggleAttribute('hidden', !visible);
  }

  function setCollapsed(collapsed) {
    state.collapsed = collapsed;
    ui.body.hidden = collapsed;
    ui.panel.classList.toggle('collapsed', collapsed);
    ui.collapse.textContent = collapsed ? 'Развернуть' : 'Свернуть';
  }

  function renderStats() {
    const stats = collectPageStats();

    ui.stats.replaceChildren(
      ...Object.entries(STAT_LABELS).flatMap(([key, label]) => [
        createElement('dt', { textContent: label }),
        createElement('dd', { textContent: stats[key] })
      ])
    );
  }

  function refresh() {
    renderStats();
    Object.entries(state.highlight).forEach(([target, enabled]) => setHighlight(target, enabled));
  }

  function showStatus(text) {
    ui.status.textContent = text;
    clearTimeout(ui.statusTimer);
    ui.statusTimer = setTimeout(() => {
      ui.status.textContent = '';
    }, 3000);
  }

  async function sendToBackground(type, payload) {
    const response = await chrome.runtime.sendMessage({ type, payload });

    if (!response?.ok) {
      throw new Error(response?.error);
    }

    return response;
  }

  async function loadNote() {
    try {
      const { note } = await sendToBackground('GET_DOMAIN_NOTE', { hostname: location.hostname });

      if (!ui.note.value) {
        ui.note.value = note;
      }
    } catch {
      showStatus('Не удалось загрузить заметку');
    }
  }

  async function saveNote() {
    try {
      await sendToBackground('SAVE_DOMAIN_NOTE', { hostname: location.hostname, text: ui.note.value });
      showStatus('Сохранено');
    } catch {
      showStatus('Ошибка. Обновите страницу (F5)');
    }
  }

  function createElement(tag, props = {}, children = []) {
    const element = Object.assign(document.createElement(tag), props);
    element.append(...children);
    return element;
  }

  function createToggle(target, label) {
    ui[target] = createElement('input', { type: 'checkbox' });
    ui[target].addEventListener('change', () => setHighlight(target, ui[target].checked));

    return createElement('label', {}, [ui[target], label]);
  }

  function mountWidget() {
    if (document.getElementById(HOST_ID)) {
      return false;
    }

    ui.host = createElement('div', { id: HOST_ID });
    const shadow = ui.host.attachShadow({ mode: 'open' });

    const style = createElement('style', {
      textContent: `
        :host {
          all: initial !important;
          position: fixed !important;
          right: 16px !important;
          bottom: 16px !important;
          z-index: 2147483647 !important;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
          font-size: 13px !important;
          line-height: 1.4 !important;
          color: #1f1f1f !important;
        }
        :host([hidden]) { display: none !important; }
        * { box-sizing: border-box; }
        [hidden] { display: none !important; }
        .panel {
          width: 280px;
          max-height: calc(100vh - 32px);
          overflow-y: auto;
          padding: 12px;
          background: #ffffff;
          border: 1px solid #1f1f1f;
          border-radius: 8px;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
        }
        .panel.collapsed { width: auto; padding: 8px 10px; }
        header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
        .body { display: grid; gap: 8px; margin-top: 10px; }
        dl { display: grid; grid-template-columns: 1fr auto; gap: 2px 8px; margin: 0; }
        dt, dd { margin: 0; }
        dd { font-weight: 600; text-align: right; }
        label { display: flex; align-items: center; gap: 6px; cursor: pointer; }
        input { margin: 0; }
        button, textarea {
          font: inherit;
          color: inherit;
          background: #ffffff;
          border: 1px solid #c7c7c7;
          border-radius: 6px;
        }
        button { padding: 4px 10px; cursor: pointer; }
        button:hover { background: #f1f3f4; }
        textarea { width: 100%; padding: 6px; resize: vertical; }
        .status { min-height: 18px; color: #188038; }
      `
    });

    ui.collapse = createElement('button', { type: 'button' });
    ui.collapse.addEventListener('click', () => setCollapsed(!state.collapsed));

    const update = createElement('button', { type: 'button', textContent: 'Обновить' });
    update.addEventListener('click', refresh);

    const save = createElement('button', { type: 'button', textContent: 'Сохранить' });
    save.addEventListener('click', saveNote);

    ui.stats = createElement('dl');
    ui.note = createElement('textarea', { rows: 3 });
    ui.status = createElement('div', { className: 'status' });

    ui.body = createElement('div', { className: 'body' }, [
      ui.stats,
      update,
      createToggle('headings', 'Подсветить заголовки (H1–H3)'),
      createToggle('images', 'Показать img без alt'),
      createElement('div', { textContent: `Заметка для ${location.hostname}` }),
      ui.note,
      save,
      ui.status
    ]);

    ui.panel = createElement('div', { className: 'panel' }, [
      createElement('header', {}, [createElement('strong', { textContent: 'Page Lens' }), ui.collapse]),
      ui.body
    ]);

    shadow.append(style, ui.panel);

    ['keydown', 'keyup', 'keypress'].forEach((type) => {
      ui.host.addEventListener(type, (event) => event.stopPropagation());
    });

    document.body.append(ui.host);
    setCollapsed(false);
    renderStats();
    return true;
  }

  const getState = () => ({
    widgetVisible: state.widgetVisible,
    highlight: { ...state.highlight }
  });

  const handlers = {
    GET_STATS: () => ({ stats: collectPageStats(), state: getState() }),
    TOGGLE_WIDGET: () => {
      setWidgetVisible(!state.widgetVisible);
      return { state: getState() };
    },
    SET_HIGHLIGHT: ({ target, enabled }) => {
      setHighlight(target, enabled);
      return { state: getState() };
    },
    SYNC_NOTE: ({ hostname, note }) => {
      if (hostname === location.hostname) {
        ui.note.value = note;
      }
      return {};
    }
  };

  if (!document.body || !mountWidget()) {
    return;
  }

  mountHighlightStyles();

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (Object.hasOwn(handlers, message.type)) {
      sendResponse({ ok: true, ...handlers[message.type](message.payload) });
    }
  });

  loadNote();
})();
