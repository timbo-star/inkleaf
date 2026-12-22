// Schreibt ein Heft als PDF. Striche, Papierlinien und Text bleiben Vektoren (scharf beim Zoomen),
// importierte PDF-Seiten werden als hochaufgelöstes Bild hinterlegt.
import { db } from './db.js';
import { renderPDFPage } from './pdfdocs.js';
import { widthAt, layoutText, drawTextBox, fontOf, LINE, GRID, FIRST } from './render.js';
import { BASE, paperShapes, isDark } from './papers.js';
import { hexToRGBA } from './model.js';
import { outlineOf } from './outline.js';
import { safeName } from './store.js';

const enc = new TextEncoder();
const n = v => (Math.round(v * 100) / 100).toString();

async function deflate(bytes) {
  if (typeof CompressionStream === 'undefined') return { bytes, filter: null };
  const cs = new CompressionStream('deflate');
  const out = new Response(new Blob([bytes]).stream().pipeThrough(cs)).arrayBuffer();
  return { bytes: new Uint8Array(await out), filter: '/FlateDecode' };
}

class Writer {
  constructor() { this.objs = []; }
  reserve() { this.objs.push(null); return this.objs.length; }
  set(id, dict, stream = null) { this.objs[id - 1] = { dict, stream }; }
  add(dict, stream = null) { const id = this.reserve(); this.set(id, dict, stream); return id; }
  build() {
    const parts = [];
    let len = 0;
    const push = b => { const u = typeof b === 'string' ? enc.encode(b) : b; parts.push(u); len += u.length; };
    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    const offs = [];
    this.objs.forEach((o, i) => {
      offs.push(len);
      push(`${i + 1} 0 obj\n`);
      if (o.stream) { push(o.dict.replace(/>>\s*$/, ` /Length ${o.stream.length} >>`) + '\nstream\n'); push(o.stream); push('\nendstream'); }
      else push(o.dict);
      push('\nendobj\n');
    });
    const xref = len;
    push(`xref\n0 ${this.objs.length + 1}\n0000000000 65535 f \n`);
    for (const o of offs) push(String(o).padStart(10, '0') + ' 00000 n \n');
    push(`trailer\n<< /Size ${this.objs.length + 1} /Root 1 0 R /Info ${this.info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  }
}

// WinAnsi (Standardschrift Helvetica): Latin-1 plus typografische Zeichen.
const WIN = { 0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f };
function winAnsi(s) {
  const out = [];
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if ((c >= 32 && c < 127) || (c >= 160 && c <= 255)) out.push(c);
    else if (WIN[c]) out.push(WIN[c]);
    else if (c === 9) out.push(32);
    else return null;
  }
  return out;
}
const hex = bytes => '<' + bytes.map(b => b.toString(16).padStart(2, '0')).join('') + '>';
const rgb = (col) => `${n(col.r)} ${n(col.g)} ${n(col.b)}`;

function pathOps(p, straight) {
  let s = `${n(p[0][0])} ${n(p[0][1])} m\n`;
  if (straight || p.length < 3) { for (let i = 1; i < p.length; i++) s += `${n(p[i][0])} ${n(p[i][1])} l\n`; return s; }
  let cur = p[0];
  for (let i = 1; i < p.length - 1; i++) {
    const c = p[i], e = [(p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2];
    s += quad(cur, c, e);
    cur = e;
  }
  const last = p[p.length - 1];
  return s + `${n(last[0])} ${n(last[1])} l\n`;
}
function quad(a, c, e) {
  const c1 = [a[0] + 2 / 3 * (c[0] - a[0]), a[1] + 2 / 3 * (c[1] - a[1])];
  const c2 = [e[0] + 2 / 3 * (c[0] - e[0]), e[1] + 2 / 3 * (c[1] - e[1])];
  return `${n(c1[0])} ${n(c1[1])} ${n(c2[0])} ${n(c2[1])} ${n(e[0])} ${n(e[1])} c\n`;
}
function circle(x, y, r) {
  const k = 0.5523 * r;
  return `${n(x + r)} ${n(y)} m ${n(x + r)} ${n(y + k)} ${n(x + k)} ${n(y + r)} ${n(x)} ${n(y + r)} c ${n(x - k)} ${n(y + r)} ${n(x - r)} ${n(y + k)} ${n(x - r)} ${n(y)} c ${n(x - r)} ${n(y - k)} ${n(x - k)} ${n(y - r)} ${n(x)} ${n(y - r)} c ${n(x + k)} ${n(y - r)} ${n(x + r)} ${n(y - k)} ${n(x + r)} ${n(y)} c f\n`;
}

function strokeOps(s, dark = false) {
  const p = s.points;
  if (!p.length) return '';
  let o = 'q\n';
  if (s.kind === 'marker') o += `/${dark ? 'GSn' : 'GSm'} gs ${rgb(s.color)} RG ${rgb(s.color)} rg 2 J 1 j\n`;
  else o += `${rgb(s.color)} RG ${rgb(s.color)} rg 1 J 1 j\n`;
  if (p.length === 1) o += circle(p[0][0], p[0][1], widthAt(s, 0) / 2);
  else if (!s.pressure || s.straight) o += `${n(s.width)} w\n` + pathOps(p, s.straight) + 'S\n';
  else {
    for (let i = 0; i < p.length - 1; i++) {
      const a = i === 0 ? p[0] : [(p[i - 1][0] + p[i][0]) / 2, (p[i - 1][1] + p[i][1]) / 2];
      const b = i === p.length - 2 ? p[i + 1] : [(p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2];
      o += `${n((widthAt(s, i) + widthAt(s, i + 1)) / 2)} w ${n(a[0])} ${n(a[1])} m\n`;
      o += (i === 0 ? `${n(b[0])} ${n(b[1])} l\n` : quad(a, p[i], b)) + 'S\n';
    }
  }
  return o + 'Q\n';
}

// Eine Textzeile. „Tz“ gleicht den kleinen Breitenunterschied zwischen Helvetica Neue (Bildschirm) und Helvetica (PDF) aus.
function textOp(t, x, y, size, { b = false, i = false, w = 0 } = {}, col = '0 0 0') {
  const code = winAnsi(t);
  if (!code?.length) return '';
  measure.font = fontOf(size, b, i).replace(/"Helvetica Neue", /, '');
  const own = measure.measureText(t).width;
  const tz = w && own ? Math.min(125, Math.max(80, w / own * 100)) : 100;
  return `BT /F${1 + (b ? 1 : 0) + (i ? 2 : 0)} ${n(size)} Tf ${n(tz)} Tz ${col} rg 1 0 0 -1 ${n(x)} ${n(y)} Tm ${hex(code)} Tj ET\n`;
}
function textOps(it) {
  const { x, y } = it.frame, base = rgb(it.color);
  let o = '';
  for (const ln of layoutText(it).lines) {
    if (ln.mark) o += textOp(ln.mark.t, x + ln.mark.x, y + ln.y, ln.size, { b: ln.mark.b }, base);
    for (const s of ln.segs) {
      const col = s.c ? rgb(hexToRGBA(s.c)) : base;
      o += textOp(s.t, x + s.x, y + ln.y, ln.size, s, col);
      for (const [on, dy] of [[s.u, 0.1], [s.s, -0.3]]) if (on) o += `${col} rg ${n(x + s.x)} ${n(y + ln.y + ln.size * dy)} ${n(s.w)} ${n(ln.size * 0.06)} re f\n`;
    }
  }
  return o;
}

function paperOps(paper, w, h) {
  if (!BASE.includes(paper)) {
    let s = 'q\n';
    for (const q of paperShapes(paper, w, h)) {
      const col = q.c.map(n).join(' ');
      if (q.k === 'r') s += `${col} rg ${n(q.x)} ${n(q.y)} ${n(q.w)} ${n(q.h)} re f\n`;
      else if (q.k === 'l') s += `${col} RG ${n(q.w)} w\n` + q.p.map(p => `${n(p[0])} ${n(p[1])} m ${n(p[2])} ${n(p[3])} l\n`).join('') + 'S\n';
      else s += textOp(q.t, q.x, q.y, q.s, { b: q.b }, col);
    }
    return s + 'Q\n';
  }
  let o = 'q\n';
  const line = (x0, y0, x1, y1) => `${n(x0)} ${n(y0)} m ${n(x1)} ${n(y1)} l\n`;
  if (paper === 'liniert' || paper === 'cornell') {
    o += '0.71 0.81 0.93 RG 0.6 w\n';
    const bottom = paper === 'cornell' ? h - 150 : h - 40;
    for (let y = FIRST; y < bottom; y += LINE) o += line(0, y, w, y);
    o += 'S\n0.95 0.65 0.65 RG\n';
    if (paper === 'liniert') o += line(62, 0, 62, h);
    else {
      const cue = Math.round(w * 0.3);
      o += '1 w\n' + line(0, FIRST - LINE, w, FIRST - LINE) + line(cue, FIRST - LINE, cue, h - 150) + line(0, h - 150, w, h - 150);
    }
    o += 'S\n';
  } else if (paper === 'kariert') {
    o += '0.78 0.85 0.95 RG 0.5 w\n';
    for (let x = (w % GRID) / 2; x < w; x += GRID) o += line(x, 0, x, h);
    for (let y = (h % GRID) / 2; y < h; y += GRID) o += line(0, y, w, y);
    o += 'S\n';
  } else if (paper === 'gepunktet') {
    o += '0.7 0.74 0.79 rg\n';
    for (let y = (h % GRID) / 2; y < h; y += GRID) for (let x = (w % GRID) / 2; x < w; x += GRID) o += circle(x, y, 0.8);
  }
  return o + 'Q\n';
}

async function jpegXObject(W, canvas) {
  const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.9));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return W.add(`<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode >>`, bytes);
}

async function rgbaXObject(W, canvas) {
  const { width: w, height: hgt } = canvas;
  const data = canvas.getContext('2d').getImageData(0, 0, w, hgt).data;
  const rgbB = new Uint8Array(w * hgt * 3), a = new Uint8Array(w * hgt);
  let opaque = true;
  for (let i = 0, j = 0, k = 0; i < data.length; i += 4, j += 3, k++) {
    const al = data[i + 3];
    // Farben stehen „vormultipliziert“ im Canvas nicht, aber halbtransparente Kanten brauchen keinen Ausgleich.
    rgbB[j] = data[i]; rgbB[j + 1] = data[i + 1]; rgbB[j + 2] = data[i + 2];
    a[k] = al;
    if (al !== 255) opaque = false;
  }
  let smask = '';
  if (!opaque) {
    const z = await deflate(a);
    const id = W.add(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${hgt} /ColorSpace /DeviceGray /BitsPerComponent 8 ${z.filter ? '/Filter ' + z.filter : ''} >>`, z.bytes);
    smask = `/SMask ${id} 0 R`;
  }
  const z = await deflate(rgbB);
  return W.add(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${hgt} /ColorSpace /DeviceRGB /BitsPerComponent 8 ${smask} ${z.filter ? '/Filter ' + z.filter : ''} >>`, z.bytes);
}

const measure = document.createElement('canvas').getContext('2d');

export async function exportPDF(nb, progress = () => {}) {
  const W = new Writer();
  const catalog = W.reserve(), pagesId = W.reserve();
  const fonts = ['Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique', 'Helvetica-BoldOblique'].map(f => W.add(`<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`));
  const gsm = W.add('<< /Type /ExtGState /BM /Multiply /CA 0.55 /ca 0.55 >>');
  const gsn = W.add('<< /Type /ExtGState /BM /Normal /CA 0.55 /ca 0.55 >>');
  const kids = [];
  const imageCache = {};

  for (let pi = 0; pi < nb.pages.length; pi++) {
    progress(pi + 1, nb.pages.length);
    const page = nb.pages[pi];
    const { w, h } = page.size;
    const xo = {};
    let ops = `1 0 0 -1 0 ${n(h)} cm\n`;

    if (page.pdf) {
      const cv = document.createElement('canvas');
      const scale = Math.min(2.5, 2600 / Math.max(w, h));
      try {
        await renderPDFPage(nb.id, page.pdf, cv, scale);
        xo.Ibg = await jpegXObject(W, cv);
        ops += `q ${n(w)} 0 0 ${n(-h)} 0 ${n(h)} cm /Ibg Do Q\n`;
      } catch (e) { console.warn(e); }
      cv.width = cv.height = 0;
    } else ops += paperOps(page.paper, w, h);

    let k = 0;
    for (const it of page.items) {
      if (it.type !== 'image') continue;
      if (!imageCache[it.file]) {
        const blob = await db.get('files', nb.id + '/' + it.file);
        if (!blob) continue;
        const bmp = await createImageBitmap(blob);
        const f = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(bmp.width * f); cv.height = Math.round(bmp.height * f);
        cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
        imageCache[it.file] = await rgbaXObject(W, cv);
      }
      const name = 'Im' + (k++);
      xo[name] = imageCache[it.file];
      const f = it.frame;
      ops += `q ${n(f.w)} 0 0 ${n(-f.h)} ${n(f.x)} ${n(f.y + f.h)} cm /${name} Do Q\n`;
    }

    for (const it of page.items) if (it.type === 'stroke' && it.kind === 'marker') ops += strokeOps(it, !page.pdf && isDark(page.paper));
    for (const it of page.items) if (it.type === 'stroke' && it.kind !== 'marker') ops += strokeOps(it);

    for (const it of page.items) {
      if (it.type !== 'text' || !it.text.trim()) continue;
      const lay = layoutText(it);
      if (lay.lines.every(ln => ln.segs.every(g => winAnsi(g.t)))) ops += textOps(it);
      else {
        // Zeichen außerhalb der Standardschrift (z. B. Formelzeichen, Emoji): als scharfes Bild einsetzen.
        const S = Math.min(4, Math.sqrt(8e6 / (it.frame.w * lay.height))), ww = it.frame.w + 4, hh = lay.height + 4;
        const cv = document.createElement('canvas');
        cv.width = Math.ceil(ww * S); cv.height = Math.ceil(hh * S);
        const c2 = cv.getContext('2d');
        c2.scale(S, S);
        drawTextBox(c2, { ...it, frame: { ...it.frame, x: 0, y: 0 } });
        const name = 'Im' + (k++);
        xo[name] = await rgbaXObject(W, cv);
        ops += `q ${n(cv.width / S)} 0 0 ${n(-cv.height / S)} ${n(it.frame.x)} ${n(it.frame.y + cv.height / S)} cm /${name} Do Q\n`;
        cv.width = cv.height = 0;
      }
    }

    const z = await deflate(enc.encode(ops));
    const content = W.add(`<< ${z.filter ? '/Filter ' + z.filter : ''} >>`, z.bytes);
    const xobj = Object.keys(xo).length ? `/XObject << ${Object.entries(xo).map(([k2, v]) => `/${k2} ${v} 0 R`).join(' ')} >>` : '';
    kids.push(W.add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${n(w)} ${n(h)}] /Contents ${content} 0 R /Resources << /Font << ${fonts.map((f, i) => `/F${i + 1} ${f} 0 R`).join(' ')} >> /ExtGState << /GSm ${gsm} 0 R /GSn ${gsn} 0 R >> ${xobj} >> >>`));
  }

  // Inhaltsverzeichnis: erscheint im PDF als anklickbare Gliederung
  const toc = outlineOf(nb);
  let outl = '';
  if (toc.length) {
    const root = W.reserve(), ids = toc.map(() => W.reserve());
    toc.forEach((e, i) => W.set(ids[i], `<< /Title ${hex([0xfe, 0xff, ...utf16(e.title)])} /Parent ${root} 0 R /Dest [${kids[e.page]} 0 R /Fit]${i ? ` /Prev ${ids[i - 1]} 0 R` : ''}${i < ids.length - 1 ? ` /Next ${ids[i + 1]} 0 R` : ''} >>`));
    W.set(root, `<< /Type /Outlines /First ${ids[0]} 0 R /Last ${ids[ids.length - 1]} 0 R /Count ${ids.length} >>`);
    outl = ` /Outlines ${root} 0 R`;
  }
  W.set(catalog, `<< /Type /Catalog /Pages ${pagesId} 0 R${outl} >>`);
  W.set(pagesId, `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`);
  W.info = W.add(`<< /Title ${hex([0xfe, 0xff, ...utf16(nb.title)])} /Creator (Inkleaf) /Producer (Inkleaf Web) >>`);
  const blob = W.build();
  return new File([blob], safeName(nb.title) + '.pdf', { type: 'application/pdf' });
}

function utf16(s) {
  const out = [];
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); out.push(c >> 8, c & 255); }
  return out;
}
