// Das Formel-Fenster: große Tasten, die Formel erscheint sofort fertig gesetzt. Braucht keine iPad-Tastatur,
// eine echte Tastatur funktioniert aber auch.
import { FORMULAS, FUNCS, BASE, MAX_PARTS, MAX_DEPTH, MAX_LINES, slotsOf, cleanFormula, isEmpty, countParts, depthOf, layoutFormula, primsSVG, slotsSVG, formulaSVG, parseLatex } from './mathcore.js';
import { icon, esc, h, $, $$, toast, dialog, confirmDialog, popover, closeMenus } from './ui.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const COLORS = ['#1a1c24', '#1f5fd0', '#d12f2f', '#1c8f4e', '#8a3fc4', '#f08519', '#ffffff'];
const isLetter = c => /^\p{L}$/u.test(c), isDigit = c => /^\d$/.test(c);
const isLight = hex => { const n = parseInt(hex.slice(1), 16); return (n >> 16) * 0.3 + (n >> 8 & 255) * 0.59 + (n & 255) * 0.11 > 190; };

// Bausteine zum Einfügen; leere Felder werden der Reihe nach ausgefüllt.
const mat = (rows, cols, br) => ({ k: 'mat', rows, cols, br, cells: Array.from({ length: rows * cols }, () => []) });
const MAKE = {
  frac: () => ({ k: 'frac', a: [], b: [] }), sqrt: () => ({ k: 'sqrt', a: [] }), root: () => ({ k: 'root', n: [], a: [] }),
  par: () => ({ k: 'par', l: '(', r: ')', a: [] }), brk: () => ({ k: 'par', l: '[', r: ']', a: [] }), brc: () => ({ k: 'par', l: '{', r: '}', a: [] }), abs: () => ({ k: 'par', l: '|', r: '|', a: [] }),
  vec: () => ({ k: 'acc', t: 'vec', a: [] }), bar: () => ({ k: 'acc', t: 'bar', a: [] }), hat: () => ({ k: 'acc', t: 'hat', a: [] }),
  sum: () => ({ k: 'big', s: '∑', lo: [], hi: [] }), prod: () => ({ k: 'big', s: '∏', lo: [], hi: [] }), int: () => ({ k: 'big', s: '∫', lo: null, hi: null }), int2: () => ({ k: 'big', s: '∫', lo: [], hi: [] }), lim: () => ({ k: 'big', s: 'lim', lo: [], hi: null }),
  v2: () => mat(2, 1, '('), v3: () => mat(3, 1, '('), m2: () => mat(2, 2, '('), m3: () => mat(3, 3, '('), lgs: () => mat(2, 1, '{'), lgs3: () => mat(3, 1, '{'),
  arr: () => ({ k: 'arr', s: '→', a: [], b: [] }), eqa: () => ({ k: 'arr', s: '⇌', a: [], b: [] }),
};
// [Aktion, Beschriftung für Vorlesen, LaTeX für das Bild auf der Taste]
const S = {
  frac: ['Bruch', '\\frac{}{}'], sqrt: ['Wurzel', '\\sqrt{}'], root: ['n-te Wurzel', '\\sqrt[{}]{}'], sq: ['Quadrat', 'x^2'], sup: ['Hoch', 'x^{}'], sub: ['Tief', 'x_{}'],
  par: ['Klammern', '\\left({}\\right)'], brk: ['Eckige Klammern', '\\left[{}\\right]'], brc: ['Geschweifte Klammern', '\\left\\{{}\\right\\}'], abs: ['Betrag', '\\left|{}\\right|'],
  vec: ['Vektorpfeil', '\\vec{}'], bar: ['Überstrich', '\\bar{}'], hat: ['Dach', '\\hat{}'], sum: ['Summe', '\\sum_{}^{}'], prod: ['Produkt', '\\prod_{}^{}'], int: ['Integral', '\\int'], int2: ['Integral mit Grenzen', '\\int_{}^{}'], lim: ['Grenzwert', '\\lim_{}'],
  v2: ['Vektor mit 2 Zeilen', '\\begin{pmatrix}{}\\\\{}\\end{pmatrix}'], v3: ['Vektor mit 3 Zeilen', '\\begin{pmatrix}{}\\\\{}\\\\{}\\end{pmatrix}'], m2: ['Matrix 2 mal 2', '\\begin{pmatrix}{}&{}\\\\{}&{}\\end{pmatrix}'], m3: ['Matrix 3 mal 3', '\\begin{pmatrix}{}&{}&{}\\\\{}&{}&{}\\\\{}&{}&{}\\end{pmatrix}'],
  lgs: ['Gleichungssystem mit 2 Zeilen', '\\begin{cases}{}\\\\{}\\end{cases}'], lgs3: ['Gleichungssystem mit 3 Zeilen', '\\begin{cases}{}\\\\{}\\\\{}\\end{cases}'], arr: ['Reaktionspfeil mit Text', '\\xrightarrow{}'], eqa: ['Gleichgewichtspfeil', '\\ce{<=>}'],
};
const TABS = [
  { id: '123', name: '123', rows: ['x y z 7 8 9 + − = <', 'a b c 4 5 6 · : ( )', 'n t k 1 2 3 ± ≤ ≥ >', 'r h i 0 , ; / ≠ ≈ %'] },
  { id: 'abc', name: 'abc', rows: ['q w e r t z u i o p', 'a s d f g h j k l ß', '!shift y x c v b n m !space ′', '!up ä ö ü . , ! ? ° ∘'] },
  { id: 'gr', name: 'αβγ', rows: ['α β γ δ ε η θ λ μ', 'π ρ σ τ φ χ ψ ω ν', 'Γ Δ Θ Λ Π Σ Φ Ψ Ω'] },
  { id: 'sym', name: '∞ ⇒ ∈', rows: ['→ ⇒ ⇔ ↦ ⇌ ≈ ∼ ≡ ∝', '∞ ∈ ∉ ⊂ ⊆ ∪ ∩ ∖ ∅', 'ℕ ℤ ℚ ℝ ℂ ∀ ∃ ∧ ∨', '∥ ⊥ ∠ ° ∂ ∇ … ÷ ×'] },
  { id: 'mehr', name: 'Mehr', rows: ['#sum #prod #int #int2 #lim #vec #bar #hat', '#v2 #v3 #m2 #m3 #lgs #lgs3 #brk #brc', '@sin @cos @tan @log @ln @lg @exp @arcsin', '#arr #eqa #root @arccos @arctan @min @max @det'] },
];
const TOP = ['frac', 'sqrt', 'sq', 'sup', 'sub', 'par', 'abs'];

export class FormulaPad {
  // formula: vorhandene Formel oder null. color: Vorschlag, der auf dem Papier lesbar ist
  constructor({ formula = null, fresh = !formula, color = COLORS[0], onSave, onClose, onDraft }) {
    Object.assign(this, { onSave, onClose, onDraft, fresh });
    this.f = formula || { color, lines: [[]] };
    this.U = []; this.R = [];
    this.tab = '123'; this.caps = false; this.up = false; this.chem = false;
    this.t0 = performance.now();
    const el = this.el = h(`<div class="mm fx" role="dialog" aria-modal="true" aria-label="Formel">
      <header class="mm-top">
        <button class="btn ghost" data-m="cancel" aria-label="Abbrechen">${icon('close')}<span>Abbrechen</span></button>
        <div class="mm-mid">
          <button class="icon-btn" data-m="undo" aria-label="Rückgängig" title="Rückgängig">${icon('undo')}</button>
          <button class="icon-btn" data-m="redo" aria-label="Wiederholen" title="Wiederholen">${icon('redo')}</button>
          <button class="chip" data-m="tpl" title="Fertige Formeln">${icon('formula')}<span>Vorlagen</span></button>
          <button class="chip" data-m="color" title="Farbe">${icon('palette')}<span>Farbe</span></button>
          <button class="chip" data-m="chem" title="Chemie: gerade Buchstaben, Zahlen werden tiefgestellt" aria-pressed="false">H₂O</button>
        </div>
        <button class="btn primary" data-m="done">Fertig</button>
      </header>
      <div class="mm-stage fx-stage" tabindex="-1"><svg class="mm-svg"></svg><p class="mm-hint"></p></div>
      <div class="fx-pad">
        <div class="fx-row fx-top">${TOP.map(k => this.key('#' + k)).join('')}<span class="fx-gap"></span>
          <button data-k="!left" aria-label="Schreibmarke nach links">${icon('left')}</button><button data-k="!right" aria-label="Schreibmarke nach rechts">${icon('right')}</button>
          <button data-k="!nl" aria-label="Neue Zeile" title="Neue Zeile">${icon('newline')}</button><button data-k="!bksp" aria-label="Löschen" title="Löschen">${icon('bksp')}</button></div>
        <div class="fx-tabs" role="tablist">${TABS.map(t => `<button role="tab" data-tab="${t.id}">${t.name}</button>`).join('')}</div>
        <div class="fx-keys"></div>
      </div>
    </div>`);
    this.stage = $('.fx-stage', el); this.svg = $('svg.mm-svg', el);
    document.body.append(el);
    this.setCaret(this.f.lines[this.f.lines.length - 1]);
    this.showTab('123');
    this.bind();
    this.render();
    this.first = this.snap();
    this.stage.focus({ preventScroll: true });
  }

  key(k) {
    if (k[0] === '#') { const [name, tex] = S[k.slice(1)]; return `<button data-k="${k}" aria-label="${name}" title="${name}">${formulaSVG(layoutFormula({ color: '#1a1c24', lines: parseLatex(tex) || [[]] }), { slots: true })}</button>`; }
    if (k[0] === '@') return `<button data-k="${k}" class="fn">${k.slice(1)}</button>`;
    if (k === '!shift') return `<button data-k="!shift" class="alt" aria-label="Großbuchstaben" aria-pressed="${this.caps}">${icon('shift')}</button>`;
    if (k === '!space') return '<button data-k="!space" class="alt" aria-label="Leerzeichen">Leer</button>';
    if (k === '!up') return `<button data-k="!up" class="alt" aria-label="Gerade Buchstaben für Einheiten und Wörter" title="Gerade Buchstaben für Einheiten und Wörter" aria-pressed="${this.up}">m/s</button>`;
    const it = isLetter(k) && !/[ℕℤℚℝℂΑ-Ω]/u.test(k) && !this.up && !this.chem, c = this.caps && this.tab === 'abc' && k !== 'ß' ? k.toUpperCase() : k;
    return `<button data-k="${esc(c)}" class="${it ? 'it' : ''}${isDigit(k) ? ' dig' : ''}">${esc(c)}</button>`;
  }
  showTab(id) {
    this.tab = id;
    for (const b of $$('[data-tab]', this.el)) b.setAttribute('aria-selected', b.dataset.tab === id);
    $('.fx-keys', this.el).innerHTML = TABS.find(t => t.id === id).rows.map(r => `<div class="fx-row">${r.split(' ').map(k => this.key(k)).join('')}</div>`).join('');
  }

  // ---------- Zustand ----------
  // Weg zur Reihe, in der die Schreibmarke steht: [Zeile, Baustein, Feld, Baustein, Feld …]
  pathOf(row) {
    const find = (r, path) => {
      if (r === row) return path;
      for (let i = 0; i < r.length; i++) { const s = slotsOf(r[i]); for (let j = 0; j < s.length; j++) { const p = find(s[j], [...path, i, j]); if (p) return p; } }
      return null;
    };
    for (let i = 0; i < this.f.lines.length; i++) { const p = find(this.f.lines[i], [i]); if (p) return p; }
    return [0];
  }
  rowAt(p) {
    let r = this.f.lines[clamp(p[0], 0, this.f.lines.length - 1)];
    for (let i = 1; i < p.length; i += 2) { const s = r[p[i]] && slotsOf(r[p[i]])[p[i + 1]]; if (!s) break; r = s; }
    return r;
  }
  parentOf(row) {
    const p = this.pathOf(row);
    if (p.length < 3) return null;
    const r = this.rowAt(p.slice(0, -2)), i = p[p.length - 2];
    return { row: r, i, node: r[i], slots: slotsOf(r[i]), slot: p[p.length - 1] };
  }
  setCaret(row, i = row.length) { this.row = row; this.i = clamp(i, 0, row.length); }
  snap() { return JSON.stringify({ f: this.f, p: this.pathOf(this.row), i: this.i }); }
  changed() { return JSON.stringify(this.f) !== JSON.stringify(JSON.parse(this.first).f); }
  // Führt eine Änderung aus. Wird die Formel zu groß oder zu tief verschachtelt, bleibt alles, wie es war.
  change(fn) {
    const before = this.snap();
    fn();
    if (countParts(this.f) > MAX_PARTS || this.f.lines.some(l => depthOf(l) >= MAX_DEPTH) || this.f.lines.length > MAX_LINES) {
      this.restore(before);
      toast('Mehr passt nicht in eine Formel. Leg lieber eine zweite an.');
      return;
    }
    if (JSON.stringify(JSON.parse(before).f) !== JSON.stringify(this.f)) {
      this.U.push(before);
      if (this.U.length > 300) this.U.shift();
      this.R = [];
      this.draft();
    }
    this.render();
  }
  restore(s) { const q = JSON.parse(s); this.f = q.f; this.setCaret(this.rowAt(q.p), q.i); this.render(); }
  jump(from, to) {
    if (!from.length) return;
    to.push(this.snap());
    this.restore(from.pop());
    this.draft();
  }
  draft(now = false) {
    clearTimeout(this.draftT);
    const go = () => { if (!this.closed && this.changed() && !isEmpty(this.f)) this.onDraft?.(this.f); };
    if (now) go(); else this.draftT = setTimeout(go, 500);
  }

  // ---------- Zeichnen ----------
  render() {
    const L = this.L = layoutFormula(this.f), B = L.bounds, W = this.stage.clientWidth || 600, H = this.stage.clientHeight || 300;
    const s = L.slots.find(q => q.row === this.row), cx = s.xs[this.i] ?? s.x;
    const k = clamp(Math.min((W - 48) / B.w, (H - 56) / B.h), 0.75, 2.3);
    let x = W / 2 - (B.x + B.w / 2) * k, y = H / 2 - (B.y + B.h / 2) * k;
    // Passt die Formel nicht ins Fenster: so schieben, dass die Schreibmarke sichtbar bleibt
    if (B.w * k > W - 48) x = clamp(W / 2 - cx * k, W - 24 - (B.x + B.w) * k, 24 - B.x * k);
    if (B.h * k > H - 40) y = clamp(H / 2 - s.y * k, H - 20 - (B.y + B.h) * k, 20 - B.y * k);
    this.view = { x, y, k };
    const caret = `<rect class="fx-caret" x="${cx - 0.9}" y="${s.y - s.fs * 0.82}" width="1.8" height="${s.fs * 1.1}"/>`;
    const around = s.row.length && this.pathOf(this.row).length > 1 ? `<rect class="fx-in" x="${s.x - 1.5}" y="${s.y - s.a - 1}" width="${s.w + 3}" height="${s.a + s.d + 2}" rx="3"/>` : '';
    this.svg.innerHTML = `<g transform="translate(${x} ${y}) scale(${k})">${around}<g font-family="Times New Roman,Times,serif" fill="${L.color}">${primsSVG(L)}</g>${slotsSVG(L)}${caret}</g>`;
    this.stage.classList.toggle('dark', isLight(this.f.color));
    this.stage.setAttribute('aria-label', 'Formel');
    const B2 = m => $(`[data-m=${m}]`, this.el);
    B2('undo').disabled = !this.U.length; B2('redo').disabled = !this.R.length;
    B2('chem').setAttribute('aria-pressed', this.chem);
    $('.mm-hint', this.el).textContent = isEmpty(this.f) ? 'Tippe unten auf die Tasten. Fertige Formeln stehen oben unter Σ.' : '';
  }

  // ---------- Schreiben ----------
  insert(n) {
    this.change(() => {
      this.row.splice(this.i, 0, n);
      const s = slotsOf(n);
      if (s.length && n.k !== 'scr' && !(n.k === 'arr' && this.chem)) this.setCaret(s[0]); else this.i++;
      this.tidyWord();
    });
  }
  char(c) {
    const prev = this.row[this.i - 1];
    c = { '-': '−', '*': '·', "'": '′', '^': '', _: '' }[c] ?? c;
    if (!c) return;
    // aus zwei Zeichen wird eines: <= wird ≤
    const two = prev?.c && { '<=': '≤', '>=': '≥', '!=': '≠', '−>': '→', '=>': '⇒', '+−': '±' }[prev.c + c];
    if (two) { this.change(() => { if (two === '→' && this.chem) { this.row.splice(this.i - 1, 1, MAKE.arr()); } else this.row.splice(this.i - 1, 1, { c: two }); }); return; }
    if (this.chem && isDigit(c) && prev && ((prev.c && isLetter(prev.c)) || (prev.k === 'par') || (prev.k === 'scr' && prev.b && !prev.p))) {
      this.change(() => { if (prev.k === 'scr') prev.b.push({ c }); else { this.row.splice(this.i, 0, { k: 'scr', p: null, b: [{ c }] }); this.i++; } });
      return;
    }
    if (this.chem && c === '→') { this.insert(MAKE.arr()); return; }
    if (this.chem && c === '⇌') { this.insert(MAKE.eqa()); return; }
    this.insert({ c, ...(isLetter(c) && (this.up || this.chem) ? { u: true } : {}) });
  }
  // „sin“ getippt: wird zum Funktionsnamen. „sqrt“ wird zur Wurzel.
  tidyWord() {
    if (this.up || this.chem) return;
    let w = '', j = this.i;
    while (j > 0 && this.row[j - 1].c && /^[a-zA-Z]$/.test(this.row[j - 1].c) && !this.row[j - 1].u) w = this.row[--j].c + w;
    if (j > 0 && this.row[j - 1].k === 'fn' && !w) return;
    const hit = ['sqrt', 'lim', ...FUNCS].filter(q => w.endsWith(q)).sort((a, b) => b.length - a.length)[0];
    if (!hit) {
      // „arc“ vor sin, cos, tan
      return;
    }
    const n = hit === 'sqrt' ? MAKE.sqrt() : hit === 'lim' ? MAKE.lim() : { k: 'fn', s: hit }, at = this.i - hit.length;
    this.row.splice(at, hit.length, n);
    if (slotsOf(n).length) this.setCaret(slotsOf(n)[0]); else this.i = at + 1;
    const a = this.row === undefined ? '' : this.row.slice(Math.max(0, at - 3), at).map(q => (q.c && !q.u ? q.c : ' ')).join('');
    if (n.k === 'fn' && a === 'arc' && FUNCS.includes('arc' + hit)) { this.row.splice(at - 3, 4, { k: 'fn', s: 'arc' + hit }); this.i = at - 2; }
  }
  // hoch oder tief: gehört zum Baustein davor, vorhandene Felder werden weiterbenutzt
  script(key, fill = null) {
    this.change(() => {
      const prev = this.row[this.i - 1], next = this.row[this.i];
      const bk = key === 'p' ? 'hi' : 'lo';
      if (prev?.k === 'big' && !fill) { if (!(prev.s === 'lim' && key === 'p')) { prev[bk] ||= []; this.setCaret(prev[bk]); return; } }
      let n = prev?.k === 'scr' ? prev : next?.k === 'scr' && prev ? next : null;
      if (n && n[key] && fill) n = null;
      if (!n) { n = { k: 'scr', p: null, b: null }; this.row.splice(this.i, 0, n); }
      n[key] ||= [];
      if (fill) { n[key].push(...fill); this.i = this.row.indexOf(n) + 1; } else this.setCaret(n[key]);
    });
  }
  // „/“ auf der Tastatur: was davor steht, wird zum Zähler
  slash() {
    let j = this.i;
    while (j > 0) {
      const n = this.row[j - 1];
      if (n.c ? isLetter(n.c) || isDigit(n.c) || '′!°%'.includes(n.c) || (n.c === ',' && j > 1 && isDigit(this.row[j - 2]?.c || '')) : n.k !== 'big' && n.k !== 'arr') j--; else break;
    }
    this.change(() => {
      const a = this.row.splice(j, this.i - j), n = { k: 'frac', a: a.length === 1 && a[0].k === 'par' && a[0].l === '(' ? a[0].a : a, b: [] };
      this.row.splice(j, 0, n);
      this.setCaret(a.length ? n.b : n.a);
    });
  }
  close_(c) {
    // „)“ verlässt die Klammer, in der man steht
    let r = this.row;
    for (let P = this.parentOf(r); P; P = this.parentOf(r)) { if (P.node.k === 'par' && P.node.r === c) { this.setCaret(P.row, P.i + 1); this.render(); return; } r = P.row; }
    this.insert({ c });
  }
  newline() {
    this.change(() => {
      const p = this.pathOf(this.row), top = this.f.lines[p[0]], at = p.length > 1 ? p[1] + 1 : this.i;
      const rest = top.splice(at);
      this.f.lines.splice(p[0] + 1, 0, rest);
      this.setCaret(rest, 0);
    });
  }
  bksp() {
    if (this.i > 0) {
      const n = this.row[this.i - 1], s = slotsOf(n);
      // Gefülltes Feld: erst hineingehen, damit nichts auf einen Schlag verschwindet
      if (s.some(q => q.length) && n.k !== 'fn') { this.setCaret([...s].reverse().find(q => q.length) || s[s.length - 1]); this.render(); if (n.k === 'scr') this.bksp(); return; }
      this.change(() => { this.row.splice(this.i - 1, 1); this.i--; });
      return;
    }
    const P = this.parentOf(this.row);
    if (!P) {
      const l = this.f.lines.indexOf(this.row);
      if (l > 0) this.change(() => { const prev = this.f.lines[l - 1], at = prev.length; prev.push(...this.row); this.f.lines.splice(l, 1); this.setCaret(prev, at); });
      return;
    }
    const n = P.node, all = P.slots.flat();
    if (!this.row.length && n.k === 'scr' && n.p && n.b) { this.change(() => { n[n.p === this.row ? 'p' : 'b'] = null; this.setCaret(P.row, P.i + 1); }); return; }
    // leer oder nur ein Feld: Hülle entfernen, Inhalt bleibt stehen
    if (!all.length || P.slots.length === 1) { this.change(() => { P.row.splice(P.i, 1, ...all); this.setCaret(P.row, P.i); }); return; }
    if (P.slot > 0) { this.setCaret(P.slots[P.slot - 1]); this.render(); return; }
    this.setCaret(P.row, P.i); this.render();
  }

  // ---------- Schreibmarke bewegen ----------
  left() {
    if (this.i > 0) { const s = slotsOf(this.row[this.i - 1]); if (s.length) this.setCaret(s[s.length - 1]); else this.i--; }
    else {
      const P = this.parentOf(this.row);
      if (P) P.slot > 0 ? this.setCaret(P.slots[P.slot - 1]) : this.setCaret(P.row, P.i);
      else { const l = this.f.lines.indexOf(this.row); if (l > 0) this.setCaret(this.f.lines[l - 1]); }
    }
    this.render();
  }
  right() {
    if (this.i < this.row.length) { const s = slotsOf(this.row[this.i]); if (s.length) this.setCaret(s[0], 0); else this.i++; }
    else {
      const P = this.parentOf(this.row);
      if (P) P.slot < P.slots.length - 1 ? this.setCaret(P.slots[P.slot + 1], 0) : this.setCaret(P.row, P.i + 1);
      else { const l = this.f.lines.indexOf(this.row); if (l < this.f.lines.length - 1) this.setCaret(this.f.lines[l + 1], 0); }
    }
    this.render();
  }
  // Tab: nächstes leeres Feld, sonst aus dem Feld heraus
  tabKey(dir) {
    const e = this.L.slots.filter(s => s.empty && !s.soft).map(s => s.row), order = [];
    const w = r => { order.push(r); r.forEach(n => slotsOf(n).forEach(w)); };
    this.f.lines.forEach(w);
    const at = order.indexOf(this.row), seq = dir > 0 ? [...order.slice(at + 1), ...order.slice(0, at)] : [...order.slice(0, at).reverse(), ...order.slice(at + 1).reverse()];
    const t = seq.find(r => e.includes(r));
    if (t) this.setCaret(t); else { const P = this.parentOf(this.row); if (P) this.setCaret(P.row, P.i + (dir > 0 ? 1 : 0)); }
    this.render();
  }
  vert(dir) {
    const c = this.L.slots.find(s => s.row === this.row), x = c.xs[this.i];
    let best = null, bs = Infinity;
    for (const s of this.L.slots) {
      if (s.row === this.row || (s.y - c.y) * dir < 4) continue;
      s.xs.forEach((q, i) => { const d = Math.abs(s.y - c.y) * 1.5 + Math.abs(q - x); if (d < bs) { bs = d; best = [s.row, i]; } });
    }
    if (best) { this.setCaret(...best); this.render(); }
  }
  // Antippen: die nächste Stelle in der innersten Reihe unter dem Finger
  pick(px, py) {
    const x = (px - this.view.x) / this.view.k, y = (py - this.view.y) / this.view.k;
    let best = null, bd = Infinity;
    for (const s of this.L.slots) {
      if (s.soft && s.empty && !this.chem && Math.hypot(x - s.xs[0], y - s.y + 0.3 * s.fs) > 14) continue;
      const pad = s.empty ? 5 : 1, dx = Math.max(0, s.x - pad - x, x - s.x - s.w - pad), dy = Math.max(0, s.y - s.a - pad - y, y - s.y - s.d - pad);
      const d = Math.hypot(dx, dy) * 1000 + s.w * (s.a + s.d) / 1e4; // innen vor außen
      if (d < bd) { bd = d; best = s; }
    }
    let i = 0;
    best.xs.forEach((q, j) => { if (Math.abs(q - x) < Math.abs(best.xs[i] - x)) i = j; });
    if (best.empty) i = 0;
    this.setCaret(best.row, i);
    this.render();
  }

  // ---------- Tasten ----------
  press(k) {
    if (k.length > 1 && k[0] === '#') {
      const id = k.slice(1);
      if (id === 'sq') this.script('p', [{ c: '2' }]);
      else if (id === 'sup') this.script('p');
      else if (id === 'sub') this.script('b');
      else this.insert(MAKE[id]());
    } else if (k.length > 1 && k[0] === '@') this.insert({ k: 'fn', s: k.slice(1) });
    else if (k.length > 1 && k[0] === '!') {
      switch (k.slice(1)) {
        case 'left': this.left(); break;
        case 'right': this.right(); break;
        case 'nl': this.newline(); break;
        case 'bksp': this.bksp(); break;
        case 'space': this.insert({ c: ' ' }); break;
        case 'shift': this.caps = !this.caps; this.showTab(this.tab); break;
        case 'up': this.up = !this.up; this.showTab(this.tab); break;
      }
    } else if (k === '(') this.insert(MAKE.par());
    else if (k === ')') this.close_(')');
    else if (k === '/') this.slash();
    else {
      this.char(k);
      if (this.caps && isLetter(k)) { this.caps = false; if (this.tab === 'abc') this.showTab('abc'); }
    }
  }

  async act(a, b) {
    switch (a) {
      case 'cancel': this.cancel(); break;
      case 'done': this.done(); break;
      case 'undo': this.jump(this.U, this.R); break;
      case 'redo': this.jump(this.R, this.U); break;
      case 'tpl': this.templates(); break;
      case 'chem': this.chem = !this.chem; if (this.chem) { this.caps = true; this.showTab('abc'); } else { this.caps = false; this.showTab(this.tab); } this.render(); break;
      case 'color': {
        const box = h(`<div class="mm-cols">${COLORS.map(c => `<button class="swatch" data-c="${c}" style="--c:${c}" aria-pressed="${this.f.color === c}" aria-label="Farbe ${c}"></button>`).join('')}</div>`);
        box.addEventListener('click', e => { const q = e.target.closest('[data-c]'); if (!q) return; closeMenus(); this.change(() => { this.f.color = q.dataset.c; }); });
        popover(b, box);
      }
    }
  }

  // ---------- Vorlagen und LaTeX ----------
  templates() {
    const box = h(`<div class="mm-choose fx-choose"><div class="mm-choose-in">
      <div class="row between"><h2>Fertige Formeln</h2><button type="button" class="btn ghost" data-t="x">Zurück</button></div>
      <button type="button" class="chip" data-t="tex">Aus LaTeX einfügen</button>
      ${FORMULAS.map((g, i) => `<h3>${g.name}</h3><div class="fx-tpls">${g.list.map(([name, tex], j) => `<button type="button" class="mm-tpl" data-t="${i}.${j}">${formulaSVG(layoutFormula({ color: '#1a1c24', lines: parseLatex(tex) }))}<b>${esc(name)}</b></button>`).join('')}</div>`).join('')}
    </div></div>`);
    this.el.append(box);
    this.tpl = box;
    const t0 = performance.now();
    box.addEventListener('click', async e => {
      const b = e.target.closest('[data-t]');
      if (!b || performance.now() - t0 < 350) return;
      const t = b.dataset.t;
      let lines = null;
      if (t === 'tex') {
        const r = await dialog({
          title: 'Formel aus LaTeX', text: 'LaTeX ist die Schreibweise, in der zum Beispiel Wikipedia und Chatbots Formeln ausgeben.',
          fields: [{ id: 't', label: 'LaTeX', type: 'textarea', rows: 4, placeholder: '\\frac{a}{b} = \\sqrt{x^2+1}' }],
          ok: 'Einfügen', validate: v => (parseLatex(v.t) ? '' : 'Füge zuerst eine Formel ein.'),
        });
        if (!r) return;
        lines = parseLatex(r.t);
      } else if (t !== 'x') { const [i, j] = t.split('.'); lines = parseLatex(FORMULAS[i].list[j][1]); }
      this.closeTpl();
      if (lines && !this.closed) this.paste(lines);
    });
  }
  closeTpl() { this.tpl?.remove(); this.tpl = null; this.stage.focus({ preventScroll: true }); }
  paste(lines) {
    this.change(() => {
      if (isEmpty(this.f)) { this.f.lines = lines; this.setCaret(lines[lines.length - 1]); return; }
      const [first, ...rest] = lines;
      this.row.splice(this.i, 0, ...first);
      this.i += first.length;
      if (rest.length) { const p = this.pathOf(this.row); this.f.lines.splice(p[0] + 1, 0, ...rest); this.setCaret(rest[rest.length - 1]); }
    });
  }

  // ---------- Schließen ----------
  async cancel() {
    if (this.changed() && !isEmpty(this.f) && !await confirmDialog('Änderungen verwerfen?', this.fresh ? 'Die Formel wird nicht eingefügt.' : 'Die Formel bleibt dann so, wie sie vorher war.', 'Verwerfen')) return;
    this.close();
  }
  async done() {
    if (this.saving) return;
    if (isEmpty(this.f)) { if (this.fresh) this.close(); else toast('Die Formel ist leer. Mit „Abbrechen“ bleibt die alte stehen.'); return; }
    const b = $('[data-m=done]', this.el);
    this.saving = b.disabled = true;
    try { await this.onSave(cleanFormula(this.f)); this.close(); }
    catch (e) { console.error(e); toast('Die Formel ließ sich nicht ablegen. Sie ist noch offen, versuch es gleich noch mal.', 4500); }
    finally { this.saving = b.disabled = false; }
  }
  close(keepDraft = false) {
    if (this.closed) return;
    if (keepDraft) this.draft(true);
    this.closed = true;
    clearTimeout(this.draftT); this.stopRepeat();
    removeEventListener('keydown', this.keyH, true);
    removeEventListener('paste', this.pasteH, true);
    document.removeEventListener('visibilitychange', this.vis);
    this.sizeO.disconnect();
    closeMenus();
    this.el.remove();
    this.onClose?.(keepDraft);
  }

  // ---------- Eingabe ----------
  stopRepeat() { clearTimeout(this.rep); clearInterval(this.rep2); }
  bind() {
    const el = this.el;
    const ready = () => performance.now() - this.t0 > 350;
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-m], [data-tab], [data-k]');
      if (!b || b.disabled || !ready()) return;
      if (b.dataset.m) this.act(b.dataset.m, b);
      else if (b.dataset.tab) this.showTab(b.dataset.tab);
      else if (performance.now() - (this.downT || -1e4) > 700) this.press(b.dataset.k); // sonst schon beim Berühren erledigt
    });
    // Tasten reagieren sofort beim Berühren, auch wenn zwei Finger schnell nacheinander tippen.
    const pad = $('.fx-pad', el);
    pad.addEventListener('pointerdown', e => {
      const b = e.target.closest('[data-k]');
      if (!b || !ready() || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault();
      this.downT = performance.now();
      b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 130);
      const k = b.dataset.k;
      this.stopRepeat();
      if (k === '!bksp' || k === '!left' || k === '!right') this.rep = setTimeout(() => { this.rep2 = setInterval(() => { this.downT = performance.now(); this.press(k); }, 90); }, 450);
      this.press(k);
    });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) pad.addEventListener(ev, () => this.stopRepeat());
    this.stage.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      const r = this.stage.getBoundingClientRect();
      this.pick(e.clientX - r.left, e.clientY - r.top);
    });
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('touchmove', e => { if (!e.target.closest('.mm-choose, .mm-mid')) e.preventDefault(); }, { passive: false });
    for (const ev of ['gesturestart', 'gesturechange']) el.addEventListener(ev, e => e.preventDefault(), { passive: false });
    this.keyH = e => this.onKey(e);
    addEventListener('keydown', this.keyH, true);
    this.pasteH = e => {
      if ($('.modal') || this.tpl) return;
      const t = e.clipboardData?.getData('text/plain')?.trim();
      e.preventDefault(); e.stopPropagation();
      const lines = t && parseLatex(t);
      if (lines) this.paste(lines);
    };
    addEventListener('paste', this.pasteH, true);
    this.vis = () => { if (document.visibilityState === 'hidden') { this.stopRepeat(); this.draft(true); } };
    document.addEventListener('visibilitychange', this.vis);
    let last = '';
    this.sizeO = new ResizeObserver(() => { const q = this.stage.clientWidth + 'x' + this.stage.clientHeight; if (q !== last) { last = q; this.render(); } });
    this.sizeO.observe(this.stage);
  }

  onKey(e) {
    if ($('.modal')) return;
    const mod = e.metaKey || (e.ctrlKey && !e.altKey), k = e.key; // Strg+Alt ist auf Windows AltGr
    e.stopPropagation();
    if (this.tpl) { if (k === 'Escape') this.closeTpl(); return; }
    if (e.isComposing || k === 'Dead') return;
    if (k === 'Escape') { e.preventDefault(); if ($('.popmenu')) closeMenus(); else this.cancel(); return; }
    if ((k === 'Enter' || k === ' ' || k === 'Tab') && e.target.closest?.('button') && e.target.matches?.(':focus-visible')) return;
    if (mod) {
      const c = k.toLowerCase();
      if (c === 'z') { e.preventDefault(); e.shiftKey ? this.jump(this.R, this.U) : this.jump(this.U, this.R); }
      else if (c === 'y') { e.preventDefault(); this.jump(this.R, this.U); }
      else if (c === 'enter') { e.preventDefault(); this.done(); }
      return;
    }
    const nav = { ArrowLeft: () => this.left(), ArrowRight: () => this.right(), ArrowUp: () => this.vert(-1), ArrowDown: () => this.vert(1), Backspace: () => this.bksp(), Delete: () => { const r = this.row, i = this.i; if (i < r.length || this.parentOf(r) || this.f.lines.indexOf(r) < this.f.lines.length - 1) { this.right(); this.bksp(); } }, Enter: () => this.newline(), Tab: () => this.tabKey(e.shiftKey ? -1 : 1), Home: () => { this.i = 0; this.render(); }, End: () => { this.i = this.row.length; this.render(); }, ' ': () => { const P = this.parentOf(this.row); if (P && this.i === this.row.length && this.row.length) { this.setCaret(P.row, P.i + 1); this.render(); } else if (this.up) this.insert({ c: ' ' }); } }[k];
    if (nav) { e.preventDefault(); nav(); return; }
    if ([...k].length !== 1) return;
    e.preventDefault();
    if (k === '^') this.script('p');
    else if (k === '_') this.script('b');
    else if (k === '|') { const P = this.parentOf(this.row); if (P?.node.k === 'par' && P.node.l === '|' && this.row.length) this.close_('|'); else this.insert(MAKE.abs()); }
    else if (k === '[') this.insert(MAKE.brk());
    else if (k === '{') this.insert(MAKE.brc());
    else if (k === ']' || k === '}') this.close_(k);
    else if (k === '\\') return;
    else this.press(k);
  }
}
