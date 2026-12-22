// Zeichnet Papier, Striche und Text. Gleiche Maße und Farben wie der Mac-Renderer (Zeichnen.swift).
import { css } from './model.js';
import { parasOf, HSIZE, LIST } from './richtext.js';
import { BASE, paperShapes, isDark } from './papers.js';

export const LINE = 25.5, GRID = 14.17, FIRST = 90;
export const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';

const rgb3 = c => `rgb(${c.map(v => Math.round(v * 255)).join(',')})`;

export function drawPaper(ctx, paper, w, h, boost = 1) {
  if (!BASE.includes(paper)) { drawShapes(ctx, paperShapes(paper, w, h), boost); return; }
  ctx.save();
  ctx.lineWidth = 0.6 * boost;
  if (paper === 'liniert' || paper === 'cornell') {
    ctx.strokeStyle = 'rgba(133,173,224,0.6)';
    ctx.beginPath();
    const bottom = paper === 'cornell' ? h - 150 : h - 40;
    for (let y = FIRST; y < bottom; y += LINE) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(230,92,92,0.55)';
    ctx.beginPath();
    if (paper === 'liniert') { ctx.moveTo(62, 0); ctx.lineTo(62, h); }
    else {
      ctx.lineWidth = boost;
      const cue = Math.round(w * 0.3);
      ctx.moveTo(0, FIRST - LINE); ctx.lineTo(w, FIRST - LINE);
      ctx.moveTo(cue, FIRST - LINE); ctx.lineTo(cue, h - 150);
      ctx.moveTo(0, h - 150); ctx.lineTo(w, h - 150);
    }
    ctx.stroke();
  } else if (paper === 'kariert') {
    ctx.strokeStyle = 'rgba(133,173,224,0.45)';
    ctx.lineWidth = 0.5 * boost;
    ctx.beginPath();
    for (let x = (w % GRID) / 2; x < w; x += GRID) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
    for (let y = (h % GRID) / 2; y < h; y += GRID) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
    ctx.stroke();
  } else if (paper === 'gepunktet') {
    ctx.fillStyle = 'rgba(115,133,158,0.55)';
    const r = 0.8 * boost;
    for (let y = (h % GRID) / 2; y < h; y += GRID) {
      for (let x = (w % GRID) / 2; x < w; x += GRID) { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); }
    }
  }
  ctx.restore();
}

function drawShapes(ctx, shapes, boost) {
  ctx.save();
  for (const s of shapes) {
    ctx.fillStyle = ctx.strokeStyle = rgb3(s.c);
    if (s.k === 'r') ctx.fillRect(s.x, s.y, s.w, s.h);
    else if (s.k === 'l') {
      ctx.lineWidth = s.w * boost;
      ctx.beginPath();
      for (const [a, b, c, d] of s.p) { ctx.moveTo(a, b); ctx.lineTo(c, d); }
      ctx.stroke();
    } else { ctx.font = fontOf(s.s, s.b); ctx.fillText(s.t, s.x, s.y); }
  }
  ctx.restore();
}

// Breite an Punkt i: mit Druck dicker/dünner, sonst gleichmäßig.
export const widthAt = (s, i) => s.pressure ? s.width * (0.35 + 1.1 * s.pressure[i]) : s.width;

export function drawStroke(ctx, s, dark = false) {
  const p = s.points;
  if (!p.length) return;
  ctx.save();
  ctx.lineJoin = 'round';
  if (s.kind === 'marker') {
    ctx.lineCap = 'square';
    ctx.globalCompositeOperation = dark ? 'source-over' : 'multiply';
    ctx.strokeStyle = css(s.color, 0.55);
  } else {
    ctx.lineCap = 'round';
    ctx.strokeStyle = css(s.color);
    ctx.fillStyle = css(s.color);
  }
  if (p.length === 1) {
    const w = widthAt(s, 0);
    ctx.beginPath(); ctx.arc(p[0][0], p[0][1], w / 2, 0, 7); ctx.fillStyle = ctx.strokeStyle; ctx.fill();
  } else if (!s.pressure || s.straight) {
    ctx.lineWidth = s.width;
    ctx.beginPath();
    tracePath(ctx, p, s.straight);
    ctx.stroke();
  } else {
    // Druckempfindlich: geglättete Teilstücke mit eigener Breite.
    for (let i = 0; i < p.length - 1; i++) {
      const a = i === 0 ? p[0] : mid(p[i - 1], p[i]);
      const b = i === p.length - 2 ? p[i + 1] : mid(p[i], p[i + 1]);
      ctx.lineWidth = (widthAt(s, i) + widthAt(s, i + 1)) / 2;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      if (i === 0) ctx.lineTo(b[0], b[1]);
      else ctx.quadraticCurveTo(p[i][0], p[i][1], b[0], b[1]);
      ctx.stroke();
    }
  }
  ctx.restore();
}

const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

export function tracePath(ctx, p, straight) {
  ctx.moveTo(p[0][0], p[0][1]);
  if (straight || p.length < 3) { for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]); return; }
  for (let i = 1; i < p.length - 1; i++) {
    const m = mid(p[i], p[i + 1]);
    ctx.quadraticCurveTo(p[i][0], p[i][1], m[0], m[1]);
  }
  ctx.lineTo(p[p.length - 1][0], p[p.length - 1][1]);
}

// Textmarker zuerst, damit die Schrift darüber liegt (wie am Mac).
export function drawInk(ctx, items, area, dark = false) {
  for (const it of items) if (it.type === 'stroke' && it.kind === 'marker' && hits(it, area)) drawStroke(ctx, it, dark);
  for (const it of items) if (it.type === 'stroke' && it.kind !== 'marker' && hits(it, area)) drawStroke(ctx, it);
}

function hits(it, area) {
  if (!area) return true;
  const p = it.points;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of p) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  const m = it.width;
  return !(x1 + m < area.x || y1 + m < area.y || x0 - m > area.x + area.w || y0 - m > area.y + area.h);
}

export const lineHeight = size => size * 1.25;
export const fontOf = (size, b, i) => `${i ? 'italic ' : ''}${b ? '700 ' : ''}${size}px ${FONT}`;

// Bricht ein Textfeld genauso um wie der Bildschirm. Ergebnis:
// { height, lines: [{ y (Grundlinie), size, mark: { t, x } | null, segs: [{ t, x, w, b, i, u, s, c }] }] }, alles relativ zum Feld.
const ruler = document.createElement('canvas').getContext('2d');
export function layoutText(it) {
  const W = it.frame.w, lines = [];
  let y = 0, no = 0;
  for (const p of parasOf(it)) {
    const size = it.size * HSIZE[p.h || 0], lh = lineHeight(size);
    no = p.l === 'ol' ? no + 1 : 0;
    const pad = p.l ? LIST[p.l].pad * size : 0, room = Math.max(size, W - pad);
    const runs = p.r.map(x => ({ ...x, b: !!(x.b || p.h) }));
    const text = runs.map(x => x.t).join('');
    const pieces = (s, e) => {
      const out = [];
      let at = 0;
      for (const x of runs) {
        const a = Math.max(s, at), b = Math.min(e, at + x.t.length);
        if (b > a) out.push({ x, t: x.t.slice(a - at, b - at) });
        at += x.t.length;
      }
      return out;
    };
    const width = (s, e) => pieces(s, e).reduce((n, q) => { ruler.font = fontOf(size, q.x.b, q.x.i); return n + ruler.measureText(q.t).width; }, 0);
    // in Wörter zerlegen (auch nach einem Bindestrich darf umgebrochen werden)
    const ranges = [];
    let ls = 0, lw = 0;
    for (const m of text.matchAll(/\s+|\S+?(?:-(?=\p{L})|(?=\s|$))/gu)) {
      const s = m.index, e = s + m[0].length, w = width(s, e);
      if (/^\s/.test(m[0])) { lw += w; continue; }
      if (lw + w > room + 0.01 && s > ls) { ranges.push([ls, s]); ls = s; lw = 0; }
      if (w > room) {
        // sehr langes Wort: zeichenweise umbrechen
        let k = s, kw = 0;
        for (const ch of m[0]) {
          const cw = width(k, k + ch.length);
          if (kw + cw > room && k > ls) { ranges.push([ls, k]); ls = k; kw = 0; }
          kw += cw; k += ch.length;
        }
        lw = kw;
      } else lw += w;
    }
    ranges.push([ls, text.length]);
    ranges.forEach(([s, e], n) => {
      while (e > s && /\s/.test(text[e - 1])) e--;
      const total = width(s, e);
      let x = pad + (p.a === 'c' ? Math.max(0, (room - total) / 2) : p.a === 'r' ? Math.max(0, room - total) : 0);
      const segs = pieces(s, e).map(q => {
        ruler.font = fontOf(size, q.x.b, q.x.i);
        const g = { t: q.t, x, w: ruler.measureText(q.t).width, b: q.x.b, i: !!q.x.i, u: !!q.x.u, s: !!q.x.s, c: q.x.c || null };
        x += g.w;
        return g;
      });
      let mark = null;
      if (p.l && !n) {
        const t = p.l === 'ul' ? '•' : no + '.';
        ruler.font = fontOf(size, !!p.h);
        mark = { t, x: Math.max(0, LIST[p.l].mark * size - ruler.measureText(t).width), b: !!p.h };
      }
      lines.push({ y: y + size * 0.95, size, mark, segs });
      y += lh;
    });
  }
  return { height: y, lines };
}

export function drawTextBox(ctx, t) {
  ctx.save();
  ctx.textBaseline = 'alphabetic';
  const { x, y } = t.frame, base = css(t.color);
  for (const ln of layoutText(t).lines) {
    if (ln.mark) { ctx.font = fontOf(ln.size, ln.mark.b); ctx.fillStyle = base; ctx.fillText(ln.mark.t, x + ln.mark.x, y + ln.y); }
    for (const s of ln.segs) {
      ctx.font = fontOf(ln.size, s.b, s.i);
      ctx.fillStyle = s.c || base;
      ctx.fillText(s.t, x + s.x, y + ln.y);
      if (s.u) ctx.fillRect(x + s.x, y + ln.y + ln.size * 0.1, s.w, ln.size * 0.06);
      if (s.s) ctx.fillRect(x + s.x, y + ln.y - ln.size * 0.3, s.w, ln.size * 0.06);
    }
  }
  ctx.restore();
}

// Ganze Seite in ein Canvas zeichnen (Vorschaubilder, Export).
// bg: fertig gezeichneter PDF-Hintergrund (Canvas/Bild) oder null.
export function renderPage(ctx, page, scale, { bg = null, images = {}, text = true, tapes = true, boost = 1 } = {}) {
  const { w, h } = page.size;
  ctx.save();
  ctx.scale(scale, scale);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  if (bg) ctx.drawImage(bg, 0, 0, w, h);
  else drawPaper(ctx, page.paper, w, h, boost);
  for (const it of page.items) if (it.type === 'image' && images[it.file]) ctx.drawImage(images[it.file], it.frame.x, it.frame.y, it.frame.w, it.frame.h);
  drawInk(ctx, page.items, null, !bg && isDark(page.paper));
  if (text) for (const it of page.items) if (it.type === 'text') drawTextBox(ctx, it);
  if (tapes) for (const it of page.items) if (it.type === 'tape') drawTape(ctx, it);
  ctx.restore();
}

// Abdeckband in Vorschaubildern: deckend, mit feinen Streifen.
export function drawTape(ctx, t) {
  const { x, y, w, h } = t.frame;
  ctx.save();
  ctx.fillStyle = css(t.color);
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x, y, w, h, 3) : ctx.rect(x, y, w, h);
  ctx.fill();
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3;
  for (let k = -h; k < w; k += 9) { ctx.beginPath(); ctx.moveTo(x + k, y + h); ctx.lineTo(x + k + h, y); ctx.stroke(); }
  ctx.restore();
}
