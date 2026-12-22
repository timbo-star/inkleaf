// Formeln ohne Oberfläche: Aufbau, Satz (SVG/PNG) und Einlesen von LaTeX.
// Aufbau: { color, lines: [Reihe, …] }. Eine Reihe ist eine Liste von Bausteinen:
//   { c: 'x', u? }                    Zeichen (u: gerade statt kursiv, für Einheiten und Chemie)
//   { k: 'fn', s: 'sin' }             Funktionsname
//   { k: 'frac', a, b }  { k: 'sqrt', a }  { k: 'root', n, a }
//   { k: 'scr', p|null, b|null }      hoch und tief, gehört zum Baustein davor
//   { k: 'big', s: '∑∏∫' oder 'lim', lo|null, hi|null }
//   { k: 'par', l, r, a }  { k: 'acc', t: 'vec|bar|hat|dot', a }
//   { k: 'mat', rows, cols, br, cells }  { k: 'arr', s: '→|⇌', a, b }
// a, b, n, p, lo, hi und jede Zelle sind wieder Reihen. Am Heft hängt die Formel als Bild mit dem Zusatzfeld „formula“.

const FF = '"Times New Roman", Times, serif';
const FFX = 'Times New Roman,Times,serif';
export const BASE = 28;
const SC = [1, 1, 0.7, 0.55];
export const MAX_PARTS = 800, MAX_DEPTH = 10, MAX_LINES = 20;
export const FUNCS = ['sin', 'cos', 'tan', 'log', 'ln', 'lg', 'exp', 'min', 'max', 'arcsin', 'arccos', 'arctan', 'det', 'ggT', 'kgV'];
const BIG = ['∑', '∏', '∫', 'lim'], ACC = ['vec', 'bar', 'hat', 'dot'], ARR = ['→', '⇌'];
const OPEN = ['(', '[', '{', '|', ''], CLOSE = [')', ']', '}', '|', ''];

const KEYS = { frac: ['a', 'b'], sqrt: ['a'], root: ['n', 'a'], scr: ['p', 'b'], big: ['lo', 'hi'], par: ['a'], acc: ['a'], arr: ['a', 'b'] };
// Alle Unterreihen eines Bausteins in Lesereihenfolge
export const slotsOf = n => (n.k === 'mat' ? n.cells : (KEYS[n.k] || []).map(k => n[k])).filter(Array.isArray);

// ---------- Prüfen ----------
const okChar = c => typeof c === 'string' && [...c].length === 1 && !/[\u0000-\u001f\u007f\ud800-\udfff\ufffe\uffff]/.test(c.replace(/[\ud800-\udbff][\udc00-\udfff]/g, ''));
export function cleanFormula(f) {
  if (!f || !Array.isArray(f.lines)) return null;
  let left = MAX_PARTS;
  const row = (r, d) => {
    const out = [];
    if (!Array.isArray(r) || d > MAX_DEPTH) return out;
    for (const n of r) {
      if (!n || typeof n !== 'object' || left <= 0) continue;
      const q = node(n, d);
      if (q) { left--; out.push(q); }
    }
    return out;
  };
  const opt = (r, d) => (Array.isArray(r) ? row(r, d) : null);
  const node = (n, d) => {
    if (n.c !== undefined) return okChar(n.c) ? { c: n.c, ...(n.u === true ? { u: true } : {}) } : null;
    const e = d + 1;
    switch (n.k) {
      case 'fn': return FUNCS.includes(n.s) ? { k: 'fn', s: n.s } : null;
      case 'frac': return { k: 'frac', a: row(n.a, e), b: row(n.b, e) };
      case 'sqrt': return { k: 'sqrt', a: row(n.a, e) };
      case 'root': return { k: 'root', n: row(n.n, e), a: row(n.a, e) };
      case 'scr': { const p = opt(n.p, e), b = opt(n.b, e); return p || b ? { k: 'scr', p, b } : null; }
      case 'big': return BIG.includes(n.s) ? { k: 'big', s: n.s, lo: opt(n.lo, e), hi: opt(n.hi, e) } : null;
      case 'par': return OPEN.includes(n.l) && CLOSE.includes(n.r) ? { k: 'par', l: n.l, r: n.r, a: row(n.a, e) } : null;
      case 'acc': return ACC.includes(n.t) ? { k: 'acc', t: n.t, a: row(n.a, e) } : null;
      case 'arr': return ARR.includes(n.s) ? { k: 'arr', s: n.s, a: row(n.a, e), b: row(n.b, e) } : null;
      case 'mat': {
        const R = n.rows | 0, C = n.cols | 0;
        if (R < 1 || C < 1 || R > 8 || C > 8 || !Array.isArray(n.cells) || !OPEN.includes(n.br)) return null;
        return { k: 'mat', rows: R, cols: C, br: n.br, cells: Array.from({ length: R * C }, (_, i) => row(n.cells[i], e)) };
      }
    }
    return null;
  };
  const lines = f.lines.slice(0, MAX_LINES).map(l => row(l, 0));
  if (!lines.length) return null;
  return { color: /^#[0-9a-f]{6}$/i.test(f.color || '') ? f.color : '#1a1c24', lines };
}
export const isEmpty = f => f.lines.every(l => !l.length);
export function countParts(f) {
  let n = 0;
  const w = r => { for (const q of r) { n++; slotsOf(q).forEach(w); } };
  f.lines.forEach(w);
  return n;
}
export const depthOf = r => r.reduce((m, q) => Math.max(m, ...slotsOf(q).map(s => 1 + depthOf(s))), 0);

// Lesbarer Text für die Suche
export function formulaText(f) {
  const R = r => r.map(N).join('');
  const N = n => {
    if (n.c) return n.c;
    switch (n.k) {
      case 'fn': return n.s;
      case 'frac': return `(${R(n.a)})/(${R(n.b)})`;
      case 'sqrt': case 'root': return `√(${R(n.a)})`;
      case 'scr': return (n.b ? R(n.b) : '') + (n.p ? '^' + R(n.p) : '');
      case 'big': return n.s + ' ';
      case 'par': return n.l + R(n.a) + n.r;
      case 'acc': return R(n.a);
      case 'arr': return ' ' + n.s + ' ';
      case 'mat': return n.cells.map(R).join(' ');
    }
    return '';
  };
  return f.lines.map(R).join(' ');
}

// ---------- Satz ----------
const ctx = document.createElement('canvas').getContext('2d');
const gc = new Map();
function glyph(s, it) {
  const key = (it ? 'i' : 'n') + s;
  let g = gc.get(key);
  if (!g) {
    ctx.font = `${it ? 'italic ' : ''}100px ${FF}`;
    const m = ctx.measureText(s);
    g = { w: m.width / 100, r: Math.max(m.width, m.actualBoundingBoxRight || 0) / 100, l: Math.max(0, m.actualBoundingBoxLeft || 0) / 100, up: (m.actualBoundingBoxAscent ?? 70) / 100, dn: (m.actualBoundingBoxDescent ?? 20) / 100 };
    gc.set(key, g);
  }
  return g;
}
const AX = 0.255, RULE = 0.05; // Höhe der Mittelachse und Strichstärke, je Schriftgröße
const REL = '=<>≤≥≠≈~∼≡∝→⇒⇔↦⇌∈∉⊂⊆∥⊥', BIN = '+−±·×:÷∪∩∖∧∨∘*';
const isLetter = c => /^\p{L}$/u.test(c);
const isDigit = c => /^\d$/.test(c);
const down = lv => Math.min(3, lv < 1 ? 1 : lv + 1), script = lv => Math.min(3, Math.max(2, lv + 1));
const r2 = v => Math.round(v * 100) / 100;

const box = (w, a, d) => ({ w, a, d, prims: [], kids: [] });
const put = (B, kid, x, y) => { B.kids.push({ box: kid, x, y }); return kid; };
const line = (d, sw, fill = false) => ({ d, sw, fill });

function setRow(row, lv) {
  const fs = BASE * SC[lv], B = box(0, 0.7 * fs, 0.21 * fs);
  B.row = row; B.fs = fs;
  if (!row.length) {
    B.empty = true; B.w = 0.62 * fs; B.xs = [B.w / 2];
    return B;
  }
  let x = 0, prev = null, pb = null;
  B.xs = [0];
  row.forEach((n, i) => {
    let gap = 0, after = 0, b;
    const next = row[i + 1];
    if (n.k === 'scr') b = setScript(n, lv, prev, pb, fs);
    else b = setNode(n, lv, fs);
    const sp = lv < 2 ? 1 : 0.35;
    if (n.c && REL.includes(n.c)) { if (i) gap = 0.27 * fs * sp; if (next) after = gap || 0.2 * fs * sp; if (B.eq === undefined && '=<>≤≥≈≠'.includes(n.c)) B.eq = x + gap; }
    else if (n.k === 'arr') { if (i) gap = 0.2 * fs; if (next) after = 0.2 * fs; }
    else if (n.c && BIN.includes(n.c)) {
      const sign = !prev || (prev.c && (REL + BIN + ',;').includes(prev.c)) || prev.k === 'big' || prev.k === 'arr'; // Vorzeichen: kein Abstand
      if (!sign && next) { gap = after = 0.2 * fs * sp; }
    } else if (n.c === ';' || (n.c === ',' && !(prev?.c && isDigit(prev.c) && next?.c && isDigit(next.c)))) after = next ? 0.17 * fs : 0;
    else if (n.k === 'fn') { if (prev && !(prev.c && (REL + BIN).includes(prev.c))) gap = 0.14 * fs; if (next && next.k !== 'par' && next.k !== 'scr') after = 0.14 * fs; }
    else if (n.k === 'big') { if (prev) gap = 0.12 * fs; if (next) after = 0.14 * fs; }
    else if (n.k === 'scr' && prev?.k === 'fn' && next && next.k !== 'par') after = 0.14 * fs;
    x += gap;
    put(B, b, x, 0);
    x += b.w + after;
    B.xs.push(x - after / 2);
    B.a = Math.max(B.a, b.a); B.d = Math.max(B.d, b.d);
    prev = n; pb = b;
  });
  B.w = x;
  return B;
}

function text(s, fs, it) {
  const g = glyph(s, it), B = box(Math.max(g.w, it ? g.r : g.w) * fs, 0.7 * fs, 0.21 * fs);
  B.prims.push({ t: s, x: 0, y: 0, fs, it });
  return B;
}

function setScript(n, lv, prev, pb, fs) {
  const s = script(lv), B = box(0, 0, 0);
  const tall = pb && (pb.a > 0.8 * fs || pb.d > 0.35 * fs);
  let up = tall ? Math.max(0.42 * fs, pb.a - 0.36 * fs) : 0.4 * fs, dn = tall ? Math.max(0.2 * fs, pb.d - 0.02 * fs) : 0.19 * fs;
  const p = n.p && setRow(n.p, s), b = n.b && setRow(n.b, s);
  if (p) up = Math.max(up, p.d + 0.26 * fs);
  if (b) dn = Math.max(dn, b.a - 0.42 * fs);
  if (p && b) { const g = up - p.d - (b.a - dn); if (g < 0.1 * fs) dn += 0.1 * fs - g; }
  const dx = 0.03 * fs;
  if (p) { put(B, p, dx, -up); B.w = Math.max(B.w, p.w + dx); B.a = Math.max(B.a, up + p.a); }
  if (b) { put(B, b, dx, dn); B.w = Math.max(B.w, b.w + dx); B.d = Math.max(B.d, dn + b.d); }
  B.w += 0.04 * fs;
  return B;
}

// Klammern. h: halbe Höhe um die Mittelachse. Klein nimmt das Schriftzeichen, groß wird gezeichnet.
function delim(ch, h, fs) {
  const ax = AX * fs, t = RULE * fs, y0 = -ax - h, y1 = -ax + h;
  if (!ch) return box(0.06 * fs, 0, 0);
  if (h <= 0.56 * fs && ch !== '|') { const b = text(ch, fs, false); return b; }
  const w = ch === '|' ? 0.26 * fs : Math.min(0.3 * fs + h * 0.1, 0.55 * fs), B = box(w, h + ax, h - ax);
  const L = 0.07 * fs, R = w - 0.05 * fs, P = (x, y) => `${r2(x)} ${r2(y)}`;
  const flip = ch === ')' || ch === ']' || ch === '}';
  const X = x => (flip ? w - x : x);
  if (ch === '|') B.prims.push(line(`M${P(w / 2, y0)}L${P(w / 2, y1)}`, t));
  else if (ch === '[' || ch === ']') B.prims.push(line(`M${P(X(R), y0 + t / 2)}L${P(X(L + t), y0 + t / 2)}L${P(X(L + t), y1 - t / 2)}L${P(X(R), y1 - t / 2)}`, t * 1.1));
  else if (ch === '(' || ch === ')') {
    const q = h * 0.55, thick = 0.085 * fs, m = -ax;
    B.prims.push(line(`M${P(X(R), y0)}C${P(X(L), y0 + q * 0.7)} ${P(X(L - thick * 0.2), m - q * 0.5)} ${P(X(L - thick * 0.2), m)}C${P(X(L - thick * 0.2), m + q * 0.5)} ${P(X(L), y1 - q * 0.7)} ${P(X(R), y1)}C${P(X(L + thick * 1.4), y1 - q * 0.75)} ${P(X(L + thick), m + q * 0.5)} ${P(X(L + thick), m)}C${P(X(L + thick), m - q * 0.5)} ${P(X(L + thick * 1.4), y0 + q * 0.75)} ${P(X(R), y0)}Z`, 0, true));
  } else {
    const c = (L + R) / 2, m = -ax, k = Math.min(0.28 * fs, h * 0.4);
    B.prims.push(line(`M${P(X(R), y0 + t / 2)}C${P(X(c), y0 + t / 2)} ${P(X(c), y0 + k * 0.4)} ${P(X(c), y0 + k)}L${P(X(c), m - k)}C${P(X(c), m - k * 0.4)} ${P(X(c - 0.02 * fs), m)} ${P(X(L - 0.03 * fs), m)}C${P(X(c - 0.02 * fs), m)} ${P(X(c), m + k * 0.4)} ${P(X(c), m + k)}L${P(X(c), y1 - k)}C${P(X(c), y1 - k * 0.4)} ${P(X(c), y1 - t / 2)} ${P(X(R), y1 - t / 2)}`, t * 1.25));
  }
  return B;
}

function setNode(n, lv, fs) {
  const ax = AX * fs, t = RULE * fs;
  if (n.c !== undefined) {
    if (n.c === ' ') return box(0.28 * fs, 0.7 * fs, 0.21 * fs);
    return text(n.c, fs, isLetter(n.c) && !n.u && !/[ℕℤℚℝℂΑ-Ω]/u.test(n.c));
  }
  switch (n.k) {
    case 'fn': return text(n.s, fs, false);
    case 'frac': {
      const a = setRow(n.a, down(lv)), b = setRow(n.b, down(lv)), g = (lv < 1 ? 0.14 : 0.09) * fs, m = 0.07 * fs;
      const w = Math.max(a.w, b.w) + 0.2 * fs, up = ax + t / 2 + g + a.d, dn = -ax + t / 2 + g + b.a;
      const B = box(w + 2 * m, up + a.a, dn + b.d);
      put(B, a, m + (w - a.w) / 2, -up); put(B, b, m + (w - b.w) / 2, dn);
      B.prims.push(line(`M${r2(m)} ${r2(-ax)}H${r2(m + w)}`, t));
      return B;
    }
    case 'sqrt': case 'root': {
      const a = setRow(n.a, lv), top = a.a + 0.13 * fs, bot = Math.max(a.d, 0.12 * fs), sw = 0.5 * fs, h = top + bot;
      const q = n.k === 'root' && setRow(n.n, 3), off = q ? Math.max(0, q.w - 0.24 * fs) : 0;
      const B = box(off + sw + a.w + 0.1 * fs, top + t, bot), x = off, y = bot - Math.min(0.42 * fs, h * 0.45);
      put(B, a, x + sw + 0.03 * fs, 0);
      B.prims.push(line(`M${r2(x + 0.03 * fs)} ${r2(y + 0.05 * fs)}L${r2(x + 0.12 * fs)} ${r2(y)}`, t), line(`M${r2(x + 0.12 * fs)} ${r2(y)}L${r2(x + 0.26 * fs)} ${r2(bot - 0.03 * fs)}`, t * 1.9), line(`M${r2(x + 0.26 * fs)} ${r2(bot - 0.03 * fs)}L${r2(x + 0.47 * fs)} ${r2(-top)}H${r2(B.w - 0.04 * fs)}`, t));
      if (q) { const qy = y - 0.1 * fs - q.d; put(B, q, Math.max(0, off - q.w + 0.24 * fs), qy); B.a = Math.max(B.a, -qy + q.a); }
      return B;
    }
    case 'par': {
      const a = setRow(n.a, lv), h = Math.max(a.a - ax, a.d + ax, 0.5 * fs) + (a.a > 0.85 * fs || a.d > 0.4 * fs ? 0.06 * fs : 0);
      const l = delim(n.l, h, fs), r = delim(n.r, h, fs), B = box(l.w + a.w + r.w, Math.max(a.a, l.a, r.a), Math.max(a.d, l.d, r.d));
      put(B, l, 0, 0); put(B, a, l.w, 0); put(B, r, l.w + a.w, 0);
      return B;
    }
    case 'acc': {
      const a = setRow(n.a, lv), y = -(a.a + 0.08 * fs), B = box(a.w + 0.05 * fs, a.a + 0.3 * fs, a.d), w = Math.max(a.w, 0.4 * fs), x0 = (a.w - w) / 2 + 0.03 * fs, x1 = (a.w + w) / 2;
      put(B, a, 0, 0);
      const one = n.a.length === 1 && n.a[0].c && !/[bdfhklt\p{Lu}]/u.test(n.a[0].c) ? 0.2 * fs : 0, yy = y + one - 0.03 * fs; // Kleinbuchstaben: Zeichen tiefer setzen
      if (n.t === 'bar') B.prims.push(line(`M${r2(x0)} ${r2(yy)}H${r2(x1)}`, t));
      else if (n.t === 'dot') B.prims.push(line(`M${r2(a.w / 2)} ${r2(yy)}h.01`, 0.13 * fs));
      else if (n.t === 'hat') B.prims.push(line(`M${r2(a.w / 2 - 0.17 * fs)} ${r2(yy)}L${r2(a.w / 2 + 0.03 * fs)} ${r2(yy - 0.14 * fs)}L${r2(a.w / 2 + 0.2 * fs)} ${r2(yy)}`, t));
      else B.prims.push(line(`M${r2(x0)} ${r2(yy - 0.05 * fs)}H${r2(x1)}M${r2(x1 - 0.12 * fs)} ${r2(yy - 0.14 * fs)}L${r2(x1)} ${r2(yy - 0.05 * fs)}L${r2(x1 - 0.12 * fs)} ${r2(yy + 0.04 * fs)}`, t));
      return B;
    }
    case 'arr': {
      const s = script(lv), a = setRow(n.a, s), b = setRow(n.b, s), w = Math.max(1.5 * fs, (n.a.length ? a.w : 0) + 0.7 * fs, (n.b.length ? b.w : 0) + 0.7 * fs);
      const two = n.s === '⇌', g = two ? 0.09 * fs : 0, ya = ax + g + 0.16 * fs + a.d, yb = -ax + g + 0.16 * fs + b.a, B = box(w, Math.max(0.7 * fs, ya + a.a), Math.max(0.21 * fs, yb + b.d));
      a.soft = b.soft = true; // leere Felder am Pfeil sind freiwillig
      put(B, a, (w - a.w) / 2, -ya); put(B, b, (w - b.w) / 2, yb);
      const y = -ax - g, z = -ax + g, k = 0.13 * fs, x1 = w - 0.03 * fs, x0 = 0.03 * fs;
      B.prims.push(line(two ? `M${r2(x0)} ${r2(y)}H${r2(x1)}L${r2(x1 - k * 1.2)} ${r2(y - k)}M${r2(x1)} ${r2(z)}H${r2(x0)}L${r2(x0 + k * 1.2)} ${r2(z + k)}` : `M${r2(x0)} ${r2(y)}H${r2(x1)}M${r2(x1 - k * 1.2)} ${r2(y - k)}L${r2(x1)} ${r2(y)}L${r2(x1 - k * 1.2)} ${r2(y + k)}`, t));
      return B;
    }
    case 'big': {
      const lo = n.lo && setRow(n.lo, script(lv)), hi = n.hi && setRow(n.hi, script(lv));
      if (n.s === '∫') {
        const S = fs * (lv < 1 ? 1.75 : 1.25), g = glyph('∫', false), h = (g.up + g.dn) * S / 2, B = box(g.r * S, h + ax, h - ax);
        B.prims.push({ t: '∫', x: g.l * S, y: -ax + (g.up - g.dn) * S / 2, fs: S, it: false });
        const x = (g.l + g.r) * S + 0.04 * fs;
        B.w = x;
        if (hi) { const y = Math.max(h + ax - 0.35 * fs, 0); put(B, hi, x, -y); B.w = Math.max(B.w, x + hi.w); B.a = Math.max(B.a, y + hi.a); }
        if (lo) { const y = h - ax + 0.05 * fs; put(B, lo, x - 0.1 * fs, y); B.w = Math.max(B.w, x - 0.1 * fs + lo.w); B.d = Math.max(B.d, y + lo.d); }
        return B;
      }
      const lim = n.s === 'lim', S = lim ? fs : fs * (lv < 1 ? 1.45 : 1.1), g = glyph(n.s, false);
      const sw = lim ? g.w * S : (g.l + g.r) * S, h = lim ? 0 : (g.up + g.dn) * S / 2, a = lim ? 0.7 * fs : h + ax, d = lim ? 0.05 * fs : h - ax;
      const w = Math.max(sw, lo?.w || 0, hi?.w || 0), B = box(w, a, d);
      B.prims.push({ t: n.s, x: (w - sw) / 2 + (lim ? 0 : g.l * S), y: lim ? 0 : -ax + (g.up - g.dn) * S / 2, fs: S, it: false });
      if (hi) { const y = a + 0.12 * fs + hi.d; put(B, hi, (w - hi.w) / 2, -y); B.a = y + hi.a; }
      if (lo) { const y = d + 0.1 * fs + lo.a; put(B, lo, (w - lo.w) / 2, y); B.d = y + lo.d; }
      return B;
    }
    case 'mat': {
      const c = n.cells.map(q => setRow(q, Math.max(1, lv))), left = n.br === '{', W = [], A = [], D = [];
      c.forEach((q, i) => { const r = Math.floor(i / n.cols), k = i % n.cols; W[k] = Math.max(W[k] || 0, q.w); A[r] = Math.max(A[r] || 0, q.a); D[r] = Math.max(D[r] || 0, q.d); });
      const gx = (left ? 0.5 : 0.75) * fs, gy = 0.24 * fs, H = A.reduce((s, v, i) => s + v + D[i], 0) + gy * (n.rows - 1), h = H / 2 + 0.05 * fs;
      const close = { '(': ')', '[': ']', '|': '|', '{': '', '': '' }[n.br], l = delim(n.br, h, fs), r = delim(close, h, fs), pad = n.br ? 0.08 * fs : 0;
      const inner = W.reduce((s, v) => s + v, 0) + gx * (n.cols - 1), B = box(l.w + r.w + inner + 2 * pad, h + ax, h - ax);
      put(B, l, 0, 0); put(B, r, l.w + inner + 2 * pad, 0);
      let y = -ax - H / 2;
      for (let i = 0; i < n.rows; i++) {
        y += A[i];
        let x = l.w + pad;
        for (let k = 0; k < n.cols; k++) { const q = c[i * n.cols + k]; put(B, q, left ? x : x + (W[k] - q.w) / 2, y); x += W[k] + gx; }
        y += D[i] + gy;
      }
      return B;
    }
  }
  return box(0, 0, 0);
}

// Setzt die ganze Formel. Ergebnis: Zeichenteile, alle Reihen mit Schreibmarken-Positionen und die Außenmaße.
export function layoutFormula(f) {
  const prims = [], slots = [], L = f.lines.map(l => setRow(l, 0));
  const eq = Math.max(0, ...L.map(b => b.eq || 0));
  const walk = (b, x, y) => {
    for (const p of b.prims) prims.push(p.t ? { ...p, x: x + p.x, y: y + p.y } : { ...p, dx: x, dy: y });
    if (b.row) slots.push({ row: b.row, x, y, w: b.w, a: b.a, d: b.d, fs: b.fs, xs: b.xs.map(v => x + v), empty: !!b.empty, soft: !!b.soft });
    for (const k of b.kids) walk(k.box, x + k.x, y + k.y);
  };
  let y = 0, x1 = 0;
  L.forEach((b, i) => {
    if (i) y += 0.42 * BASE + b.a;
    const x = L.length > 1 && b.eq !== undefined ? eq - b.eq : 0; // Gleichheitszeichen stehen untereinander
    walk(b, x, y);
    x1 = Math.max(x1, x + b.w);
    y += b.d;
  });
  const x0 = Math.min(0, ...slots.map(s => s.x));
  return { prims, slots, color: f.color, bounds: { x: x0 - 5, y: -L[0].a - 4, w: x1 - x0 + 10, h: y + L[0].a + 8 } };
}

const escX = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function primsSVG(L) {
  return L.prims.map(p => (p.t
    ? `<text x="${r2(p.x)}" y="${r2(p.y)}" font-size="${r2(p.fs)}"${p.it ? ' font-style="italic"' : ''}>${escX(p.t)}</text>`
    : `<path transform="translate(${r2(p.dx)} ${r2(p.dy)})" d="${p.d}"${p.fill ? '' : ` fill="none" stroke="${L.color}" stroke-width="${r2(p.sw)}" stroke-linecap="round" stroke-linejoin="round"`}/>`)).join('');
}
// slots: leere Felder als Kästchen zeigen (Vorschau auf den Tasten)
export function formulaSVG(L, { W = 0, H = 0, slots = false } = {}) {
  const B = L.bounds;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r2(B.x)} ${r2(B.y)} ${r2(B.w)} ${r2(B.h)}"${W ? ` width="${W}" height="${H}"` : ''}><g font-family="${FFX}" fill="${L.color}">${primsSVG(L)}</g>${slots ? slotsSVG(L) : ''}</svg>`;
}
export const slotsSVG = L => L.slots.filter(s => s.empty && !s.soft).map(s => `<rect class="fx-slot" x="${r2(s.x + 0.06 * s.fs)}" y="${r2(s.y - 0.66 * s.fs)}" width="${r2(s.w - 0.12 * s.fs)}" height="${r2(0.8 * s.fs)}" rx="${r2(0.1 * s.fs)}"/>`).join('');

export async function formulaPNG(L) {
  const B = L.bounds, k = Math.min(7, 2600 / Math.max(B.w, B.h), Math.sqrt(5e6 / (B.w * B.h)));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(B.w * k)); cv.height = Math.max(1, Math.round(B.h * k));
  const im = new Image();
  im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(formulaSVG(L, { W: cv.width, H: cv.height }));
  await im.decode();
  cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
  const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
  cv.width = cv.height = 0;
  if (!blob) throw new Error('Formel-Bild ließ sich nicht erstellen');
  return blob;
}

// ---------- LaTeX lesen ----------
const SYM = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  cdot: '·', times: '×', div: '÷', pm: '±', mp: '∓', ast: '*', circ: '∘', le: '≤', leq: '≤', leqslant: '≤', ge: '≥', geq: '≥', geqslant: '≥', ne: '≠', neq: '≠', approx: '≈', sim: '∼', equiv: '≡', propto: '∝', infty: '∞', partial: '∂', nabla: '∇',
  to: '→', rightarrow: '→', longrightarrow: '→', leftarrow: '←', Rightarrow: '⇒', implies: '⇒', Leftrightarrow: '⇔', iff: '⇔', leftrightarrow: '↔', mapsto: '↦', rightleftharpoons: '⇌', in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', cup: '∪', cap: '∩', emptyset: '∅', varnothing: '∅', setminus: '∖', forall: '∀', exists: '∃', neg: '¬', land: '∧', wedge: '∧', lor: '∨', vee: '∨', parallel: '∥', perp: '⊥', angle: '∠', degree: '°', prime: '′', ldots: '…', dots: '…', cdots: '…', hbar: 'ℏ', ell: 'ℓ', langle: '⟨', rangle: '⟩', mid: '|', vert: '|', lbrace: '{', rbrace: '}',
};
const SKIP = new Set(['displaystyle', 'textstyle', 'limits', 'nolimits', 'big', 'Big', 'bigg', 'Bigg', 'bigl', 'bigr', 'Bigl', 'Bigr', 'label', 'nonumber', '!']);
const SPACE = new Set([',', ';', ':', ' ', 'quad', 'qquad', 'thinspace']);
const upright = s => [...s].filter(okChar).map(c => ({ c, ...(isLetter(c) ? { u: true } : {}) }));

// Chemie: „2 H2O“, „Fe^{3+}“, „->“
export function parseChem(s) {
  const out = [], sub = d => { const p = out[out.length - 1]; if (p?.k === 'scr') p.b = [...(p.b || []), { c: d }]; else out.push({ k: 'scr', p: null, b: [{ c: d }] }); };
  s = s.replace(/<=>|<->/g, '⇌').replace(/->/g, '→');
  for (let i = 0; i < s.length; i++) {
    const c = s[i], p = out[out.length - 1];
    if (c === ' ') continue;
    if (c === '^' || c === '_') {
      let t = s[++i] || '';
      if (t === '{') { const e = s.indexOf('}', i); t = s.slice(i + 1, e < 0 ? s.length : e); i = e < 0 ? s.length : e; }
      const r = upright(t.replace(/-/g, '−')), q = p?.k === 'scr' ? p : (out.push({ k: 'scr', p: null, b: null }), out[out.length - 1]);
      q[c === '^' ? 'p' : 'b'] = r;
    } else if (isDigit(c) && s[i - 1] !== ' ' && p && ((p.c && isLetter(p.c)) || p.c === ')' || (p.k === 'scr' && p.b))) sub(c);
    else if (c === '→' || c === '⇌') out.push({ k: 'arr', s: c, a: [], b: [] });
    else if (okChar(c)) out.push({ c: c === '-' ? '−' : c, ...(isLetter(c) ? { u: true } : {}) });
  }
  return out;
}

// Liest den üblichen Schulteil von LaTeX. Unbekannte Befehle erscheinen als Text, es geht nichts verloren.
export function parseLatex(src) {
  const T = (String(src).slice(0, 6000).replace(/\$/g, '').replace(/\\[[\]()]/g, ' ').match(/\\[a-zA-Z]+|\\[^a-zA-Z]|[^\\]/gsu) || []);
  let i = 0;
  const ws = () => { while (/^\s$/.test(T[i] || '')) i++; };
  const raw = () => { // Inhalt einer Gruppe als reiner Text
    ws();
    if (T[i] !== '{') return T[i++] || '';
    let d = 0, s = '';
    for (; i < T.length; i++) { if (T[i] === '{' && d++ === 0) continue; if (T[i] === '}' && --d === 0) { i++; break; } s += T[i]; }
    return s;
  };
  const arg = () => {
    ws();
    if (T[i] === '{') { i++; const r = row(t => t === '}'); i++; return r; }
    const out = [];
    if (i < T.length) one(out);
    return out;
  };
  const row = stop => {
    const out = [];
    while (i < T.length && !stop(T[i])) one(out);
    return out;
  };
  const group = (l, r, close, out) => {
    // Zu jeder offenen Klammer die passende suchen; fehlt sie, bleibt es ein einzelnes Zeichen.
    let d = 0, j = i, b = 0;
    const open = T[i - 1];
    for (; j < T.length; j++) { if (T[j] === '{') b++; else if (T[j] === '}') { if (--b < 0) break; } else if (b === 0) { if (T[j] === '\\\\' || T[j] === '&') break; if (T[j] === open) d++; else if (T[j] === close && d-- === 0) { const a = row(() => i >= j); i = j + 1; out.push({ k: 'par', l, r, a }); return; } } }
    out.push({ c: l });
  };
  const one = out => {
    const t = T[i++];
    if (/^\s$/.test(t)) return;
    const last = out[out.length - 1];
    if (t === '^' || t === '_') {
      const a = arg(), key = t === '^' ? 'p' : 'b';
      if (last?.k === 'big') { last[t === '^' ? 'hi' : 'lo'] = a; return; }
      if (last?.k === 'scr' && !last[key]) last[key] = a; else out.push({ k: 'scr', p: null, b: null, [key]: a });
      return;
    }
    if (t === '{') { out.push(...row(q => q === '}')); i++; return; }
    if (t === '}' || t === '&' || t === '\\\\') return;
    if (t === '(') return group('(', ')', ')', out);
    if (t === '[') return group('[', ']', ']', out);
    if (t === '\\{') return group('{', '}', '\\}', out);
    if (t[0] !== '\\') { const c = { '-': '−', '*': '·', "'": '′' }[t] || t; if (okChar(c)) out.push({ c }); return; }
    const n = t.slice(1);
    if (SPACE.has(n)) { out.push({ c: ' ' }); return; }
    if (SKIP.has(n)) return;
    if (SYM[n]) { out.push({ c: SYM[n] }); return; }
    if (FUNCS.includes(n)) { out.push({ k: 'fn', s: n }); return; }
    switch (n) {
      case 'frac': case 'dfrac': case 'tfrac': { const a = arg(), b = arg(); out.push({ k: 'frac', a, b }); return; }
      case 'sqrt': {
        ws();
        if (T[i] === '[') { i++; const q = row(x => x === ']'); i++; out.push({ k: 'root', n: q, a: arg() }); } else out.push({ k: 'sqrt', a: arg() });
        return;
      }
      case 'sum': case 'prod': case 'int': case 'lim': out.push({ k: 'big', s: { sum: '∑', prod: '∏', int: '∫', lim: 'lim' }[n], lo: null, hi: null }); return;
      case 'vec': case 'overrightarrow': out.push({ k: 'acc', t: 'vec', a: arg() }); return;
      case 'bar': case 'overline': out.push({ k: 'acc', t: 'bar', a: arg() }); return;
      case 'hat': case 'widehat': out.push({ k: 'acc', t: 'hat', a: arg() }); return;
      case 'dot': out.push({ k: 'acc', t: 'dot', a: arg() }); return;
      case 'text': case 'mathrm': case 'operatorname': case 'textrm': case 'mathbf': case 'textbf': out.push(...upright(raw())); return;
      case 'mathbb': out.push(...[...raw()].map(c => ({ c: { N: 'ℕ', Z: 'ℤ', Q: 'ℚ', R: 'ℝ', C: 'ℂ' }[c] || c })).filter(q => okChar(q.c))); return;
      case 'ce': out.push(...parseChem(raw())); return;
      case 'xrightarrow': out.push({ k: 'arr', s: '→', a: arg(), b: [] }); return;
      case 'left': {
        ws();
        const D = { '(': '(', '[': '[', '\\{': '{', '|': '|', '.': '', '\\lbrace': '{', '\\vert': '|' }, l = D[T[i++]] ?? '(';
        const a = row(x => x === '\\right');
        i++; ws();
        const E = { ')': ')', ']': ']', '\\}': '}', '|': '|', '.': '', '\\rbrace': '}', '\\vert': '|' }, r = E[T[i++]] ?? ')';
        out.push({ k: 'par', l, r, a });
        return;
      }
      case 'right': i++; return;
      case 'begin': {
        const env = raw();
        if (env === 'array') raw();
        const rows = [[[]]];
        while (i < T.length && T[i] !== '\\end') {
          if (T[i] === '\\\\') { i++; rows.push([[]]); } else if (T[i] === '&') { i++; rows[rows.length - 1].push([]); } else one(rows[rows.length - 1][rows[rows.length - 1].length - 1]);
        }
        i++; raw();
        if (rows.length > 1 && rows[rows.length - 1].every(c => !c.length)) rows.pop();
        if (/^(align|aligned|gather|equation|split)/.test(env)) { rows.forEach((r, k) => { if (k) out.push({ nl: true }); out.push(...r.flat()); }); return; }
        const R = Math.min(8, rows.length), C = Math.min(8, Math.max(...rows.map(r => r.length)));
        out.push({ k: 'mat', rows: R, cols: C, br: { pmatrix: '(', bmatrix: '[', vmatrix: '|', cases: '{' }[env] ?? '', cells: Array.from({ length: R * C }, (_, q) => rows[Math.floor(q / C)][q % C] || []) });
        return;
      }
    }
    if (n.length === 1 && okChar(n)) out.push({ c: n }); else out.push(...upright(n));
  };
  const lines = [[]];
  while (i < T.length) {
    if (T[i] === '\\\\') { i++; lines.push([]); continue; }
    const r = [];
    one(r);
    for (const q of r) if (q.nl) lines.push([]); else {
      // hoch und tief gehören zum Baustein davor, der schon in der Zeile steht
      const L = lines[lines.length - 1], p = L[L.length - 1];
      if (q.k === 'scr' && p?.k === 'big') { if (q.p) p.hi = q.p; if (q.b) p.lo = q.b; }
      else if (q.k === 'scr' && p?.k === 'scr' && ((q.p && !p.p) || (q.b && !p.b))) { p.p ||= q.p; p.b ||= q.b; }
      else L.push(q);
    }
  }
  const f = cleanFormula({ lines: lines.filter((l, k) => l.length || k === 0) });
  return f && !isEmpty(f) ? f.lines : null;
}

// ---------- Fertige Formeln ----------
export const FORMULAS = [
  { name: 'Mathe', list: [
    ['Mitternachtsformel', 'x_{1,2}=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}'], ['pq-Formel', 'x_{1,2}=-\\frac{p}{2}\\pm\\sqrt{\\left(\\frac{p}{2}\\right)^2-q}'],
    ['Satz des Pythagoras', 'a^2+b^2=c^2'], ['1. binomische Formel', '(a+b)^2=a^2+2ab+b^2'], ['2. binomische Formel', '(a-b)^2=a^2-2ab+b^2'], ['3. binomische Formel', '(a+b)(a-b)=a^2-b^2'],
    ['Gerade', 'y=mx+b'], ['Steigung', 'm=\\frac{y_2-y_1}{x_2-x_1}'], ['Kreisfläche', 'A=\\pi r^2'], ['Kugelvolumen', 'V=\\frac{4}{3}\\pi r^3'], ['Prozentwert', 'W=\\frac{G\\cdot p}{100}'], ['Zinseszins', 'K_n=K_0\\cdot\\left(1+\\frac{p}{100}\\right)^n'],
    ['Sinus im Dreieck', '\\sin(\\alpha)=\\frac{\\text{Gegenkathete}}{\\text{Hypotenuse}}'], ['Kosinussatz', 'c^2=a^2+b^2-2ab\\cos(\\gamma)'], ['Ableitung', "f'(x)=\\lim_{h\\to 0}\\frac{f(x+h)-f(x)}{h}"], ['Integral', '\\int_a^b f(x)\\,dx=F(b)-F(a)'],
    ['Gleichungssystem', '\\begin{cases}2x+y=5\\\\x-y=1\\end{cases}'], ['Vektor', '\\vec{a}=\\begin{pmatrix}a_1\\\\a_2\\\\a_3\\end{pmatrix}'], ['Binomialverteilung', 'P(X=k)=\\begin{pmatrix}n\\\\k\\end{pmatrix}\\cdot p^k\\cdot(1-p)^{n-k}'], ['Summe', '\\sum_{k=1}^{n}k=\\frac{n(n+1)}{2}'],
  ] },
  { name: 'Physik', list: [
    ['Geschwindigkeit', 'v=\\frac{s}{t}'], ['Kraft', 'F=m\\cdot a'], ['Bewegungsenergie', 'E_{\\text{kin}}=\\frac{1}{2}mv^2'], ['Lageenergie', 'E_{\\text{pot}}=m\\cdot g\\cdot h'], ['Dichte', '\\rho=\\frac{m}{V}'], ['Ohmsches Gesetz', 'R=\\frac{U}{I}'], ['Leistung', 'P=U\\cdot I'], ['Masse und Energie', 'E=mc^2'],
  ] },
  { name: 'Chemie', list: [
    ['Wasser', '\\ce{2 H2 + O2 -> 2 H2O}'], ['Photosynthese', '\\ce{6 CO2 + 6 H2O -> C6H12O6 + 6 O2}'], ['Verbrennung von Methan', '\\ce{CH4 + 2 O2 -> CO2 + 2 H2O}'], ['Neutralisation', '\\ce{HCl + NaOH -> NaCl + H2O}'], ['Säure in Wasser', '\\ce{HCl + H2O <=> H3O^{+} + Cl^{-}}'], ['Stoffmenge', 'n=\\frac{m}{M}'],
  ] },
];
