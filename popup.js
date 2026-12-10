const status = document.querySelector('#status');
const inspector = document.querySelector('#inspector');
const toggleWidget = document.querySelector('#toggle-widget');
const checkboxes = [...document.querySelectorAll('[data-target]')];
const notesList = document.querySelector('#notes');
const empty = document.querySelector('#empty');

const STAT_LABELS = {
  wordCount: 'Слов',
  readingTimeMin: 'Время чтения, мин',
  headingsCount: 'Заголовки H1–H3',
  linksCount: 'Ссылки',
  externalLinksCount: 'Внешние ссылки',
  imagesWithoutAlt: 'Картинки без alt'
};

async function sendToActiveTab(message) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab?.id) {
    throw new Error('Активная вкладка не найдена');
  }

  return chrome.tabs.sendMessage(tab.id, message);
}

function showUnavailable() {
  inspector.hidden = true;
  status.textContent = 'На этой странице инспектор недоступен. Если это обычный сайт, обновите вкладку (F5).';
  status.hidden = false;
}

function createElement(tag, textContent) {
  return Object.assign(document.createElement(tag), { textContent });
}

function renderState({ widgetVisible, highlight }) {
  toggleWidget.textContent = widgetVisible ? 'Скрыть виджет на странице' : 'Показать виджет на странице';
  checkboxes.forEach((checkbox) => {
    checkbox.checked = highlight[checkbox.dataset.target];
  });
}

function renderStats(stats) {
  document.querySelector('#page-title').textContent = stats.title || stats.hostname;
  document.querySelector('#stats').replaceChildren(
    ...Object.entries(STAT_LABELS).flatMap(([key, label]) => [
      createElement('dt', label),
      createElement('dd', stats[key])
    ])
  );
}

async function command(type, payload) {
  try {
    const { state } = await sendToActiveTab({ type, payload });
    renderState(state);
  } catch {
    showUnavailable();
  }
}

async function loadInspector() {
  try {
    const { stats, state } = await sendToActiveTab({ type: 'GET_STATS' });
    renderStats(stats);
    renderState(state);
    inspector.hidden = false;
  } catch {
    showUnavailable();
  }
}

async function syncNoteInTabs(hostname, note) {
  const tabs = await chrome.tabs.query({});

  await Promise.allSettled(
    tabs.map((tab) => chrome.tabs.sendMessage(tab.id, { type: 'SYNC_NOTE', payload: { hostname, note } }))
  );
}

async function deleteNote(hostname) {
  const response = await chrome.runtime.sendMessage({
    type: 'SAVE_DOMAIN_NOTE',
    payload: { hostname, text: '' }
  });

  if (response?.ok) {
    await syncNoteInTabs(hostname, '');
    await loadNotes();
  }
}

function createNoteItem({ hostname, text, url }) {
  const open = createElement('button', 'Перейти');
  const remove = createElement('button', 'Удалить');
  const item = document.createElement('li');

  open.addEventListener('click', () => chrome.tabs.create({ url: url || `https://${hostname}` }));
  remove.addEventListener('click', () => deleteNote(hostname));
  item.append(createElement('strong', hostname), createElement('p', text), open, remove);

  return item;
}

async function loadNotes() {
  const response = await chrome.runtime.sendMessage({ type: 'GET_ALL_NOTES' });
  const notes = response?.ok ? response.notes : [];

  notesList.replaceChildren(...notes.map(createNoteItem));
  empty.hidden = notes.length > 0;
}

toggleWidget.addEventListener('click', () => command('TOGGLE_WIDGET'));

checkboxes.forEach((checkbox) => {
  checkbox.addEventListener('change', () => {
    command('SET_HIGHLIGHT', { target: checkbox.dataset.target, enabled: checkbox.checked });
  });
});

loadInspector();
loadNotes();
