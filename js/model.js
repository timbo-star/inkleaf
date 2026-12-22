// Heft-Modell. Aufbau wie in der Mac-App (Blattwerk/Quellen/Modell.swift):
// Notebook → Page → Item (stroke | text | image). Koordinaten in Punkten, Ursprung oben links.
// Für den Austausch wird genau das JSON erzeugt, das Swifts JSONEncoder für diese Typen schreibt.

import { cleanRich, parasOf, HSIZE } from './richtext.js';
import { BASE, MORE_PAPERS, DESIGNS } from './papers.js';
import { cleanMap, mapText } from './mapcore.js';
import { cleanFormula, formulaText } from './mathcore.js';

export const A4 = { w: 595.28, h: 841.89 };

export const PAPERS = [
  { id: 'blanko', name: 'Blanko' },
  { id: 'liniert', name: 'Liniert' },
  { id: 'kariert', name: 'Kariert' },
  { id: 'gepunktet', name: 'Gepunktet' },
  { id: 'cornell', name: 'Cornell-Notizen' },
  ...MORE_PAPERS,
];

const c = (r, g, b, a = 1) => ({ r, g, b, a });
export const INK = [c(0.11, 0.11, 0.13), c(0.14, 0.36, 0.82), c(0.82, 0.18, 0.18), c(0.10, 0.56, 0.32), c(0.56, 0.27, 0.78), c(0.94, 0.52, 0.10)];
export const MARKER = [c(1.0, 0.89, 0.10), c(0.50, 0.93, 0.40), c(1.0, 0.56, 0.76), c(0.42, 0.80, 1.0), c(1.0, 0.66, 0.26)];
// Abdeckband (zum Lernen): verdeckt Stellen, Tippen deckt auf.
export const TAPES = [c(0.55, 0.80, 0.68), c(0.96, 0.66, 0.70), c(0.98, 0.82, 0.45), c(0.58, 0.74, 0.95)];
export const COVERS = [c(0.20, 0.45, 0.85), c(0.86, 0.30, 0.30), c(0.16, 0.62, 0.42), c(0.95, 0.65, 0.15), c(0.58, 0.35, 0.80), c(0.20, 0.68, 0.74), c(0.90, 0.42, 0.62), c(0.40, 0.42, 0.48)];

export const css = (col, alpha) => `rgba(${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)},${alpha ?? col.a})`;
export const hexToRGBA = (h) => c(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
export const rgbaToHex = (col) => '#' + [col.r, col.g, col.b].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
export const isPale = col => 0.3 * col.r + 0.59 * col.g + 0.11 * col.b > 0.9;
export const sameColor = (a, b) => a && b && Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) < 0.02;

export const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => {
  const r = Math.random() * 16 | 0; return (ch === 'x' ? r : (r & 3 | 8)).toString(16);
})).toUpperCase();

export function newPage(paper = 'liniert', size = A4) {
  return { id: uuid(), size: { w: size.w, h: size.h }, paper, pdf: null, items: [], bookmark: false };
}

export function newNotebook({ title, folder = null, cover = COVERS[0], paper = 'liniert', pages = 1, size = A4 }) {
  const now = Date.now();
  return {
    id: uuid(), title: title || 'Unbenannt', folder, tags: [], cover, favorite: false, trashed: false,
    created: now, modified: now,
    pages: Array.from({ length: pages }, () => newPage(paper, size)),
  };
}

export function strokeItem(s) { return { id: uuid(), type: 'stroke', ...s }; }
export function textItem(frame, text = '', extra = {}) { return { id: uuid(), type: 'text', frame, text, size: 15, color: INK[0], ...extra }; }

// ---------- Geometrie ----------

export function itemBounds(it) {
  if (it.type === 'stroke') {
    const p = it.points;
    if (!p.length) return { x: 0, y: 0, w: 0, h: 0 };
    let x0 = p[0][0], y0 = p[0][1], x1 = x0, y1 = y0;
    for (const [x, y] of p) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
    const m = it.width / 2 + 1;
    return { x: x0 - m, y: y0 - m, w: x1 - x0 + 2 * m, h: y1 - y0 + 2 * m };
  }
  return { ...it.frame };
}

export function distSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
  if (!len) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function strokeNear(s, x, y, tol) {
  const t = tol + s.width / 2;
  const b = itemBounds(s);
  if (x < b.x - tol || y < b.y - tol || x > b.x + b.w + tol || y > b.y + b.h + tol) return false;
  const p = s.points;
  if (p.length === 1) return Math.hypot(p[0][0] - x, p[0][1] - y) <= t;
  for (let i = 1; i < p.length; i++) if (distSeg(x, y, p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]) <= t) return true;
  return false;
}

export function moveItem(it, dx, dy) {
  if (it.type === 'stroke') return { ...it, points: it.points.map(([x, y]) => [x + dx, y + dy]) };
  return { ...it, frame: { ...it.frame, x: it.frame.x + dx, y: it.frame.y + dy } };
}

// Skaliert um den Punkt (ox, oy).
export function scaleItem(it, ox, oy, f) {
  if (it.type === 'stroke') return { ...it, points: it.points.map(([x, y]) => [ox + (x - ox) * f, oy + (y - oy) * f]), width: it.width * f };
  const fr = it.frame;
  const out = { ...it, frame: { x: ox + (fr.x - ox) * f, y: oy + (fr.y - oy) * f, w: fr.w * f, h: fr.h * f } };
  if (it.type === 'text') out.size = Math.max(6, it.size * f);
  return out;
}

// ---------- Austauschformat (wie Swift JSONEncoder) ----------

const REF = 978307200; // 1.1.2001 in Unix-Sekunden: Swift speichert Date als Sekunden seit diesem Tag.
const toSwiftDate = ms => ms / 1000 - REF;
const fromSwiftDate = s => (s + REF) * 1000;
const rect = f => [[f.x, f.y], [f.w, f.h]];
const unrect = r => ({ x: r[0][0], y: r[0][1], w: r[1][0], h: r[1][1] });
const rgba = col => ({ r: col.r, g: col.g, b: col.b, a: col.a ?? 1 });

function itemToMac(it) {
  if (it.type === 'stroke') {
    const s = { points: it.points.map(p => [p[0], p[1]]), color: rgba(it.color), width: it.width, kind: it.kind };
    if (it.straight) s.straight = true;
    if (it.pressure) s.pressure = it.pressure; // ignoriert die Mac-App (noch), schadet aber nicht
    return { id: it.id, content: { stroke: { _0: s } } };
  }
  if (it.type === 'text') {
    return { id: it.id, content: { text: { _0: { frame: rect(it.frame), rtf: b64encodeText(toRTF(it)), plain: it.text, ...(it.rich ? { rich: it.rich, webSize: it.size } : {}), ...(it.ph ? { ph: it.ph } : {}) } } } };
  }
  // Mindmap und Formel: für die Mac-App ein ganz normales Bild, der Inhalt steht in einem Zusatzfeld.
  return { id: it.id, content: { image: { _0: { frame: rect(it.frame), file: it.file, ...(it.map ? { map: it.map } : {}), ...(it.formula ? { formula: it.formula } : {}) } } } };
}

function itemFromMac(m) {
  const id = (m.id || uuid()).toUpperCase();
  const k = m.content || {};
  if (k.stroke) {
    const s = k.stroke._0;
    const out = { id, type: 'stroke', points: s.points.map(p => [p[0], p[1]]), color: rgba(s.color), width: s.width, kind: s.kind || 'stift' };
    if (s.straight) out.straight = true;
    if (Array.isArray(s.pressure) && s.pressure.length === s.points.length) out.pressure = s.pressure;
    return out;
  }
  if (k.text) {
    const t = k.text._0;
    const fr = unrect(t.frame);
    const meta = rtfMeta(t.rtf);
    // „rich“ schreibt nur Inkleaf. Am Mac geänderte Felder haben es nicht mehr und kommen als normaler Text an.
    const rich = cleanRich(t.rich);
    const out = { id, type: 'text', frame: fr, text: t.plain || '', size: (rich && t.webSize) || meta.size || 15, color: meta.color || INK[0] };
    if (rich && rich.map(p => p.r.map(x => x.t).join('')).join('\n') === out.text) out.rich = rich;
    if (typeof t.ph === 'string' && t.ph) out.ph = t.ph.slice(0, 80);
    return out;
  }
  if (k.image) {
    const t = k.image._0;
    const map = t.map && cleanMap(t.map), formula = t.formula && cleanFormula(t.formula);
    return { id, type: 'image', frame: unrect(t.frame), file: t.file, ...(map ? { map } : {}), ...(formula ? { formula } : {}) };
  }
  return null;
}

export function toMac(nb) {
  const out = {
    id: nb.id, title: nb.title, tags: nb.tags || [], cover: rgba(nb.cover), favorite: !!nb.favorite, trashed: !!nb.trashed,
    created: toSwiftDate(nb.created), modified: toSwiftDate(nb.modified),
    pages: nb.pages.map(p => {
      const q = { id: p.id, size: [p.size.w, p.size.h], paper: BASE.includes(p.paper) ? p.paper : 'blanko', items: p.items.filter(i => i.type !== 'tape').map(itemToMac) };
      // Neue Papiere und Folien-Designs kennt die Mac-App nicht: dort erscheint die Seite blanko.
      if (!BASE.includes(p.paper)) q.webPaper = p.paper;
      if (p.notes) q.notes = p.notes;
      if (p.title) q.title = p.title;
      // Abdeckband kennt die Mac-App (noch) nicht: eigenes Feld, das sie beim Lesen einfach überspringt.
      const tapes = p.items.filter(i => i.type === 'tape');
      if (tapes.length) q.tapes = tapes.map(t => ({ id: t.id, frame: rect(t.frame), color: rgba(t.color) }));
      if (p.pdf) q.pdf = { file: p.pdf.file, index: p.pdf.index };
      if (p.pdfText) q.pdfText = p.pdfText;
      if (p.inkText) q.inkText = p.inkText;
      if (p.inkSig) q.inkSig = p.inkSig;
      if (p.bookmark) q.bookmark = true;
      return q;
    }),
  };
  if (nb.folder) out.folder = nb.folder;
  return out;
}

export function fromMac(m) {
  const paperIds = PAPERS.concat(DESIGNS).map(p => p.id);
  return {
    id: (m.id || uuid()).toUpperCase(), title: m.title || 'Unbenannt', folder: m.folder ? m.folder.toUpperCase() : null,
    tags: m.tags || [], cover: m.cover ? rgba(m.cover) : COVERS[0], favorite: !!m.favorite, trashed: !!m.trashed,
    created: typeof m.created === 'number' ? fromSwiftDate(m.created) : Date.now(),
    modified: typeof m.modified === 'number' ? fromSwiftDate(m.modified) : Date.now(),
    pages: (m.pages || []).map(p => ({
      id: (p.id || uuid()).toUpperCase(),
      size: Array.isArray(p.size) ? { w: p.size[0], h: p.size[1] } : { ...A4 },
      paper: paperIds.includes(p.webPaper) ? p.webPaper : paperIds.includes(p.paper) ? p.paper : 'blanko',
      pdf: p.pdf ? { file: p.pdf.file, index: p.pdf.index } : null,
      items: [...(p.items || []).map(itemFromMac).filter(Boolean),
        ...(p.tapes || []).map(t => ({ id: (t.id || uuid()).toUpperCase(), type: 'tape', frame: unrect(t.frame), color: t.color ? rgba(t.color) : TAPES[0] }))],
      pdfText: p.pdfText, inkText: p.inkText, inkSig: p.inkSig, bookmark: !!p.bookmark,
      ...(typeof p.notes === 'string' && p.notes ? { notes: p.notes } : {}), ...(typeof p.title === 'string' && p.title ? { title: p.title } : {}),
    })),
  };
}

export const folderToMac = f => ({ id: f.id, name: f.name, color: rgba(f.color) });
export const folderFromMac = f => ({ id: (f.id || uuid()).toUpperCase(), name: f.name || 'Fach', color: f.color ? rgba(f.color) : COVERS[0] });

// ---------- RTF für Textfelder (die Mac-App speichert Text als RTF) ----------

const rtfEsc = text => {
  let body = '';
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (ch === '\\') body += '\\\\';
    else if (ch === '{') body += '\\{';
    else if (ch === '}') body += '\\}';
    else if (ch === '\t') body += '\\tab ';
    else if (cp < 128) body += ch;
    else if (cp <= 0xffff) body += `\\u${cp > 32767 ? cp - 65536 : cp}?`;
    else {
      const v = cp - 0x10000, hi = 0xd800 + (v >> 10), lo = 0xdc00 + (v & 0x3ff);
      body += `\\u${hi - 65536}?\\u${lo - 65536}?`;
    }
  }
  return body;
};
export function toRTF(it) {
  const size = it.size || 15, color = it.color || INK[0];
  const cols = [rgbaToHex(color)];
  const colorNo = hex => { let i = cols.indexOf(hex); if (i < 0) { cols.push(hex); i = cols.length - 1; } return i + 2; };
  let no = 0;
  const body = parasOf(it).map(p => {
    no = p.l === 'ol' ? no + 1 : 0;
    const fs = Math.round(size * HSIZE[p.h || 0] * 2);
    const mark = p.l === 'ul' ? '\\u8226?\\tab ' : p.l === 'ol' ? `${no}.\\tab ` : '';
    const runs = p.r.map(x => {
      const on = [(x.b || p.h) && '\\b', x.i && '\\i', x.u && '\\ul', x.s && '\\strike', x.c && `\\cf${colorNo(x.c)}`].filter(Boolean).join('');
      return on ? `{${on} ${rtfEsc(x.t)}}` : rtfEsc(x.t);
    }).join('');
    return `\\pard${p.a === 'c' ? '\\qc' : p.a === 'r' ? '\\qr' : ''}\\f0\\fs${fs} \\cf2 ${mark}${runs}`;
  }).join('\\par\n');
  const table = cols.map(hx => { const k = hexToRGBA(hx); return `\\red${Math.round(k.r * 255)}\\green${Math.round(k.g * 255)}\\blue${Math.round(k.b * 255)};`; }).join('');
  return `{\\rtf1\\ansi\\ansicpg1252\\deff0\n{\\fonttbl\\f0\\fswiss\\fcharset0 HelveticaNeue;}\n{\\colortbl;\\red255\\green255\\blue255;${table}}\n${body}}`;
}

function rtfMeta(b64) {
  try {
    const s = atob(b64 || '');
    const fs = /\\fs(\d+)/.exec(s);
    const cols = [...s.matchAll(/\\red(\d+)\\green(\d+)\\blue(\d+)/g)];
    const cf = /\\cf(\d+)/.exec(s);
    let color = null;
    if (cf && cols[+cf[1] - 1]) {
      const m = cols[+cf[1] - 1];
      color = c(+m[1] / 255, +m[2] / 255, +m[3] / 255);
      if (color.r > 0.95 && color.g > 0.95 && color.b > 0.95) color = null; // weiße Schrift (Dunkelmodus am Mac) auf weißem Papier vermeiden
    }
    return { size: fs ? +fs[1] / 2 : null, color };
  } catch { return {}; }
}

function b64encodeText(s) {
  // RTF ist reines ASCII (alles andere ist escaped).
  return btoa(s);
}

export async function blobToB64(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return btoa(s);
}

export function b64ToBlob(b64, type) {
  const s = atob(b64);
  const buf = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) buf[i] = s.charCodeAt(i);
  return new Blob([buf], { type });
}

export const mimeOf = name => /\.pdf$/i.test(name) ? 'application/pdf' : /\.png$/i.test(name) ? 'image/png' : /\.(jpe?g)$/i.test(name) ? 'image/jpeg' : 'application/octet-stream';

// Text eines Hefts für die Suche.
export function searchText(nb) {
  return nb.pages.map(p => [p.items.map(i => i.type === 'text' ? i.text : i.map ? mapText(i.map) : i.formula ? formulaText(i.formula) : '').filter(Boolean).join(' '), p.pdfText || '', p.inkText || '', p.title || '', p.notes || ''].join(' '));
}
