// Zeichnet Papier, Striche und Text. Gleiche Maße und Farben wie der Mac-Renderer (Zeichnen.swift).
import { css } from './model.js';

export const LINE = 25.5, GRID = 14.17, FIRST = 90;
export const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';

export function drawPaper(ctx, paper, w, h, boost = 1) {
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

// Breite an Punkt i: mit Druck dicker/dünner, sonst gleichmäßig.
export const widthAt = (s, i) => s.pressure ? s.width * (0.35 + 1.1 * s.pressure[i]) : s.width;

export function drawStroke(ctx, s) {
  const p = s.points;
  if (!p.length) return;
  ctx.save();
  ctx.lineJoin = 'round';
  if (s.kind === 'marker') {
    ctx.lineCap = 'square';
    ctx.globalCompositeOperation = 'multiply';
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
export function drawInk(ctx, items, area) {
  for (const it of items) if (it.type === 'stroke' && it.kind === 'marker' && hits(it, area)) drawStroke(ctx, it);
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

// Zeilen eines Textfelds umbrechen (für Export und Vorschau).
export function wrapText(ctx, text, maxW) {
  const out = [];
  for (const para of text.split('\n')) {
    if (!para) { out.push(''); continue; }
    let line = '';
    for (const word of para.split(/(\s+)/)) {
      const test = line + word;
      if (ctx.measureText(test).width <= maxW || !line) {
        if (ctx.measureText(test).width > maxW && !line) {
          // sehr langes Wort: zeichenweise umbrechen
          let part = '';
          for (const ch of word) {
            if (ctx.measureText(part + ch).width > maxW && part) { out.push(part); part = ''; }
            part += ch;
          }
          line = part;
        } else line = test;
      } else { out.push(line.trimEnd()); line = word.trimStart(); }
    }
    out.push(line);
  }
  return out;
}

export const lineHeight = size => size * 1.25;

export function drawTextBox(ctx, t) {
  ctx.save();
  ctx.font = `${t.size}px ${FONT}`;
  ctx.fillStyle = css(t.color);
  ctx.textBaseline = 'alphabetic';
  const lh = lineHeight(t.size);
  wrapText(ctx, t.text, t.frame.w).forEach((ln, i) => ctx.fillText(ln, t.frame.x, t.frame.y + i * lh + t.size * 0.95));
  ctx.restore();
}

// Ganze Seite in ein Canvas zeichnen (Vorschaubilder, Export).
// bg: fertig gezeichneter PDF-Hintergrund (Canvas/Bild) oder null.
export function renderPage(ctx, page, scale, { bg = null, images = {}, text = true, boost = 1 } = {}) {
  const { w, h } = page.size;
  ctx.save();
  ctx.scale(scale, scale);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  if (bg) ctx.drawImage(bg, 0, 0, w, h);
  else drawPaper(ctx, page.paper, w, h, boost);
  for (const it of page.items) if (it.type === 'image' && images[it.file]) ctx.drawImage(images[it.file], it.frame.x, it.frame.y, it.frame.w, it.frame.h);
  drawInk(ctx, page.items);
  if (text) for (const it of page.items) if (it.type === 'text') drawTextBox(ctx, it);
  for (const it of page.items) if (it.type === 'tape') drawTape(ctx, it);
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
