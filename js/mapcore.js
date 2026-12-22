// Mindmaps ohne Oberfläche: Themenbaum, Anordnung, Zeichnung (SVG/PNG), Einlesen aus Listen und Überschriften.
// Aufbau: { layout: 'mind'|'tree'|'org', theme, nodes: [{ id, p (Oberthema oder null), t (Text), c? (Farbe), f? (eingeklappt), s? (Seite 1|-1), k? (Nummer in der Farbpalette) }] }
// Die Reihenfolge in „nodes“ ist die Reihenfolge der Geschwister. Am Heft hängt die Map als Bild mit dem Zusatzfeld „map“.
import { parasOf, paraText } from './richtext.js';

const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';

export const THEMES = {
  bunt: { name: 'Bunt', pal: ['#ff6b4a', '#2f6df6', '#f5b400', '#12a594', '#e5488f', '#7a5af5', '#2bb0e0', '#8c6a43'] },
  pastell: { name: 'Pastell', pal: ['#ffb4a2', '#a5c8ff', '#ffe08a', '#9be3d2', '#f7b2d0', '#c7b8ff', '#a8e1f5', '#e2cdb0'] },
  ozean: { name: 'Ozean', pal: ['#0077b6', '#00a5c8', '#0aa1a1', '#023e8a', '#48cae4', '#2a6f97', '#5fa8d3', '#1b998b'] },
  sonne: { name: 'Abendrot', pal: ['#ff5e5b', '#ff9f1c', '#ffcd3c', '#f15bb5', '#e76f51', '#d62828', '#fb8500', '#c9184a'] },
  wald: { name: 'Natur', pal: ['#2d6a4f', '#52b788', '#95b46a', '#40916c', '#b08968', '#74c69d', '#6a994e', '#7f5539'] },
  mono: { name: 'Schlicht', pal: ['#3a3f4b', '#5d6272', '#7b8090', '#4a4f5c', '#666b7a', '#30343d', '#868b99', '#535865'] },
};
export const MAP_LAYOUTS = [{ id: 'mind', name: 'Mindmap' }, { id: 'tree', name: 'Baum' }, { id: 'org', name: 'Organigramm' }];
export const MAX_NODES = 400, MAX_TEXT = 300;

export const MAP_TEMPLATES = [
  { name: 'Leer', layout: 'mind', text: 'Mein Thema' },
  { name: 'Lernzettel', layout: 'mind', text: 'Photosynthese\n  Ort\n    Chloroplasten\n  Ausgangsstoffe\n    Wasser\n    Kohlenstoffdioxid\n    Licht\n  Produkte\n    Glucose\n    Sauerstoff\n  Phasen\n    Lichtreaktion\n    Calvin-Zyklus' },
  { name: 'Pro & Contra', layout: 'mind', text: 'Meine Frage?\n  Pro\n    Argument\n    Argument\n    Argument\n  Contra\n    Argument\n    Argument\n    Argument' },
  { name: 'Ideen sammeln', layout: 'mind', text: 'Mein Projekt\n  Ziele\n  Ideen\n  Probleme\n  Wer hilft?\n  Nächste Schritte\n  Offene Fragen' },
  { name: 'Referat', layout: 'tree', text: 'Mein Referat\n  Einstieg\n    Bild oder Frage\n  Hauptteil\n    Punkt 1\n    Punkt 2\n    Punkt 3\n  Schluss\n    Fazit\n  Quellen' },
  { name: 'Lektüre', layout: 'mind', text: 'Buchtitel\n  Figuren\n    Hauptfigur\n    Gegenspieler\n  Handlung\n    Anfang\n    Wendepunkt\n    Ende\n  Themen\n  Sprache\n  Zeit und Ort' },
  { name: 'Überblick', layout: 'org', text: 'Staatsgewalt\n  Legislative\n    Bundestag\n    Bundesrat\n  Exekutive\n    Bundesregierung\n  Judikative\n    Gerichte' },
];

const uid = () => Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 5);
export const newId = uid;

// Zeichen, die in einem SVG nicht vorkommen dürfen (Steuerzeichen, halbe Emojis), entfernen.
export function cleanText(s) {
  return [...String(s ?? '').replace(/\r\n?/g, '\n').replace(/\t/g, ' ')]
    .filter(ch => { const c = ch.codePointAt(0); return (c >= 32 || c === 10) && !(c >= 0xd800 && c <= 0xdfff) && c !== 0xfffe && c !== 0xffff && c !== 127; })
    .slice(0, MAX_TEXT).join('');
}

// Prüft eine Map aus einer Datei. Danach gibt es genau eine Mitte, und jedes Thema hängt an ihr.
export function cleanMap(m) {
  if (!m || !Array.isArray(m.nodes)) return null;
  const nodes = [], ids = new Map();
  for (const n of m.nodes.slice(0, MAX_NODES)) {
    if (!n || typeof n.id !== 'string' || !/^[\w-]{1,40}$/.test(n.id) || ids.has(n.id)) continue;
    const q = { id: n.id, p: typeof n.p === 'string' ? n.p : null, t: cleanText(n.t) };
    if (/^#[0-9a-f]{6}$/i.test(n.c || '')) q.c = n.c;
    if (n.f === true) q.f = true;
    if (n.s === 1 || n.s === -1) q.s = n.s;
    if (Number.isInteger(n.k) && n.k >= 0 && n.k < 8) q.k = n.k;
    ids.set(q.id, q); nodes.push(q);
  }
  if (!nodes.length) return null;
  const root = nodes.find(n => !n.p) || nodes[0];
  root.p = null;
  for (const n of nodes) if (n !== root && (!n.p || !ids.has(n.p))) n.p = root.id;
  for (const n of nodes) {
    const seen = new Set();
    let q = n;
    while (q.p) { if (seen.has(q.id)) { q.p = root.id; break; } seen.add(q.id); q = ids.get(q.p); }
  }
  return { layout: MAP_LAYOUTS.some(l => l.id === m.layout) ? m.layout : 'mind', theme: Object.hasOwn(THEMES, m.theme) ? m.theme : 'bunt', nodes };
}

// ---------- Einlesen ----------
// Eingerückte Liste oder Markdown. Mehrere oberste Zeilen bekommen eine gemeinsame Mitte.
export function parseOutline(text, title = 'Mein Thema') {
  const items = [];
  let lastH = -1;
  for (const l of String(text).replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n')) {
    if (!l.trim()) continue;
    const sp = l.match(/^\s*/)[0].length;
    let s = l.trim(), ind;
    const hd = s.match(/^(#{1,6})\s+(.*)$/);
    if (hd) { lastH = (hd[1].length - 1) * 1000; ind = lastH; s = hd[2]; } else ind = (lastH >= 0 ? lastH + 1 : 0) + sp;
    s = cleanText(s.replace(/^([-*•+–]|\d+[.)])\s+/, '').replace(/^\[( |x|X)\]\s*/, '').replace(/\*\*/g, '')).trim();
    if (s) items.push({ ind, t: s });
  }
  if (!items.length) return null;
  const min = Math.min(...items.map(i => i.ind));
  const nodes = [];
  let stack = [];
  if (items.filter(i => i.ind === min).length > 1 || items[0].ind !== min) {
    const r = { id: uid(), p: null, t: cleanText(title) || 'Mein Thema' };
    nodes.push(r); stack = [{ ind: -1, id: r.id }];
  }
  for (const it of items.slice(0, MAX_NODES - 1)) {
    while (stack.length && stack[stack.length - 1].ind >= it.ind) stack.pop();
    const n = { id: uid(), p: stack.length ? stack[stack.length - 1].id : null, t: it.t };
    nodes.push(n);
    stack.push({ ind: it.ind, id: n.id });
  }
  return nodes;
}

// Überschriften und Listen aus dem Heft (oder nur einer Seite) werden zu Themen.
export function mapFromNotebook(nb, only = null) {
  const items = [];
  nb.pages.forEach((p, i) => {
    if (only !== null && i !== only) return;
    let base = 0;
    if (p.title) { items.push({ d: 1, t: p.title }); base = 1; }
    const boxes = p.items.filter(q => q.type === 'text' && q.text.trim()).sort((a, b) => Math.abs(a.frame.y - b.frame.y) > 8 ? a.frame.y - b.frame.y : a.frame.x - b.frame.x);
    let under = base;
    for (const it of boxes) for (const q of parasOf(it)) {
      const t = cleanText(paraText(q)).replace(/\s+/g, ' ').trim();
      if (!t) continue;
      if (q.h) {
        if (t === p.title) { under = 1; continue; }
        under = q.h === 1 ? 1 : Math.max(base, items.some(x => x.d === 1) ? 1 : 0) + 1;
        items.push({ d: under, t });
      } else if (q.l && under) items.push({ d: under + 1, t, li: true });
    }
  });
  if (!items.some(i => !i.li)) return null;
  // Sehr volle Hefte: lieber nur die Überschriften, sonst wird die Map unleserlich.
  let list = items.length > 90 ? items.filter(i => !i.li) : items;
  list = list.slice(0, 150);
  const tops = list.filter(i => i.d === 1);
  let root = nb.title;
  if (tops.length === 1 && list[0] === tops[0] && list.length > 1) { root = tops[0].t; list = list.slice(1).map(i => ({ ...i, d: i.d - 1 })); }
  const nodes = [{ id: uid(), p: null, t: cleanText(root) || 'Mein Heft' }];
  const at = [nodes[0]];
  for (const i of list) {
    const d = Math.min(i.d, at.length);
    const n = { id: uid(), p: at[d - 1].id, t: i.t };
    nodes.push(n);
    at.length = d; at.push(n);
  }
  return nodes;
}

export const mapText = m => m.nodes.map(n => n.t.replace(/\n/g, ' ')).join(' ');

// ---------- Baum ----------
export const rootOf = m => m.nodes.find(n => !n.p);
export const kidsOf = (m, id) => m.nodes.filter(n => n.p === id);
export function under(m, id) { const r = [], w = i => { for (const k of kidsOf(m, i)) { r.push(k); w(k.id); } }; w(id); return r; }

// ---------- Anordnung ----------
const STYLE = [
  { fs: 22, fw: 700, px: 22, py: 13, r: 16, max: 280 },
  { fs: 17, fw: 600, px: 15, py: 9, r: 12, max: 230 },
  { fs: 15, fw: 500, px: 12, py: 7, r: 10, max: 230 },
];
export const styleOf = d => STYLE[Math.min(d, 2)];
const HG = 46, VG = 13, OHG = 22, OVG = 50, LH = 1.28;
export const LINEH = LH;
const mctx = document.createElement('canvas').getContext('2d');
const cache = new Map();

function lay(t, d) {
  const key = Math.min(d, 2) + t;
  let r = cache.get(key);
  if (r) return r;
  const S = styleOf(d), lines = [];
  mctx.font = `${S.fw} ${S.fs}px ${FONT}`;
  const w = s => mctx.measureText(s).width;
  for (const para of t.split('\n')) {
    let line = '';
    for (let word of para.split(' ')) {
      const next = line ? line + ' ' + word : word;
      if (w(next) <= S.max) { line = next; continue; }
      if (line) lines.push(line);
      // Einzelnes Wort ist breiter als das Feld: hart umbrechen
      while (w(word) > S.max) {
        const ch = [...word];
        let i = 1;
        while (i < ch.length && w(ch.slice(0, i + 1).join('')) <= S.max) i++;
        lines.push(ch.slice(0, i).join(''));
        word = ch.slice(i).join('');
      }
      line = word;
    }
    lines.push(line);
  }
  r = { lines, w: Math.max(44, ...lines.map(w)) + 2 * S.px, h: lines.length * S.fs * LH + 2 * S.py };
  if (cache.size > 3000) cache.clear();
  cache.set(key, r);
  return r;
}

function lum(hex) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, n >> 8 & 255, n & 255].map(v => { v /= 255; return v <= 0.04 ? v / 12.9 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

// Rechnet Platz und Farbe jedes sichtbaren Themas aus. Hauptäste bekommen dabei eine feste Seite
// und Farbe, damit sie beim Weiterschreiben, Umsortieren und Löschen nicht plötzlich wechseln.
export function layoutMap(m) {
  const R = rootOf(m), pal = THEMES[m.theme].pal, box = new Map(), kidMap = new Map();
  for (const n of m.nodes) if (n.p) { if (!kidMap.has(n.p)) kidMap.set(n.p, []); kidMap.get(n.p).push(n); }
  const kids = n => n.f ? [] : kidMap.get(n.id) || [];
  const top = kids(R), used = new Array(8).fill(0);
  for (const k of top) if (k.k !== undefined) used[k.k]++;
  for (const k of top) if (k.k === undefined) { k.k = used.indexOf(Math.min(...used)); used[k.k]++; }
  const count = n => (kidMap.get(n.id) || []).reduce((a, k) => a + 1 + count(k), 0);
  const walk = (n, d, col, dir) => {
    const L = lay(n.t || ' ', d);
    box.set(n.id, { n, d, col, dir, w: L.w, h: L.h, lines: L.lines, x: 0, y: 0, all: (kidMap.get(n.id) || []).length, hidden: n.f ? count(n) : 0 });
    for (const k of kids(n)) walk(k, d + 1, k.c || (d === 0 ? pal[k.k] : col), dir);
  };
  walk(R, 0, null, 1);
  const b = n => box.get(n.id);
  const org = m.layout === 'org';
  const ext = n => {
    const q = b(n), c = kids(n);
    if (q.ext) return q.ext;
    const own = org ? q.w : q.h, gap = org ? OHG : VG;
    q.ext = c.length ? Math.max(own, c.reduce((a, k) => a + ext(k), 0) + gap * (c.length - 1)) : own;
    return q.ext;
  };
  const place = (parent, list, dir) => {
    const P = b(parent), gap = org ? OHG : VG;
    let at = (org ? P.x : P.y) - (list.reduce((a, k) => a + ext(k), 0) + gap * (list.length - 1)) / 2;
    for (const k of list) {
      const q = b(k), e = ext(k);
      q.dir = dir;
      if (org) { q.x = at + e / 2; q.y = P.y + P.h / 2 + OVG + q.h / 2; } else { q.y = at + e / 2; q.x = P.x + dir * (P.w / 2 + HG + q.w / 2); }
      at += e + gap;
      place(k, kids(k), dir);
    }
  };
  if (m.layout === 'mind') {
    const sum = { 1: 0, '-1': 0 };
    for (const k of top) if (k.s) sum[k.s] += ext(k) + VG;
    for (const k of top) if (!k.s) { k.s = sum[1] <= sum[-1] ? 1 : -1; sum[k.s] += ext(k) + VG; }
    place(R, top.filter(k => k.s === 1), 1);
    place(R, top.filter(k => k.s === -1), -1);
  } else place(R, top, 1);
  return { m, box, org, bounds: boundsOf(box, org) };
}

function boundsOf(box, org) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const q of box.values()) {
    const f = q.hidden ? 30 : 0;
    x0 = Math.min(x0, q.x - q.w / 2 - (!org && q.dir < 0 ? f : 0)); x1 = Math.max(x1, q.x + q.w / 2 + (!org && q.dir > 0 ? f : 0));
    y0 = Math.min(y0, q.y - q.h / 2); y1 = Math.max(y1, q.y + q.h / 2 + (org ? f : 0));
  }
  return { x: x0 - 8, y: y0 - 8, w: x1 - x0 + 16, h: y1 - y0 + 16 };
}

// ---------- Zeichnen ----------
const escX = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const r1 = v => Math.round(v * 10) / 10;

// off: verschobene Themen (beim Ziehen), id → [dx, dy]
export function edgesSVG(L, off = null) {
  let s = '';
  const pos = q => { const o = off?.get(q.n.id); return o ? { x: q.x + o[0], y: q.y + o[1] } : q; };
  for (const q of L.box.values()) {
    if (!q.n.p) continue;
    const P = L.box.get(q.n.p);
    if (!P) continue;
    const a = pos(P), b = pos(q);
    let d;
    if (L.org) {
      const y1 = a.y + P.h / 2 - 2, y2 = b.y - q.h / 2 + 1, my = (y1 + y2) / 2;
      d = `M${r1(a.x)} ${r1(y1)}C${r1(a.x)} ${r1(my)} ${r1(b.x)} ${r1(my)} ${r1(b.x)} ${r1(y2)}`;
    } else {
      const dir = b.x < a.x ? -1 : 1, x1 = a.x + dir * (P.w / 2 - 2), x2 = b.x - dir * (q.w / 2 - 1), mx = (x1 + x2) / 2;
      d = `M${r1(x1)} ${r1(a.y)}C${r1(mx)} ${r1(a.y)} ${r1(mx)} ${r1(b.y)} ${r1(x2)} ${r1(b.y)}`;
    }
    s += `<path d="${d}" fill="none" stroke="${q.col}" stroke-width="${q.d === 1 ? 4.5 : q.d === 2 ? 2.8 : 2}" stroke-linecap="round"/>`;
  }
  return s;
}

// Inhalt eines Themas, um (0, 0) gezeichnet.
export function nodeSVG(q, org, { hideText = false, foldBtn = false } = {}) {
  const S = styleOf(q.d), w = q.w, hh = q.h;
  const fill = q.d === 0 ? '#17332a' : q.d === 1 ? q.col : '#ffffff';
  const ink = q.d === 0 ? '#ffffff' : q.d === 1 ? (lum(q.col) > 0.42 ? '#1a1c24' : '#ffffff') : '#1a1c24';
  // Die Mitte hat einen weißen Rand: auf weißem Papier unsichtbar, auf dunklen Folien hebt er sie ab.
  let s = `<rect x="${r1(-w / 2)}" y="${r1(-hh / 2)}" width="${r1(w)}" height="${r1(hh)}" rx="${S.r}" fill="${fill}" stroke="${q.d === 0 ? '#ffffff' : q.col}" stroke-width="2"/>`;
  if (!hideText) {
    const lh = S.fs * LH, y0 = -(q.lines.length - 1) * lh / 2 + S.fs * 0.35;
    s += `<text font-family="Helvetica Neue,Helvetica,Arial,sans-serif" font-size="${S.fs}" font-weight="${S.fw}" fill="${ink}" text-anchor="middle">${q.lines.map((l, i) => `<tspan x="0" y="${r1(y0 + i * lh)}">${escX(l)}</tspan>`).join('')}</text>`;
  }
  if (q.all && (q.hidden || foldBtn)) {
    const x = org ? 0 : q.dir * (w / 2 + 16), y = org ? hh / 2 + 16 : 0;
    s += `<g class="mm-fold" transform="translate(${r1(x)} ${r1(y)})"><circle r="22" fill="#fff" fill-opacity="0"/><circle r="11.5" fill="#ffffff" stroke="${q.col || '#17332a'}" stroke-width="2"/><text y="4" font-family="Helvetica Neue,Helvetica,Arial,sans-serif" font-size="11.5" font-weight="700" fill="#1a1c24" text-anchor="middle">${q.hidden ? '+' + q.hidden : '−'}</text></g>`;
  }
  return s;
}

export function mapSVG(L, W, H) {
  const B = L.bounds;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r1(B.x)} ${r1(B.y)} ${r1(B.w)} ${r1(B.h)}"${W ? ` width="${W}" height="${H}"` : ''}>${edgesSVG(L)}${[...L.box.values()].map(q => `<g transform="translate(${r1(q.x)} ${r1(q.y)})">${nodeSVG(q, L.org)}</g>`).join('')}</svg>`;
}

// Bild mit durchsichtigem Hintergrund, damit das Papier darunter sichtbar bleibt.
export async function mapPNG(L) {
  const B = L.bounds;
  const k = Math.min(4, 2600 / Math.max(B.w, B.h), Math.sqrt(5e6 / (B.w * B.h)));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(B.w * k)); cv.height = Math.max(1, Math.round(B.h * k));
  const im = new Image();
  im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(mapSVG(L, cv.width, cv.height));
  await im.decode();
  cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
  const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
  cv.width = cv.height = 0;
  if (!blob) throw new Error('Mindmap-Bild ließ sich nicht erstellen');
  return blob;
}
