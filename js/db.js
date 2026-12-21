// Speicher auf dem Gerät (IndexedDB). Kein Server, kein Konto.
// Stores: notebooks (Heft-Objekte), folders (Fächer), files (PDFs/Bilder eines Hefts), meta (Einstellungen, Vorschaubilder).

const NAME = 'inkleaf';
const VERSION = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open(NAME, VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      for (const s of ['notebooks', 'folders', 'files', 'meta']) {
        if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
      }
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return dbp;
}

function req(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    let out;
    Promise.resolve(fn(t.objectStore(store))).then(v => { out = v; });
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Abgebrochen'));
  });
}

export const db = {
  get: (store, key) => tx(store, 'readonly', s => req(s.get(key))),
  put: (store, key, value) => tx(store, 'readwrite', s => { s.put(value, key); }),
  del: (store, key) => tx(store, 'readwrite', s => { s.delete(key); }),
  all: (store) => tx(store, 'readonly', s => req(s.getAll())),
  keys: (store) => tx(store, 'readonly', s => req(s.getAllKeys())),
  // Alle Dateien eines Hefts (Schlüssel "<heftId>/<dateiname>").
  async filesOf(id) {
    const keys = await this.keys('files');
    const out = {};
    for (const k of keys) {
      if (typeof k === 'string' && k.startsWith(id + '/')) out[k.slice(id.length + 1)] = await this.get('files', k);
    }
    return out;
  },
  async deleteFilesOf(id) {
    const keys = await this.keys('files');
    for (const k of keys) if (typeof k === 'string' && k.startsWith(id + '/')) await this.del('files', k);
  },
};

// Bittet den Browser, die Daten nicht von selbst zu löschen.
export async function persist() {
  try {
    if (navigator.storage?.persisted && await navigator.storage.persisted()) return true;
    if (navigator.storage?.persist) return await navigator.storage.persist();
  } catch { /* egal */ }
  return false;
}

export async function usage() {
  try {
    const e = await navigator.storage.estimate();
    return e;
  } catch { return null; }
}
