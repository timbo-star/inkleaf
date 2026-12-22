// Speicher auf dem Gerät (IndexedDB). Kein Server, kein Konto.
// Stores: notebooks (Heft-Objekte), folders (Fächer), files (PDFs/Bilder eines Hefts), meta (Einstellungen, Vorschaubilder).

const NAME = 'inkleaf';
const VERSION = 2;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open(NAME, VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      for (const s of ['notebooks', 'folders', 'files', 'meta', 'decks']) {
        if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
      }
    };
    r.onsuccess = () => {
      const db = r.result;
      // iPadOS trennt die Verbindung manchmal, wenn die App lange im Hintergrund war: dann neu verbinden.
      db.onclose = () => { dbp = null; };
      db.onversionchange = () => { db.close(); dbp = null; };
      resolve(db);
    };
    r.onerror = () => { dbp = null; reject(r.error); };
    r.onblocked = () => console.warn('Speicher ist in einem anderen Fenster noch offen.');
  });
  return dbp;
}

function req(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

// Verbindungsfehler (z. B. „Connection to Indexed Database server lost“) einmal mit neuer Verbindung wiederholen.
const lostConnection = e => e && (e.name === 'InvalidStateError' || e.name === 'UnknownError' || /connection|closing|closed/i.test(e.message || ''));

async function tx(store, mode, fn, retry = true) {
  try {
    return await run(await open(), store, mode, fn);
  } catch (e) {
    if (retry && lostConnection(e)) { dbp = null; return tx(store, mode, fn, false); }
    throw e;
  }
}

function run(db, store, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    let out;
    Promise.resolve(fn(t.objectStore(store))).then(v => { out = v; }, () => { /* meldet t.onerror */ });
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Abgebrochen'));
  });
}

// Private Safari-Fenster können keine Dateien (Blobs) ablegen. Dann werden stattdessen die reinen Bytes gespeichert.
const unpack = v => (v && v.bytes instanceof ArrayBuffer && v.alsDatei ? new Blob([v.bytes], { type: v.type }) : v);
async function put(store, key, value) {
  const save = v => tx(store, 'readwrite', s => { s.put(v, key); });
  try { await save(value); }
  catch (e) {
    if (!(value instanceof Blob) || e?.name === 'QuotaExceededError') throw e;
    await save({ alsDatei: true, type: value.type, bytes: await value.arrayBuffer() });
  }
}

export const db = {
  get: (store, key) => tx(store, 'readonly', s => req(s.get(key))).then(unpack),
  put,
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
