// Papiere und Folien-Designs. Die fünf Grundpapiere zeichnen render.js und pdfexport.js wie die Mac-App.
// Alles Weitere steht hier als einfache Formen, die Bildschirm und PDF gleich zeichnen:
//   { k: 'l', c: Farbe, w: Breite, p: [[x0,y0,x1,y1], …] }  Linien
//   { k: 'r', c, x, y, w, h }                               gefüllte Fläche
//   { k: 't', c, x, y, s: Größe, b: fett, t: Text }         Beschriftung
const BLUE = [0.71, 0.81, 0.93], RED = [0.95, 0.65, 0.65], GREY = [0.62, 0.67, 0.72], TXT = [0.36, 0.42, 0.48];
const LINE = 25.5, FIRST = 90;

export const BASE = ['blanko', 'liniert', 'kariert', 'gepunktet', 'cornell'];
export const MORE_PAPERS = [
  { id: 'noten', name: 'Noten' },
  { id: 'vokabeln', name: 'Vokabeln' },
  { id: 'todo', name: 'To-do' },
  { id: 'woche', name: 'Wochenplan' },
  { id: 'millimeter', name: 'Millimeter' },
];
export const DESIGNS = [
  { id: 'folie-hell', name: 'Hell' },
  { id: 'folie-blatt', name: 'Blattgrün', dark: true },
  { id: 'folie-nacht', name: 'Dunkel', dark: true },
  { id: 'folie-korall', name: 'Korall' },
  { id: 'folie-sand', name: 'Sand' },
];
export const isDark = paper => paper === 'folie-blatt' || paper === 'folie-nacht';
export const isDesign = paper => String(paper).startsWith('folie-');

export function paperShapes(paper, w, h) {
  const out = [];
  const lines = (c, wd, p) => out.push({ k: 'l', c, w: wd, p });
  const rect = (c, x, y, ww, hh) => out.push({ k: 'r', c, x, y, w: ww, h: hh });
  const text = (t, x, y, s, b = false, c = TXT) => out.push({ k: 't', t, x, y, s, b, c });
  const range = (a, b, st, f) => { const r = []; for (let v = a; v <= b + 0.001; v += st) r.push(f(v)); return r; };
  switch (paper) {
    case 'noten': {
      const p = [];
      for (let y = 78; y + 28 < h - 36; y += 66) for (let i = 0; i < 5; i++) p.push([40, y + i * 7, w - 40, y + i * 7]);
      lines(GREY, 0.7, p);
      break;
    }
    case 'vokabeln':
      lines(BLUE, 0.6, range(FIRST, h - 40, LINE, y => [0, y, w, y]));
      lines(RED, 1, [[w / 2, FIRST - LINE, w / 2, h - 40], [0, FIRST - LINE, w, FIRST - LINE]]);
      text('Vokabel', 40, FIRST - LINE - 9, 13, true);
      text('Übersetzung', w / 2 + 16, FIRST - LINE - 9, 13, true);
      break;
    case 'todo': {
      text('To-do', 44, 62, 24, true);
      const b = [];
      const row = 30;
      for (let y = 104; y < h - 40; y += row) b.push([44, y - 14, 58, y - 14], [58, y - 14, 58, y], [58, y, 44, y], [44, y, 44, y - 14]);
      lines(GREY, 1, b);
      lines(BLUE, 0.6, range(104, h - 41, row, y => [70, y + 2, w - 40, y + 2]));
      break;
    }
    case 'woche': {
      const days = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
      text('Wochenplan', 36, 50, 22, true);
      const x0 = 36, y0 = 68, W = w - 72, H = h - 68 - 34;
      const wide = w > h;
      const n = 7, st = (wide ? W : H) / n;
      const g = [[x0, y0, x0 + W, y0], [x0 + W, y0, x0 + W, y0 + H], [x0 + W, y0 + H, x0, y0 + H], [x0, y0 + H, x0, y0]];
      for (let i = 1; i < n; i++) g.push(wide ? [x0 + i * st, y0, x0 + i * st, y0 + H] : [x0, y0 + i * st, x0 + W, y0 + i * st]);
      lines(GREY, 0.8, g);
      const s = wide ? Math.min(12, st / 7) : 12;
      days.forEach((d, i) => wide ? text(d, x0 + i * st + 7, y0 + 17, s, true) : text(d, x0 + 8, y0 + i * st + 17, s, true));
      break;
    }
    case 'millimeter': {
      const mm = 72 / 25.4;
      const grid = (st, skip) => {
        const p = [];
        for (let i = 0; i * st * mm < w; i++) if (!skip || i * st % skip) p.push([i * st * mm, 0, i * st * mm, h]);
        for (let i = 0; i * st * mm < h; i++) if (!skip || i * st % skip) p.push([0, i * st * mm, w, i * st * mm]);
        return p;
      };
      lines([0.97, 0.86, 0.78], 0.25, grid(1, 5));
      lines([0.95, 0.76, 0.64], 0.45, grid(5, 10));
      lines([0.92, 0.64, 0.5], 0.8, grid(10, 0));
      break;
    }
    case 'folie-hell':
      rect([0.12, 0.44, 0.33], 0, h - 10, w, 10);
      break;
    case 'folie-blatt':
      rect([0.09, 0.29, 0.216], 0, 0, w, h);
      rect([0.29, 0.7, 0.545], 0, 0, 12, h);
      break;
    case 'folie-nacht':
      rect([0.075, 0.09, 0.12], 0, 0, w, h);
      rect([0.91, 0.333, 0.24], 0, h - 6, w * 0.28, 6);
      break;
    case 'folie-korall':
      rect([0.91, 0.333, 0.24], 0, 0, w, 14);
      break;
    case 'folie-sand':
      rect([0.984, 0.953, 0.894], 0, 0, w, h);
      rect([0.82, 0.66, 0.42], w * 0.0625, h - 34, w * 0.1, 4);
      break;
  }
  return out;
}

// ---------- Seitenformate und Folien-Vorlagen ----------
export const FORMATS = [
  { id: 'hoch', name: 'Hochformat', w: 595.28, h: 841.89 },
  { id: 'quer', name: 'Querformat', w: 841.89, h: 595.28 },
  { id: 'folie', name: 'Folie 16:9', w: 960, h: 540 },
];
export const formatOf = s => FORMATS.find(f => Math.abs(f.w - s.w) < 2 && Math.abs(f.h - s.h) < 2)?.id || '';

export const LAYOUTS = [
  { id: 'titel', name: 'Titelfolie', svg: '<path d="M7 11h10" stroke-width="2.6"/><path d="M8.5 15h7"/>' },
  { id: 'inhalt', name: 'Titel und Inhalt', svg: '<path d="M4.5 8.5h9" stroke-width="2.4"/><path d="M5 12h.1M7.5 12h11M5 15h.1M7.5 15h9"/>' },
  { id: 'zwei', name: 'Zwei Spalten', svg: '<path d="M4.5 8.5h9" stroke-width="2.4"/><path d="M4.5 12h6M4.5 15h6M13.5 12h6M13.5 15h6"/>' },
  { id: 'nurtitel', name: 'Nur Titel', svg: '<path d="M4.5 8.5h9" stroke-width="2.4"/>' },
  { id: 'leer', name: 'Leer', svg: '' },
];
// Liefert die Textfelder einer Vorlage: { frame, size, h, l, a, ph } – Maße gelten für 960 × 540 und werden angepasst.
export function layoutBoxes(id, size) {
  const kx = size.w / 960, k = Math.min(kx, size.h / 540);
  const box = (x, y, w, s, ph, extra = {}) => ({ frame: { x: x * kx, y: y * (size.h / 540), w: w * kx, h: s * k * 1.25 }, size: Math.round(s * k * 10) / 10, ph, ...extra });
  const title = box(60, 40, 840, 25, 'Titel', { h: 1 });
  return {
    titel: [box(90, 190, 780, 35, 'Titel', { h: 1, a: 'c' }), box(90, 280, 780, 24, 'Untertitel oder dein Name', { a: 'c' })],
    inhalt: [title, box(60, 125, 840, 24, 'Stichpunkte', { l: 'ul' })],
    zwei: [title, box(60, 125, 400, 22, 'Links', { l: 'ul' }), box(500, 125, 400, 22, 'Rechts', { l: 'ul' })],
    nurtitel: [title],
    leer: [],
  }[id] || [];
}
