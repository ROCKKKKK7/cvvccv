const getNotes = async () => {
  const { domainNotes } = await chrome.storage.local.get({ domainNotes: {} });
  return domainNotes;
};

const handlers = {
  async GET_DOMAIN_NOTE({ hostname }) {
    const notes = await getNotes();
    return { note: notes[hostname]?.text || '' };
  },

  SAVE_DOMAIN_NOTE({ hostname, text }, sender) {
    return navigator.locks.request('domainNotes', async () => {
      const notes = await getNotes();

      if (text.trim()) {
        notes[hostname] = {
          text,
          updatedAt: Date.now(),
          url: sender.tab ? sender.origin : notes[hostname]?.url
        };
      } else {
        delete notes[hostname];
      }

      await chrome.storage.local.set({ domainNotes: notes });
      return {};
    });
  },

  async GET_ALL_NOTES() {
    const notes = await getNotes();
    const list = Object.entries(notes)
      .map(([hostname, note]) => ({ hostname, ...note }))
      .sort((a, b) => b.updatedAt - a.updatedAt);

    return { notes: list };
  }
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!Object.hasOwn(handlers, message.type)) {
    return false;
  }

  handlers[message.type](message.payload, sender)
    .then((result) => sendResponse({ ok: true, ...result }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));

  return true;
});
