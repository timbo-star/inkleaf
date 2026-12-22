// Sticker: fertige Bilder zum Aufkleben und eigene Vorlagen aus der Lasso-Auswahl.
import { db } from './db.js';
import { uuid, itemBounds, moveItem, blobToB64, b64ToBlob, mimeOf, toMac, fromMac } from './model.js';

const F = 'font-family="Helvetica Neue,Helvetica,Arial,sans-serif" font-weight="700" text-anchor="middle"';
const label = (t, bg, fg, w) => ({ w, h: 34, svg: `<rect x="1" y="1" width="${w - 2}" height="32" rx="16" fill="${bg}"/><text x="${w / 2}" y="23" font-size="16" fill="${fg}" ${F}>${t}</text>` });
const note = (c, d) => ({ w: 150, h: 150, svg: `<path d="M4 4h142v112l-30 30H4z" fill="${c}"/><path d="M146 116h-30v30z" fill="${d}"/>` });
const S = (w, h, svg) => ({ w, h, svg });

export const STICKERS = [
  { id: 'zettel-gelb', name: 'Gelber Zettel', ...note('#ffe680', '#e8c84a') },
  { id: 'zettel-rosa', name: 'Rosa Zettel', ...note('#ffc2d4', '#ec94ae') },
  { id: 'zettel-blau', name: 'Blauer Zettel', ...note('#bfe0ff', '#8dbbe6') },
  { id: 'zettel-gruen', name: 'Grüner Zettel', ...note('#c8eec0', '#96cd8b') },
  { id: 'wichtig', name: 'Wichtig', ...label('Wichtig!', '#e8553d', '#fff', 100) },
  { id: 'klausur', name: 'Klausur', ...label('Klausur', '#6b3fa0', '#fff', 96) },
  { id: 'hausaufgabe', name: 'Hausaufgabe', ...label('Hausaufgabe', '#2467c9', '#fff', 134) },
  { id: 'merke', name: 'Merke', ...label('Merke', '#1f6f54', '#fff', 84) },
  { id: 'frage', name: 'Frage', ...label('Nachfragen', '#f2b632', '#3a2a00', 122) },
  { id: 'stern', name: 'Stern', ...S(64, 64, '<path d="M32 5l8.3 17 18.7 2.6-13.6 13 3.3 18.6L32 47.3l-16.7 8.9 3.3-18.6L5 24.6 23.7 22z" fill="#ffc83d" stroke="#d99a12" stroke-width="2.5" stroke-linejoin="round"/>') },
  { id: 'herz', name: 'Herz', ...S(64, 64, '<path d="M32 56S7 41 7 23.5C7 14.5 13.5 9 20.5 9c5 0 9.2 2.6 11.5 7 2.3-4.4 6.5-7 11.5-7C50.5 9 57 14.5 57 23.5 57 41 32 56 32 56z" fill="#ec4d64"/><path d="M15 22c0-4 2.5-6.5 6-6.5" stroke="#fff" stroke-width="3.5" stroke-linecap="round" fill="none" opacity=".8"/>') },
  { id: 'haken', name: 'Haken', ...S(64, 64, '<circle cx="32" cy="32" r="27" fill="#2ba36a"/><path d="M19 33l9 9 18-19" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>') },
  { id: 'kreuz', name: 'Kreuz', ...S(64, 64, '<circle cx="32" cy="32" r="27" fill="#d93f3f"/><path d="M22 22l20 20M42 22L22 42" stroke="#fff" stroke-width="6" stroke-linecap="round"/>') },
  { id: 'achtung', name: 'Achtung', ...S(64, 64, '<path d="M32 7l27 48H5z" fill="#ffcf40" stroke="#ffcf40" stroke-width="5" stroke-linejoin="round"/><path d="M32 24v15" stroke="#3a2a00" stroke-width="6" stroke-linecap="round"/><circle cx="32" cy="48" r="3.4" fill="#3a2a00"/>') },
  { id: 'idee', name: 'Idee', ...S(64, 64, '<path d="M32 5a19 19 0 00-10 35c1.7 1.2 2 3 2 5h16c0-2 .3-3.8 2-5A19 19 0 0032 5z" fill="#ffd84d"/><path d="M25 49h14M27 55h10" stroke="#7a8590" stroke-width="4" stroke-linecap="round"/><path d="M26 25l6 6 6-6" fill="none" stroke="#c98a00" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>') },
  { id: 'froh', name: 'Verstanden', ...S(64, 64, '<circle cx="32" cy="32" r="27" fill="#ffd84d"/><circle cx="23" cy="26" r="3.6" fill="#3a2a00"/><circle cx="41" cy="26" r="3.6" fill="#3a2a00"/><path d="M19 38c3 7 8 10 13 10s10-3 13-10" fill="none" stroke="#3a2a00" stroke-width="4" stroke-linecap="round"/>') },
  { id: 'ratlos', name: 'Nicht verstanden', ...S(64, 64, '<circle cx="32" cy="32" r="27" fill="#9cc7f2"/><circle cx="23" cy="27" r="3.6" fill="#14304e"/><circle cx="41" cy="27" r="3.6" fill="#14304e"/><path d="M21 46c4-6 8-1 11-4s7-4 11 0" fill="none" stroke="#14304e" stroke-width="4" stroke-linecap="round"/>') },
  { id: 'pfeil', name: 'Pfeil', ...S(90, 50, '<path d="M5 18h48V5l32 20-32 20V32H5z" fill="#e8553d" stroke="#e8553d" stroke-width="3" stroke-linejoin="round"/>') },
];
export const svgOf = s => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s.w} ${s.h}" width="${s.w}" height="${s.h}">${s.svg}</svg>`;

// Fertiger Sticker als PNG in den Dateien des Hefts (einmal pro Heft).
export async function stickerFile(nbId, s) {
  const file = `bild-sticker-${s.id}.png`, key = nbId + '/' + file;
  if (await db.get('files', key)) return file;
  const im = new Image();
  im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgOf(s));
  await im.decode();
  const cv = document.createElement('canvas');
  cv.width = s.w * 4; cv.height = s.h * 4;
  cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
  const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
  cv.width = cv.height = 0;
  await db.put('files', key, blob);
  return file;
}

// ---------- Eigene Vorlagen ----------
// { id, name, w, h, items (ab 0/0), files: { name: base64 }, thumb }
export const own = {
  async all() { return (await db.get('meta', 'sticker')) || []; },
  async save(list) { await db.put('meta', 'sticker', list); },
  async add(nbId, items, thumb, name) {
    const bs = items.map(itemBounds);
    const x = Math.min(...bs.map(b => b.x)), y = Math.min(...bs.map(b => b.y));
    const files = {};
    for (const it of items) if (it.type === 'image' && !files[it.file]) {
      const b = await db.get('files', nbId + '/' + it.file);
      if (b) files[it.file] = await blobToB64(b);
    }
    const t = {
      id: uuid(), name, files, thumb,
      w: Math.max(...bs.map(b => b.x + b.w)) - x, h: Math.max(...bs.map(b => b.y + b.h)) - y,
      items: structuredClone(items).map(i => moveItem(i, -x, -y)),
    };
    await this.save([t, ...await this.all()]);
    return t;
  },
  async remove(id) { await this.save((await this.all()).filter(s => s.id !== id)); },
  // Kopie zum Einfügen; Bilder werden in das Heft übernommen.
  async place(nbId, s) {
    const map = {};
    for (const [n, b64] of Object.entries(s.files || {})) {
      const nn = 'bild-' + uuid().slice(0, 8).toLowerCase() + (/\.png$/i.test(n) ? '.png' : '.jpg');
      await db.put('files', nbId + '/' + nn, b64ToBlob(b64, mimeOf(n)));
      map[n] = nn;
    }
    return structuredClone(s.items).map(i => ({ ...i, id: uuid(), ...(i.type === 'image' ? { file: map[i.file] || i.file } : {}) }));
  },
  // Für die Sicherung: gleiche Schreibweise wie Hefte, damit beim Einlesen alles geprüft wird.
  async exportData() {
    return (await this.all()).map(s => ({ id: s.id, name: s.name, w: s.w, h: s.h, files: s.files, thumb: s.thumb, notebook: toMac(wrap(s.items)) }));
  },
  async importData(list) {
    const have = await this.all(), add = [];
    for (const e of Array.isArray(list) ? list : []) {
      try {
        if (!e.id || have.some(s => s.id === e.id)) continue;
        const items = fromMac(e.notebook).pages[0].items;
        if (items.length) add.push({ id: String(e.id), name: String(e.name || 'Vorlage'), w: +e.w || 100, h: +e.h || 100, files: e.files || {}, items, thumb: /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(e.thumb || '') ? e.thumb : '' });
      } catch (err) { console.warn('Vorlage übersprungen', err); }
    }
    if (add.length) await this.save([...have, ...add]);
  },
};
const wrap = items => ({ id: uuid(), title: 'Vorlage', tags: [], cover: { r: 0, g: 0, b: 0, a: 1 }, created: 0, modified: 0, pages: [{ id: uuid(), size: { w: 600, h: 800 }, paper: 'blanko', items }] });
