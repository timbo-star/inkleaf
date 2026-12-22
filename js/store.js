// Bibliothek: alle Hefte und Fächer, Speichern, Import und Export von Dateien.
import { db } from './db.js';
import { newNotebook, newPage, uuid, toMac, fromMac, folderToMac, folderFromMac, blobToB64, b64ToBlob, mimeOf, COVERS } from './model.js';
import { readPDF, renderPDFPage, forgetDocs } from './pdfdocs.js';
import { renderPage } from './render.js';
import { decks } from './cards.js';
import { own } from './stickers.js';

export const lib = {
  notebooks: [],
  folders: [],
  thumbs: new Map(),
  listeners: new Set(),
  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
  emit() { for (const f of this.listeners) f(); },

  async load() {
    this.notebooks = (await db.all('notebooks')).sort((a, b) => b.modified - a.modified);
    this.folders = (await db.get('meta', 'folders')) || [];
    for (const nb of this.notebooks) {
      const t = await db.get('meta', 'thumb:' + nb.id);
      if (t) this.thumbs.set(nb.id, t);
    }
  },

  get(id) { return this.notebooks.find(n => n.id === id); },

  // ---------- Speichern ----------
  pending: new Map(),
  touch(nb, { thumb = true } = {}) {
    nb.modified = Date.now();
    this.schedule(nb, thumb);
  },
  schedule(nb, thumb = true) {
    clearTimeout(this.pending.get(nb.id)?.t);
    const entry = { thumb: thumb || this.pending.get(nb.id)?.thumb, t: setTimeout(() => this.write(nb), 600) };
    this.pending.set(nb.id, entry);
    setStatus('saving');
  },
  failures: 0,
  async write(nb) {
    const p = this.pending.get(nb.id);
    clearTimeout(p?.t);
    this.pending.delete(nb.id);
    try {
      await db.put('notebooks', nb.id, nb);
    } catch (e) {
      // Nicht aufgeben: später noch einmal versuchen, bis es klappt. Die Daten bleiben solange im Speicher.
      console.error(e);
      this.failures++;
      setStatus('error');
      saveProblem(e);
      if (!this.pending.has(nb.id)) this.pending.set(nb.id, { thumb: p?.thumb, t: setTimeout(() => this.write(nb), Math.min(30000, 2000 * this.failures)) });
      return false;
    }
    if (this.failures) { this.failures = 0; problemShown = 0; }
    setStatus(this.pending.size ? 'saving' : 'saved');
    if (p?.thumb) await this.makeThumb(nb).catch(e => console.warn('Vorschaubild', e));
    return true;
  },
  async flush() {
    const ids = [...this.pending.keys()];
    for (const id of ids) { clearTimeout(this.pending.get(id).t); const nb = this.get(id); if (nb) await this.write(nb); }
  },

  async makeThumb(nb) {
    const page = nb.pages[0];
    if (!page) return;
    const W = 260, s = W / page.size.w;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = Math.round(page.size.h * s);
    let bg = null;
    if (page.pdf) {
      bg = document.createElement('canvas');
      try { await renderPDFPage(nb.id, page.pdf, bg, s * 1.5); } catch { bg = null; }
    }
    const images = await this.imagesOf(nb, [page]);
    renderPage(cv.getContext('2d'), page, s, { bg, images, boost: 2 });
    const url = cv.toDataURL('image/jpeg', 0.8);
    // Grafikspeicher sofort freigeben (iPadOS hat dafür eine feste Grenze)
    cv.width = cv.height = 0;
    if (bg) bg.width = bg.height = 0;
    for (const b of Object.values(images)) b.close?.();
    this.thumbs.set(nb.id, url);
    await db.put('meta', 'thumb:' + nb.id, url);
    this.emit();
  },

  async imagesOf(nb, pages) {
    const out = {};
    for (const p of pages) for (const it of p.items) {
      if (it.type !== 'image' || out[it.file]) continue;
      const blob = await db.get('files', nb.id + '/' + it.file);
      if (blob) try { out[it.file] = await createImageBitmap(blob); } catch { /* kaputtes Bild */ }
    }
    return out;
  },

  // ---------- Hefte ----------
  async create(opts) {
    const nb = newNotebook({ cover: COVERS[this.notebooks.length % COVERS.length], ...opts });
    this.notebooks.unshift(nb);
    await db.put('notebooks', nb.id, nb);
    await this.makeThumb(nb);
    this.emit();
    return nb;
  },
  async update(nb, fn) {
    fn(nb);
    nb.modified = Date.now();
    await db.put('notebooks', nb.id, nb);
    this.emit();
  },
  async remove(nb) {
    this.notebooks = this.notebooks.filter(n => n !== nb);
    await db.del('notebooks', nb.id);
    await db.del('meta', 'thumb:' + nb.id);
    await db.deleteFilesOf(nb.id);
    forgetDocs(nb.id);
    this.thumbs.delete(nb.id);
    this.emit();
  },
  async duplicate(nb) {
    const copy = fromMac(JSON.parse(JSON.stringify(toMac(nb))));
    copy.id = uuid();
    copy.title = nb.title + ' (Kopie)';
    copy.pages.forEach(p => { p.id = uuid(); p.items.forEach(i => { i.id = uuid(); }); });
    copy.created = copy.modified = Date.now();
    const files = await db.filesOf(nb.id);
    for (const [name, blob] of Object.entries(files)) await db.put('files', copy.id + '/' + name, blob);
    this.notebooks.unshift(copy);
    await db.put('notebooks', copy.id, copy);
    await this.makeThumb(copy);
    this.emit();
    return copy;
  },

  // ---------- Fächer ----------
  async saveFolders() { await db.put('meta', 'folders', this.folders); this.emit(); },
  async addFolder(name, color) { const f = { id: uuid(), name, color }; this.folders.push(f); await this.saveFolders(); return f; },
  async removeFolder(f) {
    this.folders = this.folders.filter(x => x !== f);
    for (const nb of this.notebooks) if (nb.folder === f.id) { nb.folder = null; await db.put('notebooks', nb.id, nb); }
    await this.saveFolders();
  },

  // ---------- PDF importieren ----------
  async storeFile(nbId, blob, ext, kind = '') {
    const name = (kind || (ext === 'pdf' ? 'dokument-' : 'bild-')) + uuid().slice(0, 8).toLowerCase() + '.' + ext;
    await db.put('files', nbId + '/' + name, blob);
    return name;
  },
  // Jede Änderung an einer Mindmap oder Formel legt ein neues Bild ab (für „Rückgängig“). Beim Schließen die nicht mehr benutzten löschen.
  async tidyMaps(nb) {
    const used = new Set(nb.pages.flatMap(p => p.items.map(i => i.file).filter(Boolean)));
    for (const k of await db.keys('files')) {
      if (typeof k === 'string' && (k.startsWith(nb.id + '/mindmap-') || k.startsWith(nb.id + '/formel-')) && !used.has(k.slice(nb.id.length + 1))) await db.del('files', k);
    }
  },
  async pdfPages(nbId, blob) {
    const file = await this.storeFile(nbId, blob, 'pdf');
    const info = await readPDF(blob);
    return info.map(i => ({ ...newPage('blanko', { w: i.w, h: i.h }), pdf: { file, index: i.index }, pdfText: i.text || undefined }));
  },
  async importPDF(file, folder) {
    const nb = newNotebook({ title: file.name.replace(/\.pdf$/i, ''), folder, cover: COVERS[this.notebooks.length % COVERS.length], pages: 0 });
    nb.pages = await this.pdfPages(nb.id, file);
    if (!nb.pages.length) throw new Error('Das PDF hat keine Seiten.');
    this.notebooks.unshift(nb);
    await db.put('notebooks', nb.id, nb);
    await this.makeThumb(nb);
    this.emit();
    return nb;
  },

  // ---------- Heft als Datei (.inkleaf) ----------
  // Liest auch das Format „blattwerk-heft“ der Mac-App-Familie.
  // { format: "inkleaf-heft", version: 1, notebook: <JSON wie heft.json am Mac>, files: { name: base64 } }
  async exportFile(nb) {
    await this.flush();
    const files = {};
    for (const [name, blob] of Object.entries(await db.filesOf(nb.id))) files[name] = await blobToB64(blob);
    const json = JSON.stringify({ format: 'inkleaf-heft', version: 1, app: 'Inkleaf Web', notebook: toMac(nb), files });
    return new File([json], safeName(nb.title) + '.inkleaf', { type: 'application/json' });
  },
  async exportAll() {
    await this.flush();
    const books = [];
    for (const nb of this.notebooks) {
      const files = {};
      for (const [name, blob] of Object.entries(await db.filesOf(nb.id))) files[name] = await blobToB64(blob);
      books.push({ notebook: toMac(nb), files });
    }
    const json = JSON.stringify({ format: 'inkleaf-bibliothek', version: 1, app: 'Inkleaf Web', folders: this.folders.map(folderToMac), notebooks: books, decks: await decks.exportData(), stickers: await own.exportData() });
    const d = new Date();
    return new File([json], `Inkleaf-Sicherung-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.inkleaf`, { type: 'application/json' });
  },
  async importFile(file) {
    const data = JSON.parse(await file.text());
    let entries = [];
    if (/^(inkleaf|blattwerk)-bibliothek$/.test(data.format)) {
      for (const f of data.folders || []) if (!this.folders.some(x => x.id === (f.id || '').toUpperCase())) this.folders.push(folderFromMac(f));
      await this.saveFolders();
      entries = data.notebooks || [];
      if (data.decks?.length) await decks.importData(data.decks);
      if (data.stickers?.length) await own.importData(data.stickers);
    } else if (/^(inkleaf|blattwerk)-heft$/.test(data.format)) entries = [{ notebook: data.notebook, files: data.files }];
    else if (data.pages && data.title !== undefined) entries = [{ notebook: data, files: {} }]; // heft.json direkt vom Mac
    else throw new Error('Das ist keine Inkleaf-Datei.');
    const out = [];
    for (const e of entries) {
      const nb = fromMac(e.notebook);
      const existing = this.get(nb.id);
      if (existing) {
        // Gleiches Heft schon da: neuere Fassung gewinnt, ältere wird als Kopie behalten.
        if (existing.modified >= nb.modified) { nb.id = uuid(); nb.title += ' (importiert)'; }
        else { this.notebooks = this.notebooks.filter(n => n !== existing); forgetDocs(existing.id); }
      }
      if (nb.folder && !this.folders.some(f => f.id === nb.folder)) nb.folder = null;
      for (const [name, b64] of Object.entries(e.files || {})) await db.put('files', nb.id + '/' + name, b64ToBlob(b64, mimeOf(name)));
      this.notebooks.unshift(nb);
      await db.put('notebooks', nb.id, nb);
      await this.makeThumb(nb);
      out.push(nb);
    }
    this.notebooks.sort((a, b) => b.modified - a.modified);
    this.emit();
    return out;
  },
};

export const safeName = s => (s || 'Heft').replace(/[\\/:*?"<>|]+/g, '-').trim().slice(0, 80) || 'Heft';

// Meldung, wenn Speichern nicht klappt (höchstens alle 20 Sekunden).
let problemShown = 0;
function saveProblem(e) {
  if (Date.now() - problemShown < 20000) return;
  problemShown = Date.now();
  const full = e?.name === 'QuotaExceededError' || /quota|space/i.test(e?.message || '');
  import('./ui.js').then(({ toast }) => toast(full
    ? 'Der Speicher auf diesem iPad ist voll. Lösche alte Hefte oder große PDFs, sonst gehen neue Striche verloren.'
    : 'Speichern hat gerade nicht geklappt. Inkleaf versucht es weiter. Zur Sicherheit: Heft über ⋯ als Datei sichern.', 6500));
}

let statusEl = null;
export function setStatus(s) {
  if (!statusEl?.isConnected) statusEl = document.getElementById('save-state');
  if (!statusEl) return;
  statusEl.dataset.state = s;
  statusEl.textContent = s === 'saving' ? 'Speichert …' : s === 'error' ? 'Nicht gespeichert – neuer Versuch …' : 'Gespeichert';
}

addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') lib.flush(); });
addEventListener('pagehide', () => lib.flush());
