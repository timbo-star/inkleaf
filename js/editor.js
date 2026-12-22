// Der Heft-Editor: Seiten untereinander, Stift, Textmarker, Radierer, Lasso, Formen, Text.
import { lib, setStatus } from './store.js';
import { db } from './db.js';
import { INK, MARKER, TAPES, PAPERS, css, hexToRGBA, rgbaToHex, sameColor, uuid, newPage, strokeItem, textItem, itemBounds, strokeNear, moveItem, scaleItem } from './model.js';
import { drawPaper, drawInk, drawStroke, renderPage, lineHeight, LINE, GRID, FIRST } from './render.js';
import { splitCardText } from './cards.js';
import { cardDialog } from './cardsview.js';
import { toHTML, fromDOM, setParas, selectedBlocks, saveSel, restoreSel, parasOf } from './richtext.js';
import { DESIGNS, FORMATS, LAYOUTS, formatOf, isDark, isDesign, layoutBoxes } from './papers.js';
import { outlineOf } from './outline.js';
import { Ruler } from './ruler.js';
import { layoutMap, mapPNG, mapFromNotebook, cleanMap } from './mapcore.js';
import { layoutFormula, formulaPNG, cleanFormula } from './mathcore.js';
import { STICKERS, stickerFile, svgOf, own } from './stickers.js';
import { renderPDFPage, forgetDocs } from './pdfdocs.js';
import { recognize, shapePoints, snapLine } from './shapes.js';
import { exportPDF } from './pdfexport.js';
import { icon, esc, h, $, $$, toast, dialog, confirmDialog, menu, popover, closeMenus, pickFiles, shareFile, busy } from './ui.js';

// ---------- Einstellungen (bleiben auf dem Gerät) ----------
const DEFAULTS = {
  tool: 'stift',
  stift: { color: INK[0], width: 2.2, widths: [1.2, 2.2, 3.6] },
  marker: { color: MARKER[0], width: 16, widths: [10, 16, 24], straight: true },
  form: { shape: 'linie' },
  radierer: { mode: 'strich', size: 14, markerOnly: false },
  text: { size: 15, color: INK[0] },
  band: { color: TAPES[0] },
  custom: [],
  fingerDraw: false,
  holdShapes: true,
  nib: 'fueller',
};
const DRAFT = 'inkleaf.mindmap-entwurf';
const clearDraft = () => { try { localStorage.removeItem(DRAFT); } catch { /* egal */ } };
export const settings = (() => {
  try { return { ...structuredClone(DEFAULTS), ...JSON.parse(localStorage.getItem('inkleaf.einstellungen') || '{}') }; }
  catch { return structuredClone(DEFAULTS); }
})();
export const saveSettings = () => { try { localStorage.setItem('inkleaf.einstellungen', JSON.stringify(settings)); } catch { /* privat */ } };

const TOOLS = [
  { id: 'stift', name: 'Stift', icon: 'pen', key: 'p' },
  { id: 'marker', name: 'Textmarker', icon: 'marker', key: 'm' },
  { id: 'radierer', name: 'Radierer', icon: 'eraser', key: 'e' },
  { id: 'lasso', name: 'Lasso', icon: 'lasso', key: 'v' },
  { id: 'band', name: 'Abdeckband', icon: 'tape', key: 'b' },
  { id: 'form', name: 'Formen', icon: 'shape', key: 'f' },
  { id: 'text', name: 'Text', icon: 'text', key: 't' },
];
const WHITE = { r: 1, g: 1, b: 1, a: 1 };
const lum = c => 0.3 * c.r + 0.59 * c.g + 0.11 * c.b;
// Auf dunklen Folien wird aus fast schwarzer Farbe Weiß (und umgekehrt), damit nichts unsichtbar ist.
const colorOn = (page, c) => ({ ...(isDark(page.paper) && !page.pdf ? (lum(c) < 0.25 ? WHITE : c) : c) });
const NIBS = [
  { id: 'fueller', name: 'Füller', tip: 'Etwas dicker, wenn du fester drückst' },
  { id: 'kugel', name: 'Kuli', tip: 'Kugelschreiber: immer gleich dick' },
  { id: 'pinsel', name: 'Pinsel', tip: 'Von ganz fein bis sehr breit' },
  { id: 'feder', name: 'Schönschrift', tip: 'Breite hängt von der Richtung ab, wie bei einer Kalligrafie-Feder' },
];
const SIZES = [8, 10, 12, 14, 15, 16, 18, 20, 24, 28, 32, 36, 40, 48, 60, 72, 96];
const FORMS = [
  { id: 'linie', name: 'Linie', svg: '<path d="M5 19L19 5"/>' },
  { id: 'pfeil', name: 'Pfeil', svg: '<path d="M5 19L19 5M11 5h8v8"/>' },
  { id: 'rechteck', name: 'Rechteck', svg: '<rect x="4" y="6" width="16" height="12" rx="1"/>' },
  { id: 'ellipse', name: 'Ellipse', svg: '<ellipse cx="12" cy="12" rx="8.5" ry="6"/>' },
  { id: 'dreieck', name: 'Dreieck', svg: '<path d="M12 5l8 14H4z"/>' },
];

// Grafikspeicher: iPadOS erlaubt Webseiten nur einige Hundert MB für alle Canvas zusammen.
// Darüber bleiben Seiten einfach leer. Deshalb pro Canvas eine Obergrenze und ein Gesamtbudget.
const GAP = 22, PAD = 24, MAXPIX = 8e6, BUDGET = 44e6;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Editor {
  constructor(nb, root, { page = 0, onClose }) {
    this.nb = nb;
    this.root = root;
    this.onClose = onClose;
    this.undoStack = [];
    this.redoStack = [];
    this.views = [];
    this.sel = null;
    this.active = null;
    this.clip = null;
    this.urls = new Map();
    this.sawPen = false;
    this.build();
    this.z = this.fitZoom();
    this.layout();
    requestAnimationFrame(() => this.scrollToPage(page, false));
    this.setTool(settings.tool);
    this.draftT = setTimeout(() => this.offerDraft(), 700);
  }

  // ---------- Aufbau ----------
  build() {
    this.root.innerHTML = '';
    const el = h(`<section class="editor" data-tool="">
      <header class="ed-top">
        <div class="ed-left">
          <button class="icon-btn" data-a="back" aria-label="Zur Bibliothek">${icon('back')}</button>
          <button class="ed-title" data-a="rename" title="Umbenennen"><span class="t"></span><small class="pg"></small></button>
        </div>
        <div class="ed-tools" role="toolbar" aria-label="Werkzeuge">
          ${TOOLS.map(t => `<button class="tool" data-tool="${t.id}" aria-label="${t.name}" title="${t.name} (${t.key.toUpperCase()})">${icon(t.icon)}</button>`).join('')}
        </div>
        <div class="ed-right">
          <button class="icon-btn" data-a="undo" aria-label="Rückgängig" title="Rückgängig">${icon('undo')}</button>
          <button class="icon-btn" data-a="redo" aria-label="Wiederholen" title="Wiederholen">${icon('redo')}</button>
          <button class="icon-btn" data-a="finger" aria-label="Mit dem Finger zeichnen" title="Mit dem Finger zeichnen">${icon('hand')}</button>
          <button class="icon-btn" data-a="insert" aria-label="Einfügen" title="Einfügen">${icon('insert')}</button>
          <button class="icon-btn" data-a="nav" aria-label="Seitenübersicht" title="Seitenübersicht">${icon('pages')}</button>
          <button class="icon-btn" data-a="more" aria-label="Mehr" title="Mehr">${icon('more')}</button>
        </div>
      </header>
      <div class="ed-opts" role="toolbar" aria-label="Werkzeug-Einstellungen"></div>
      <div class="ed-body">
        <aside class="ed-nav" hidden>
          <div class="nav-head" role="group" aria-label="Ansicht">
            <button class="chip" data-navmode="pages" aria-pressed="true">Seiten</button>
            <button class="chip" data-navmode="marks" aria-pressed="false" aria-label="Lesezeichen" title="Lesezeichen">${icon('bookmark')}</button>
            <button class="chip" data-navmode="toc" aria-pressed="false" title="Inhaltsverzeichnis">Inhalt</button>
          </div>
          <div class="nav-list"></div>
          <button class="btn primary wide" data-a="add-page">${icon('plus')}Seite hinzufügen</button>
        </aside>
        <div class="scroller" tabindex="-1"><div class="pages"></div></div>
        <div class="zoom-badge" hidden></div>
        <div class="save-pill" id="save-state" data-state="saved">Gespeichert</div>
      </div>
    </section>`);
    this.root.append(el);
    this.el = el;
    this.scroller = $('.scroller', el);
    this.pagesEl = $('.pages', el);
    this.opts = $('.ed-opts', el);
    this.navEl = $('.ed-nav', el);
    $('.ed-title .t', el).textContent = this.nb.title;

    this.live = document.createElement('canvas');
    this.live.className = 'live';

    el.addEventListener('click', e => this.onClick(e), true);
    // Antippen der Leiste darf dem Textfeld nicht die Schreibmarke wegnehmen.
    this.opts.addEventListener('mousedown', e => { if (this.editing && !e.target.closest('input')) e.preventDefault(); });
    this.selHandler = () => { if (this.editing) this.syncFormat(); };
    document.addEventListener('selectionchange', this.selHandler);
    this.navMode = 'pages';
    this.bindInput();
    this.bindNavDrag();
    this.io = new IntersectionObserver(es => {
      for (const en of es) {
        const v = en.target._view;
        if (en.isIntersecting) this.renderView(v); else this.releaseView(v);
      }
    }, { root: this.scroller, rootMargin: '600px 200px' });
    this.ro = new ResizeObserver(() => { if (this.fitOnResize) this.setZoom(this.fitZoom()); });
    this.ro.observe(this.scroller);
    this.fitOnResize = true;
    this.scroller.addEventListener('scroll', () => this.onScroll(), { passive: true });
    this.keyHandler = e => this.onKey(e);
    addEventListener('keydown', this.keyHandler);
    // App geht in den Hintergrund (Home-Taste, Mitteilung …): laufende Gesten sauber beenden.
    this.visHandler = () => { if (document.visibilityState === 'hidden') this.resetInput(); };
    document.addEventListener('visibilitychange', this.visHandler);
    this.updateFingerBtn();
    this.updateUndo();
  }

  fitZoom() {
    const maxW = Math.max(...this.nb.pages.map(p => p.size.w), 595);
    // Am Computer nimmt der Rollbalken Platz weg. Seine Breite immer abziehen, auch wenn er gerade nicht da ist:
    // Sonst wird die Seite ohne Balken breiter, braucht dadurch wieder einen Balken, wird schmaler … und flackert endlos.
    this.barW = Math.max(this.barW || 0, this.scroller.offsetWidth - this.scroller.clientWidth);
    const avail = this.scroller.offsetWidth - this.barW - 2 * PAD;
    return clamp(avail / maxW, 0.35, 2.2);
  }

  layout() {
    // Seiten-Elemente passend zu den Seiten des Hefts anlegen (vorhandene wiederverwenden).
    const old = new Map(this.views.map(v => [v.page.id, v]));
    this.views = this.nb.pages.map((page, i) => {
      let v = old.get(page.id);
      if (v) { old.delete(page.id); v.page = page; }
      else v = this.makeView(page);
      v.index = i;
      return v;
    });
    for (const v of old.values()) { this.io.unobserve(v.el); this.releaseView(v); v.el.remove(); }
    this.views.forEach((v, i) => { if (this.pagesEl.children[i] !== v.el) this.pagesEl.insertBefore(v.el, this.pagesEl.children[i] || null); });
    this.applyZoom();
    this.refreshNav();
    this.onScroll();
  }

  makeView(page) {
    const el = h(`<div class="page"><canvas class="bg"></canvas><div class="layer imgs"></div><canvas class="ink"></canvas><div class="layer texts"></div><div class="layer tapes"></div><div class="layer over"></div></div>`);
    const v = { page, el, bg: $('.bg', el), ink: $('.ink', el), imgs: $('.imgs', el), texts: $('.texts', el), tapes: $('.tapes', el), over: $('.over', el), rendered: false, r: 0, token: 0 };
    el._view = v;
    this.io.observe(el);
    return v;
  }

  applyZoom() {
    const z = this.z;
    for (const v of this.views) {
      const { w, h: hh } = v.page.size;
      v.el.style.width = w * z + 'px';
      v.el.style.height = hh * z + 'px';
      for (const L of [v.imgs, v.texts, v.tapes, v.over]) { L.style.width = w + 'px'; L.style.height = hh + 'px'; L.style.transform = `scale(${z})`; }
    }
    this.pagesEl.style.setProperty('--gap', GAP + 'px');
    this.pagesEl.style.setProperty('--iz', 1 / z);
    clearTimeout(this.rerenderT);
    this.rerenderT = setTimeout(() => { for (const v of this.views) if (v.rendered) this.renderView(v, true); }, 160);
    if (this.sel) this.drawSelection();
  }

  resFor(page) {
    const dpr = Math.min(devicePixelRatio || 1, 3);
    return Math.min(this.z * dpr, Math.sqrt(MAXPIX / (page.size.w * page.size.h)));
  }

  async renderView(v, force = false) {
    const r = this.resFor(v.page);
    if (v.rendered && !force && Math.abs(v.r - r) < 0.01) return;
    const { w, h: hh } = v.page.size;
    const W = Math.round(w * r), H = Math.round(hh * r);
    this.makeRoom(v, 2 * W * H);
    v.rendered = true;
    v.r = r;
    v.px = 2 * W * H;
    const token = ++v.token;
    v.el.classList.toggle('dark', this.isDark(v));
    this.layoutItems(v);
    // Tinte sofort, Hintergrund (evtl. PDF) danach
    v.ink.width = W; v.ink.height = H;
    this.redrawInk(v);
    if (v.page.pdf) {
      const tmp = document.createElement('canvas');
      try {
        await renderPDFPage(this.nb.id, v.page.pdf, tmp, r);
        if (token !== v.token || !v.rendered) return;
        v.bg.width = W; v.bg.height = H;
        v.bg.getContext('2d').drawImage(tmp, 0, 0, W, H);
      } catch (e) {
        console.warn(e);
        if (token !== v.token) return;
        v.bg.width = W; v.bg.height = H;
        const c = v.bg.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
        c.fillStyle = '#b33'; c.font = `${14 * r}px system-ui`; c.fillText('PDF-Seite konnte nicht geladen werden', 20 * r, 40 * r);
      } finally { tmp.width = tmp.height = 0; }
    } else {
      v.bg.width = W; v.bg.height = H;
      const c = v.bg.getContext('2d');
      c.setTransform(r, 0, 0, r, 0, 0);
      c.fillStyle = '#fff'; c.fillRect(0, 0, w, hh);
      drawPaper(c, v.page.paper, w, hh);
    }
  }
  isDark(v) { return !v.page.pdf && isDark(v.page.paper); }

  // Gibt weit entfernte Seiten frei, bis die neue Seite ins Budget passt.
  makeRoom(v, need) {
    const used = () => this.views.reduce((n, x) => n + (x.rendered && x !== v ? x.px || 0 : 0), 0);
    if (used() + need <= BUDGET) return;
    const cur = this.current ?? v.index;
    const far = this.views.filter(x => x.rendered && x !== v).sort((a, b) => Math.abs(b.index - cur) - Math.abs(a.index - cur));
    for (const x of far) {
      if (used() + need <= BUDGET) break;
      this.releaseView(x);
    }
  }

  releaseView(v) {
    if (!v.rendered) return;
    if (this.active?.v === v || this.sel?.v === v || v.texts.contains(document.activeElement)) return;
    v.rendered = false;
    v.token++;
    v.bg.width = v.bg.height = 0;
    v.ink.width = v.ink.height = 0;
    v.texts.innerHTML = '';
    v.imgs.innerHTML = '';
    v.tapes.innerHTML = '';
  }

  redrawInk(v, items = v.page.items) {
    const c = v.ink.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, v.ink.width, v.ink.height);
    c.setTransform(v.r, 0, 0, v.r, 0, 0);
    drawInk(c, items);
  }

  // Textfelder und Bilder als echte Elemente (Text bleibt scharf und lässt sich tippen).
  layoutItems(v) {
    const editing = document.activeElement?.closest?.('.tb')?.dataset.id;
    const texts = v.page.items.filter(i => i.type === 'text');
    const keep = new Set(texts.map(t => t.id));
    for (const el of $$('.tb', v.texts)) if (!keep.has(el.dataset.id)) el.remove();
    for (const t of texts) {
      let el = $(`.tb[data-id="${t.id}"]`, v.texts);
      if (!el) { el = this.makeTextEl(v, t); v.texts.append(el); }
      if (t.id !== editing) {
        const html = toHTML(t);
        if (el._html !== html) { el.innerHTML = html; el._html = html; }
        el.classList.toggle('blank', !t.text);
      }
      if (t.ph) el.dataset.ph = t.ph; else delete el.dataset.ph;
      Object.assign(el.style, { left: t.frame.x + 'px', top: t.frame.y + 'px', width: t.frame.w + 'px', fontSize: t.size + 'px', color: css(t.color), minHeight: lineHeight(t.size) + 'px' });
      el.contentEditable = String(this.tool === 'text');
    }
    const imgs = v.page.items.filter(i => i.type === 'image');
    const keepI = new Set(imgs.map(i => i.id));
    for (const el of $$('img', v.imgs)) if (!keepI.has(el.dataset.id)) el.remove();
    for (const im of imgs) {
      let el = $(`img[data-id="${im.id}"]`, v.imgs);
      if (!el) {
        el = document.createElement('img');
        el.dataset.id = im.id; el.alt = ''; el.draggable = false;
        v.imgs.append(el);
      }
      // Eine bearbeitete Mindmap behält ihren Platz, bekommt aber ein neues Bild.
      if (el._file !== im.file) {
        el._file = im.file;
        this.imageURL(im.file).then(u => { if (u && el._file === im.file) el.src = u; });
      }
      Object.assign(el.style, { left: im.frame.x + 'px', top: im.frame.y + 'px', width: im.frame.w + 'px', height: im.frame.h + 'px' });
    }
    // Mindmaps und Formeln: kleiner Knopf zum Bearbeiten an der Ecke
    const maps = imgs.filter(i => i.map || i.formula), keepM = new Set(maps.map(i => i.id));
    for (const el of $$('.map-edit', v.tapes)) if (!keepM.has(el.dataset.id)) el.remove();
    for (const im of maps) {
      let el = $(`.map-edit[data-id="${im.id}"]`, v.tapes);
      if (!el) {
        const name = im.map ? 'Mindmap bearbeiten' : 'Formel bearbeiten';
        el = h(`<button class="map-edit${im.map ? '' : ' small'}" data-a="map-edit" data-id="${im.id}" aria-label="${name}" title="${name}">${icon(im.map ? 'mindmap' : 'formula')}</button>`);
        v.tapes.append(el);
      }
      // Formeln: rechts daneben, damit der Knopf keine Zeile darüber verdeckt.
      const beside = !!im.formula && im.frame.x + im.frame.w + 6 + 28 / this.z < v.page.size.w;
      el.classList.toggle('beside', beside);
      if (beside) { el.classList.remove('in'); Object.assign(el.style, { left: im.frame.x + im.frame.w + 4 + 'px', top: im.frame.y + im.frame.h / 2 + 'px' }); continue; }
      // Über der Ecke, damit nichts verdeckt ist. Ganz oben auf der Seite ist dafür kein Platz.
      el.classList.toggle('in', im.frame.y < 42);
      Object.assign(el.style, { left: clamp(im.frame.x + im.frame.w, 40, v.page.size.w - 4) + 'px', top: clamp(im.frame.y, 4, v.page.size.h - 40) + 'px' });
    }
    // Abdeckband
    this.revealed ??= new Set();
    const tapes = v.page.items.filter(i => i.type === 'tape');
    const keepT = new Set(tapes.map(t => t.id));
    for (const el of $$('.tape', v.tapes)) if (!keepT.has(el.dataset.id)) el.remove();
    for (const t of tapes) {
      let el = $(`.tape[data-id="${t.id}"]`, v.tapes);
      if (!el) { el = document.createElement('div'); el.className = 'tape'; el.dataset.id = t.id; v.tapes.append(el); }
      Object.assign(el.style, { left: t.frame.x + 'px', top: t.frame.y + 'px', width: t.frame.w + 'px', height: t.frame.h + 'px' });
      el.style.setProperty('--c', css(t.color));
      el.classList.toggle('open', this.revealed.has(t.id));
    }
  }

  toggleTape(v, id, open = !this.revealed.has(id)) {
    if (open) this.revealed.add(id); else this.revealed.delete(id);
    $(`.tape[data-id="${id}"]`, v.tapes)?.classList.toggle('open', open);
  }

  allTapes(open) {
    const ids = this.nb.pages.flatMap(p => p.items.filter(i => i.type === 'tape').map(i => i.id));
    if (!ids.length) { toast('Auf diesem Heft klebt noch kein Abdeckband.'); return; }
    for (const v of this.views) for (const t of v.page.items) if (t.type === 'tape') this.toggleTape(v, t.id, open);
  }

  async imageURL(file) {
    if (!this.urls.has(file)) {
      this.urls.set(file, db.get('files', this.nb.id + '/' + file).then(b => b ? URL.createObjectURL(b) : null));
    }
    return this.urls.get(file);
  }

  // ---------- Werkzeuge ----------
  setTool(t) {
    if (!TOOLS.some(x => x.id === t)) t = 'stift';
    if (this.tool === 'lasso' && t !== 'lasso') this.clearSelection();
    if (this.tool === 'text' && t !== 'text') document.activeElement?.blur?.();
    this.tool = t;
    settings.tool = t;
    saveSettings();
    this.el.dataset.tool = t;
    for (const b of $$('.tool', this.el)) b.setAttribute('aria-pressed', String(b.dataset.tool === t));
    for (const v of this.views) if (v.rendered) for (const el of $$('.tb', v.texts)) el.contentEditable = String(t === 'text');
    this.renderOpts();
  }

  renderOpts() {
    const t = this.tool;
    let html = '';
    const sw = (col, on, kind) => `<button class="swatch ${kind === 'marker' ? 'mk' : ''}" data-color="${rgbaToHex(col)}" style="--c:${css(col)}" aria-label="Farbe ${rgbaToHex(col)}" aria-pressed="${on}"></button>`;
    if (t === 'stift' || t === 'marker' || t === 'form' || t === 'text') {
      const kind = t === 'marker' ? 'marker' : 'stift';
      const conf = t === 'text' ? settings.text : settings[kind];
      const pal = (kind === 'marker' ? MARKER : INK.concat(this.nb.pages.some(p => isDark(p.paper)) ? [WHITE] : [])).concat(settings.custom.filter(c => kind !== 'marker' || true));
      if (t === 'text') html += this.textOpts();
      html += `<div class="grp colors">${pal.map(col => sw(col, sameColor(col, conf.color), kind)).join('')}
        <label class="swatch pick" aria-label="Eigene Farbe" title="Eigene Farbe">${icon('palette')}<input type="color" value="${rgbaToHex(conf.color)}"></label></div>`;
      if (t === 'text') {
        html += '<span class="hint">Tippe auf die Seite, um ein Textfeld anzulegen. Mit dem Pencil kannst du auch direkt hineinschreiben (Handschrift wird Text).</span>';
      } else {
        const ws = settings[kind].widths;
        html += `<div class="grp widths">${ws.map((w, i) => `<button class="wbtn" data-w="${i}" aria-label="Strichstärke ${i + 1}" aria-pressed="${Math.abs(settings[kind].width - w) < 0.01}"><i style="--s:${Math.min(22, Math.max(3, kind === 'marker' ? w * 0.8 : w * 3))}px"></i></button>`).join('')}</div>`;
      }
      if (t === 'form') {
        html += `<div class="grp">${FORMS.map(f => `<button class="chip ic-chip" data-form="${f.id}" aria-pressed="${settings.form.shape === f.id}" title="${f.name}"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">${f.svg}</svg>${f.name}</button>`).join('')}</div>`;
      }
      if (t === 'stift' || t === 'marker') html += `<button class="chip" data-a="ruler" aria-pressed="${!!this.ruler}">${icon('ruler')}Lineal</button>`;
      if (t === 'stift') html += `<div class="grp seg">${NIBS.map(x => `<button class="chip" data-nib="${x.id}" title="${x.tip}" aria-pressed="${settings.nib === x.id}">${x.name}</button>`).join('')}</div>`;
      if (t === 'stift') html += `<button class="chip" data-a="hold" aria-pressed="${settings.holdShapes}" title="Strich am Ende kurz halten: wird zu Linie, Kreis, Dreieck oder Rechteck">Halten = Form</button>`;
      if (t === 'marker') html += `<button class="chip" data-a="mstraight" aria-pressed="${settings.marker.straight}" title="Am Ende kurz halten: der Strich wird gerade">Halten = gerade</button><span class="hint">Textmarker liegt immer unter der Schrift.</span>`;
    } else if (t === 'radierer') {
      const r = settings.radierer;
      html += `<div class="grp seg"><button class="chip" data-emode="strich" aria-pressed="${r.mode === 'strich'}">Ganze Striche</button><button class="chip" data-emode="genau" aria-pressed="${r.mode === 'genau'}">Genau</button></div>
        <div class="grp widths">${[8, 14, 28].map(s => `<button class="wbtn" data-esize="${s}" aria-label="Radiergröße ${s}" aria-pressed="${r.size === s}"><i class="ring" style="--s:${s * 0.7}px"></i></button>`).join('')}</div>
        <button class="chip" data-a="monly" aria-pressed="${r.markerOnly}">Nur Textmarker</button>
        <button class="chip" data-a="clear-page">${icon('trash')}Seite leeren</button>`;
    } else if (t === 'band') {
      html += `<div class="grp colors">${TAPES.map(col => `<button class="swatch mk tape-sw" data-tcolor="${rgbaToHex(col)}" style="--c:${css(col)}" aria-label="Bandfarbe" aria-pressed="${sameColor(col, settings.band.color)}"></button>`).join('')}</div>
        <button class="chip" data-a="tapes-open">Alle aufdecken</button><button class="chip" data-a="tapes-close">Alle abdecken</button>
        <span class="hint">Über eine Stelle ziehen, um sie abzudecken. Tippen deckt auf und wieder zu, auch mit dem Finger.</span>`;
    } else if (t === 'lasso') {
      html += `<span class="hint">Umkreise Striche, Text oder Bilder. Danach verschieben, größer ziehen, umfärben, kopieren oder löschen.</span>`;
      if (this.clip) html += `<button class="chip" data-a="paste">${icon('copy')}Einfügen</button>`;
    }
    this.opts.innerHTML = html;
    const pick = $('input[type=color]', this.opts);
    pick?.addEventListener('input', () => this.setColor(hexToRGBA(pick.value), false));
    pick?.addEventListener('change', () => this.setColor(hexToRGBA(pick.value), true));
  }

  setColor(col, remember) {
    const t = this.tool;
    if (t === 'text') {
      // Markierter Text bekommt die Farbe allein, sonst das ganze Feld.
      const sel = getSelection();
      if (this.editing && sel.rangeCount && !sel.isCollapsed && this.editing.el.contains(sel.anchorNode)) {
        document.execCommand('styleWithCSS', false, false);
        document.execCommand('foreColor', false, rgbaToHex(col));
        this.textInput(this.editing.v, this.editing.el);
      } else { settings.text.color = col; this.applyToFocusedText({ color: col }); }
    } else settings[t === 'marker' ? 'marker' : 'stift'].color = col;
    if (remember && !INK.concat(MARKER, settings.custom).some(c => sameColor(c, col))) {
      settings.custom = [col, ...settings.custom].slice(0, 4);
    }
    saveSettings();
    if (remember) this.renderOpts();
    else for (const b of $$('.swatch[data-color]', this.opts)) b.setAttribute('aria-pressed', String(b.dataset.color === rgbaToHex(col)));
  }

  onClick(e) {
    if (this.swallowClick) { this.swallowClick = false; e.stopPropagation(); e.preventDefault(); return; }
    const b = e.target.closest('button');
    if (!b || !this.el.contains(b)) return;
    if (b.dataset.tool) { this.setTool(b.dataset.tool); return; }
    if (b.dataset.color) { this.setColor(hexToRGBA(b.dataset.color), false); return; }
    if (b.dataset.w) {
      const kind = this.tool === 'marker' ? 'marker' : 'stift';
      settings[kind].width = settings[kind].widths[+b.dataset.w];
      saveSettings(); this.renderOpts(); return;
    }
    if (b.dataset.form) { settings.form.shape = b.dataset.form; saveSettings(); this.renderOpts(); return; }
    if (b.dataset.emode) { settings.radierer.mode = b.dataset.emode; saveSettings(); this.renderOpts(); return; }
    if (b.dataset.tcolor) { settings.band.color = hexToRGBA(b.dataset.tcolor); saveSettings(); this.renderOpts(); return; }
    if (b.dataset.esize) { settings.radierer.size = +b.dataset.esize; saveSettings(); this.renderOpts(); return; }
    if (b.dataset.navmode) {
      this.navMode = b.dataset.navmode;
      for (const x of $$('[data-navmode]', this.navEl)) x.setAttribute('aria-pressed', String(x === b));
      this.refreshNav(); return;
    }
    if (b.dataset.nib) { settings.nib = b.dataset.nib; saveSettings(); this.renderOpts(); return; }
    if (b.dataset.fmt) { this.format(b.dataset.fmt); return; }
    if (b.dataset.nav !== undefined) { this.scrollToPage(+b.dataset.nav); return; }
    const a = b.dataset.a;
    switch (a) {
      case 'back': this.close(); break;
      case 'rename': this.rename(); break;
      case 'undo': this.undo(); break;
      case 'redo': this.redo(); break;
      case 'finger':
        settings.fingerDraw = !settings.fingerDraw; saveSettings(); this.updateFingerBtn();
        toast(settings.fingerDraw ? 'Finger zeichnet jetzt. Scrollen und Zoomen mit zwei Fingern.' : 'Nur der Stift zeichnet. Mit dem Finger scrollst du.');
        break;
      case 'nav': this.toggleNav(); break;
      case 'insert': this.insertMenu(b); break;
      case 'map-edit': this.editMap(b.closest('.page')._view, b.dataset.id); break;
      case 'ruler': this.toggleRuler(); break;
      case 'tsize-': case 'tsize+': this.stepSize(a === 'tsize+' ? 1 : -1); break;
      case 'tsizes': this.sizeList(b); break;
      case 'page-title': this.pageTitle(+b.dataset.i); break;
      case 'add-page': this.addPage(); break;
      case 'more': this.moreMenu(b); break;
      case 'hold': settings.holdShapes = !settings.holdShapes; saveSettings(); this.renderOpts(); break;
      case 'mstraight': settings.marker.straight = !settings.marker.straight; saveSettings(); this.renderOpts(); break;
      case 'monly': settings.radierer.markerOnly = !settings.radierer.markerOnly; saveSettings(); this.renderOpts(); break;
      case 'clear-page': this.clearPage(); break;
      case 'tapes-open': this.allTapes(true); break;
      case 'tapes-close': this.allTapes(false); break;
      case 'paste': this.paste(); break;
      case 'page-menu': this.pageMenu(b, +b.dataset.i); break;
      case 'mark': this.toggleMark(+b.dataset.i); break;
    }
  }

  updateFingerBtn() {
    $('[data-a=finger]', this.el).setAttribute('aria-pressed', String(settings.fingerDraw));
    this.scroller.classList.toggle('finger', settings.fingerDraw);
  }

  // ---------- Eingabe: Stift, Finger, Maus ----------
  bindInput() {
    const s = this.scroller;
    s.addEventListener('pointerdown', e => this.down(e));
    s.addEventListener('pointermove', e => this.move(e));
    s.addEventListener('pointerup', e => this.up(e));
    s.addEventListener('pointercancel', e => this.up(e, true));
    s.addEventListener('contextmenu', e => { if (e.target.closest('.page')) e.preventDefault(); });

    // Touch-Ereignisse: Stift-Berührungen dürfen nicht scrollen; zwei Finger = Zoom und Verschieben.
    s.addEventListener('touchstart', e => {
      this.gestStart(e);
      const stylus = [...e.touches].some(t => t.touchType === 'stylus');
      const fingers = [...e.touches].filter(t => t.touchType !== 'stylus');
      if (fingers.length >= 2 && !stylus) {
        e.preventDefault();
        if (this.active && this.active.pointerType === 'touch') this.cancelActive();
        this.startPinch(fingers[0], fingers[1]);
        return;
      }
      if (stylus) { e.preventDefault(); return; }
      if (e.target.closest('.sel, .tb-bar, .tb-grip')) { e.preventDefault(); return; }
      if (settings.fingerDraw && e.target.closest('.page') && this.tool !== 'text') e.preventDefault();
    }, { passive: false });
    s.addEventListener('touchmove', e => {
      this.gestMove(e);
      if (this.pinch) {
        e.preventDefault();
        const f = [...e.touches].filter(t => t.touchType !== 'stylus');
        if (f.length >= 2) this.movePinch(f[0], f[1]);
        return;
      }
      if ([...e.touches].some(t => t.touchType === 'stylus') || this.active || (settings.fingerDraw && this.tool !== 'text')) e.preventDefault();
    }, { passive: false });
    const endT = e => {
      if (this.pinch && [...e.touches].filter(t => t.touchType !== 'stylus').length < 2) this.endPinch();
      this.gestEnd(e);
    };
    s.addEventListener('touchend', endT);
    s.addEventListener('touchcancel', endT);
    // Safari: eigenes Zoomen der Webseite verhindern; am Mac-Trackpad damit zoomen.
    for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) {
      s.addEventListener(ev, e => {
        e.preventDefault();
        if (this.pinch && this.pinch.touch) return;
        if (ev === 'gesturestart') this.startPinch({ clientX: e.clientX, clientY: e.clientY }, null, true);
        else if (ev === 'gesturechange' && this.pinch) this.movePinch(null, null, e.scale);
        else if (this.pinch) this.endPinch();
      }, { passive: false });
    }
    s.addEventListener('wheel', e => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      this.zoomAround(this.z * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY);
    }, { passive: false });
  }

  // Zwei Finger kurz tippen = Rückgängig, drei Finger = Wiederholen.
  // Nicht, wenn gerade der Stift im Spiel war (aufliegende Hand) oder die Finger sich bewegt haben (Zoomen).
  gestStart(e) {
    const now = Date.now();
    const fingers = [...e.touches].filter(t => t.touchType !== 'stylus');
    if (!this.gest) this.gest = { t: now, max: 0, start: new Map(), moved: false, ok: now - (this.lastPen || 0) > 1500 };
    const g = this.gest;
    if (fingers.length < e.touches.length) g.ok = false;
    if (now - g.t > 220) g.ok = false;
    for (const t of e.changedTouches) {
      g.start.set(t.identifier, [t.clientX, t.clientY]);
      if ((t.radiusX || 0) > 30) g.ok = false; // große Auflagefläche: Handballen
    }
    g.max = Math.max(g.max, fingers.length);
  }
  gestMove(e) {
    const g = this.gest;
    if (!g || g.moved) return;
    for (const t of e.changedTouches) {
      const p = g.start.get(t.identifier);
      if (p && Math.hypot(t.clientX - p[0], t.clientY - p[1]) > 12) g.moved = true;
    }
  }
  gestEnd(e) {
    const g = this.gest;
    if (!g || e.touches.length) return;
    this.gest = null;
    if (e.type !== 'touchend' || !g.ok || g.moved || g.max < 2 || Date.now() - g.t > 350 || Date.now() - (this.lastPen || 0) < 1500) return;
    if (g.max === 2) { if (this.undoStack.length) { this.undo(); toast('Rückgängig', 900); } }
    else if (this.redoStack.length) { this.redo(); toast('Wiederholt', 900); }
  }

  viewFor(e) {
    const el = e.target.closest?.('.page');
    if (el) return el._view;
    // Start auf dem Lineal: Seite darunter suchen
    if (e.target.closest?.('.ruler')) return this.views.find(v => { const r = v.el.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; }) || null;
    return null;
  }

  toPage(v, e) {
    const r = v.el.getBoundingClientRect();
    return [(e.clientX - r.left) / this.z, (e.clientY - r.top) / this.z];
  }

  draws(e) {
    if (e.pointerType === 'pen') return true;
    if (e.pointerType === 'mouse') return e.button === 0;
    return settings.fingerDraw;
  }

  // Hängengebliebene Gesten aufräumen (z. B. wenn iPadOS ein „pointerup“ verschluckt hat).
  resetInput() {
    if (this.active) this.cancelActive();
    if (this.pinch) this.endPinch();
    if (this.selDrag) this.endSelDrag();
    this.tap = null;
    this.gest = null;
  }

  down(e) {
    const now = Date.now();
    if (e.pointerType === 'pen') { this.sawPen = true; this.lastPen = now; }
    if (this.pinch && now - this.pinch.lastT > 1200) this.endPinch();
    if (this.active && now - this.active.lastT > 1500) this.cancelActive();
    if (this.selDrag && now - this.selDrag.lastT > 1500) this.endSelDrag();
    if (this.pinch) return;
    const tgt = e.target;
    if (tgt.closest('.tb-bar, .tb-grip, .tb-width')) return; // eigene Griffe
    this.mapTap = null; // ein zweiter Finger macht aus dem Antippen eine Geste
    const me = tgt.closest('.map-edit');
    if (me && !this.passChip) { this.mapTap = { id: e.pointerId, item: me.dataset.id, v: me.closest('.page')._view, x: e.clientX, y: e.clientY, t: now }; return; }
    if (tgt.closest('.sel')) { this.startSelDrag(e); return; }
    // Tippen auf Abdeckband: aufdecken / zudecken. Der Stift schreibt auf aufgedecktem Band ganz normal.
    const tapeEl = tgt.closest('.tape');
    if (tapeEl && this.tool !== 'radierer' && this.tool !== 'lasso') {
      const drawing = this.draws(e) && this.tool !== 'band' && this.tool !== 'text';
      if (!drawing || !tapeEl.classList.contains('open')) {
        this.tapeTap = { id: e.pointerId, tape: tapeEl.dataset.id, v: tapeEl.closest('.page')._view, x: e.clientX, y: e.clientY, t: now };
        if (!drawing && this.tool !== 'band') { if (e.pointerType !== 'touch') e.preventDefault(); return; }
      }
    }
    if (this.tool === 'text') {
      if (tgt.closest('.tb')) return;
      const v = this.viewFor(e);
      if (!v) return;
      this.tap = { x: e.clientX, y: e.clientY, t: Date.now(), v, id: e.pointerId };
      if (e.pointerType !== 'touch') e.preventDefault();
      return;
    }
    if (!this.draws(e)) {
      // Finger tippt auf eine Mindmap: bearbeiten. Nicht beim Anhalten nach dem Scrollen oder mit aufliegender Hand.
      const mv = e.pointerType === 'touch' && e.isPrimary && now - (this.lastPen || 0) > 1500 && now - (this.scrollT || 0) > 250 && this.viewFor(e);
      const mi = mv && this.imageAt(mv, this.toPage(mv, e));
      if (mi?.map || mi?.formula) { this.mapTap = { id: e.pointerId, item: mi.id, v: mv, x: e.clientX, y: e.clientY, t: now }; return; }
      if (e.pointerType === 'touch' && !this.sawPen && !this.fingerHintShown && this.tool !== 'lasso') {
        this.fingerHintShown = true;
        setTimeout(() => { if (!this.sawPen) toast('Kein Stift? Tippe oben auf die Hand, dann zeichnet dein Finger.', 4200); }, 600);
      }
      return;
    }
    if (this.active) {
      // Stift schlägt Finger (Handballen), sonst nur ein Strich gleichzeitig
      if (e.pointerType === 'pen' && this.active.pointerType !== 'pen') this.cancelActive();
      else return;
    }
    const v = this.viewFor(e);
    if (!v) { if (this.tool === 'lasso') this.clearSelection(); return; }
    e.preventDefault();
    try { this.scroller.setPointerCapture(e.pointerId); } catch { /* egal */ }
    if (this.tool !== 'lasso') this.clearSelection();
    const p = this.toPage(v, e);
    const a = { id: e.pointerId, pointerType: e.pointerType, v, before: v.page.items, start: p, last: p, lastT: Date.now() };
    this.active = a;
    this.attachLive(v);
    if (this.tool === 'stift' || this.tool === 'marker') {
      const kind = this.tool;
      const conf = settings[kind];
      a.stroke = { type: 'stroke', points: [p], color: kind === 'stift' ? colorOn(v.page, conf.color) : { ...conf.color }, width: conf.width, kind };
      a.rule = this.ruler?.snap(e, conf.width * this.z / 2);
      if (a.rule) {
        const q = this.toPage(v, a.rule(e));
        a.stroke.points = [q, q];
        a.stroke.straight = true;
        this.drawLive();
        return;
      }
      if (kind === 'stift') { const w0 = this.nibWidth(a, e, p, null); if (w0 !== null) a.stroke.pressure = [w0]; }
      this.drawLive();
      this.armHold();
    } else if (this.tool === 'form') {
      a.stroke = { type: 'stroke', points: [p, p], color: colorOn(v.page, settings.stift.color), width: settings.stift.width, kind: 'stift', straight: true };
    } else if (this.tool === 'radierer') {
      a.erased = false;
      this.eraseAt(v, p, p);
      this.showEraser(v, p);
    } else if (this.tool === 'lasso') {
      this.clearSelection();
      a.lasso = [p];
    } else if (this.tool === 'band') {
      a.rect = { x: p[0], y: p[1], w: 0, h: 0 };
    }
  }

  pressure(e) { return clamp(e.pressure || 0.5, 0.05, 1); }

  // Breite je Stiftart, umgerechnet in den gespeicherten „Druck“ (Breite = Stärke × (0,35 + 1,1 × Druck)).
  // null = gleichmäßig breit.
  nibWidth(a, e, p, last) {
    const pen = e.pointerType === 'pen' && e.pressure > 0;
    const f = w => (w - 0.35) / 1.1;
    if (settings.nib === 'kugel') return null;
    if (settings.nib === 'pinsel') {
      let w;
      if (pen) w = 0.2 + 2.8 * Math.pow(this.pressure(e), 1.6);
      else {
        // Finger und Maus haben keinen Druck: schnell = dünn, langsam = dick
        const t = e.timeStamp || performance.now();
        const v = last ? Math.hypot(p[0] - last[0], p[1] - last[1]) / Math.max(1, t - (a.nt || t)) : 0;
        a.nt = t;
        w = last ? clamp(2 - v * 1.6, 0.35, 2) : 0.6;
      }
      a.nw = a.nw === undefined ? w : a.nw + (w - a.nw) * 0.3;
      return f(a.nw);
    }
    if (settings.nib === 'feder') {
      const w = last ? 0.3 + 1.9 * Math.abs(Math.sin(Math.atan2(p[1] - last[1], p[0] - last[0]) + Math.PI / 4)) : 1;
      a.nw = a.nw === undefined ? w : a.nw + (w - a.nw) * 0.35;
      return f(a.nw);
    }
    return pen ? this.pressure(e) : null;
  }

  move(e) {
    // Mit dem Stift über den kleinen Knopf an Mindmap oder Formel geschrieben: das ist ein Strich, kein Antippen.
    const m = this.mapTap;
    if (m && m.id === e.pointerId && e.pointerType === 'pen' && this.draws(e) && Math.hypot(e.clientX - m.x, e.clientY - m.y) >= 8) {
      this.passChip = true;
      try { this.down(e); } finally { this.passChip = false; }
    }
    const a = this.active;
    if (this.tool === 'radierer' && !a && (e.pointerType === 'mouse' || e.pointerType === 'pen')) {
      const v = this.viewFor(e);
      if (v) this.showEraser(v, this.toPage(v, e)); else this.hideEraser();
    }
    if (this.selDrag && this.selDrag.id === e.pointerId) { this.moveSelDrag(e); return; }
    if (!a || a.id !== e.pointerId) return;
    e.preventDefault();
    a.lastT = Date.now();
    if (e.pointerType === 'pen') this.lastPen = a.lastT;
    const evs = e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e];
    const v = a.v;
    for (const ce of evs) {
      const p = this.toPage(v, ce);
      if (a.rule) { a.stroke.points = [a.stroke.points[0], this.toPage(v, a.rule(ce))]; a.last = p; continue; }
      if (a.stroke && this.tool !== 'form') {
        if (a.snapped) {
          if (a.snapped === 'linie') { a.stroke.points = snapLine(a.stroke.points[0], p); }
          continue;
        }
        const last = a.stroke.points[a.stroke.points.length - 1];
        if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.35) continue;
        a.stroke.points.push(p);
        if (a.stroke.pressure) a.stroke.pressure.push(this.nibWidth(a, ce, p, last) ?? a.stroke.pressure[a.stroke.pressure.length - 1]);
        if (Math.hypot(p[0] - a.holdAt[0], p[1] - a.holdAt[1]) > 2.5) this.armHold(p);
      } else if (this.tool === 'form') {
        a.stroke.points = shapePoints(settings.form.shape, a.start, p);
      } else if (this.tool === 'radierer') {
        this.eraseAt(v, a.last, p);
        this.showEraser(v, p);
      } else if (a.lasso) {
        a.lasso.push(p);
      } else if (a.rect) {
        a.rect = { x: Math.min(a.start[0], p[0]), y: Math.min(a.start[1], p[1]), w: Math.abs(p[0] - a.start[0]), h: Math.abs(p[1] - a.start[1]) };
      }
      a.last = p;
    }
    this.drawLive();
  }

  armHold(p) {
    const a = this.active;
    if (!a) return;
    a.holdAt = p || a.start;
    clearTimeout(a.holdT);
    const on = a.stroke?.kind === 'marker' ? settings.marker.straight : settings.holdShapes;
    if (!on) return;
    a.holdT = setTimeout(() => {
      if (this.active !== a || a.snapped) return;
      const res = recognize(a.stroke.points, { lineOnly: a.stroke.kind === 'marker' });
      if (!res) return;
      a.snapped = res.type;
      a.stroke.points = res.points;
      a.stroke.straight = true;
      delete a.stroke.pressure;
      this.drawLive();
    }, 480);
  }

  up(e, cancelled = false) {
    if (this.selDrag && this.selDrag.id === e.pointerId) { this.endSelDrag(); return; }
    if (this.mapTap && this.mapTap.id === e.pointerId) {
      const m = this.mapTap;
      this.mapTap = null;
      if (!cancelled && Math.hypot(e.clientX - m.x, e.clientY - m.y) < 8 && Date.now() - m.t < 500) this.editMap(m.v, m.item);
      return;
    }
    if (this.tapeTap && this.tapeTap.id === e.pointerId) {
      const tt = this.tapeTap;
      this.tapeTap = null;
      if (!cancelled && Math.hypot(e.clientX - tt.x, e.clientY - tt.y) < 8 && Date.now() - tt.t < 500) {
        const a = this.active;
        if (a && a.id === e.pointerId) { clearTimeout(a.holdT); this.active = null; this.clearLive(); this.detachLive(); }
        this.toggleTape(tt.v, tt.tape);
        return;
      }
    }
    if (this.tap && this.tap.id === e.pointerId) {
      const t = this.tap; this.tap = null;
      if (!cancelled && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 10 && Date.now() - t.t < 600) this.newTextAt(t.v, this.toPage(t.v, e));
      return;
    }
    const a = this.active;
    if (!a || a.id !== e.pointerId) return;
    clearTimeout(a.holdT);
    this.active = null;
    const v = a.v;
    this.clearLive();
    // Abgebrochen (iPadOS meldet das z. B. bei Systemgesten): ein Stift-Strich bleibt trotzdem erhalten.
    const keep = a.pointerType === 'pen' && a.stroke && a.stroke.points.length > 2 && this.tool !== 'form';
    if (cancelled && !keep && (this.tool === 'stift' || this.tool === 'marker' || this.tool === 'form' || this.tool === 'band')) { this.detachLive(); return; }
    if (a.stroke) {
      const s = a.stroke;
      if (this.tool === 'form' && Math.hypot(s.points[0][0] - s.points[s.points.length - 1][0], s.points[0][1] - s.points[s.points.length - 1][1]) < 2 && s.points.length < 6) { this.detachLive(); return; }
      const item = strokeItem(s);
      this.commit(v, a.before, [...v.page.items, item], { full: s.kind === 'marker' });
    } else if (this.tool === 'radierer') {
      this.hideEraser();
      if (a.erased) this.commit(v, a.before, v.page.items, { full: true, already: true });
    } else if (a.lasso) {
      this.finishLasso(v, a.lasso);
    } else if (a.rect) {
      const r = { ...a.rect };
      // nur gezogen (Linie statt Rechteck): Band mit fester Höhe, wie ein Klebestreifen
      if (r.h < 12 && r.w >= 16) { r.y -= (20 - r.h) / 2; r.h = 20; }
      else if (r.w < 12 && r.h >= 16) { r.x -= (20 - r.w) / 2; r.w = 20; }
      if (r.w >= 12 && r.h >= 12) {
        const t = { id: uuid(), type: 'tape', frame: r, color: { ...settings.band.color } };
        this.commit(v, a.before, [...v.page.items, t], { full: false });
      }
    }
    this.detachLive();
  }

  cancelActive() {
    const a = this.active;
    if (!a) return;
    clearTimeout(a.holdT);
    if (this.tool === 'radierer' && a.erased) { a.v.page.items = a.before; this.redrawInk(a.v); this.layoutItems(a.v); }
    this.active = null;
    this.clearLive();
    this.detachLive();
  }

  // ---------- Live-Ebene ----------
  attachLive(v) {
    const r = v.r || this.resFor(v.page);
    const W = Math.round(v.page.size.w * r), H = Math.round(v.page.size.h * r);
    if (this.live.width !== W || this.live.height !== H) { this.live.width = W; this.live.height = H; }
    this.live.classList.toggle('mk', this.tool === 'marker');
    this.live._r = r;
    v.el.append(this.live);
  }
  detachLive() { this.live.remove(); }
  clearLive() { const c = this.live.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.live.width, this.live.height); }

  drawLive() {
    if (this.liveRAF) return;
    this.liveRAF = requestAnimationFrame(() => {
      this.liveRAF = 0;
      const a = this.active;
      if (!a) return;
      const c = this.live.getContext('2d');
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, this.live.width, this.live.height);
      c.setTransform(this.live._r, 0, 0, this.live._r, 0, 0);
      if (a.stroke) drawStroke(c, a.stroke);
      if (a.rect) { c.fillStyle = css(settings.band.color, 0.85); c.fillRect(a.rect.x, a.rect.y, a.rect.w, a.rect.h); }
      if (a.lasso) {
        c.save();
        c.setLineDash([5, 5]);
        c.lineWidth = 1.4;
        c.strokeStyle = '#1f6f54';
        c.fillStyle = 'rgba(31,111,84,0.06)';
        c.beginPath();
        a.lasso.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]));
        c.closePath(); c.fill(); c.stroke();
        c.restore();
      }
    });
  }

  showEraser(v, p) {
    if (!this.eraserEl) { this.eraserEl = h('<div class="eraser-cursor"></div>'); }
    if (this.eraserEl.parentNode !== v.over) v.over.append(this.eraserEl);
    const s = settings.radierer.size;
    Object.assign(this.eraserEl.style, { width: s + 'px', height: s + 'px', left: p[0] - s / 2 + 'px', top: p[1] - s / 2 + 'px' });
  }
  hideEraser() { this.eraserEl?.remove(); }

  // ---------- Ändern + Rückgängig ----------
  commit(v, before, after, { full = true, already = false } = {}) {
    v.page.items = after;
    this.push({ kind: 'items', page: v.page, before, after });
    if (!already || full) {
      const last = after[after.length - 1];
      if (!full && after.length === before.length + 1 && v.rendered && last.type === 'stroke' && last.kind !== 'marker') {
        const c = v.ink.getContext('2d'); c.setTransform(v.r, 0, 0, v.r, 0, 0); drawStroke(c, last);
      } else this.redrawInk(v);
    }
    this.layoutItems(v);
    this.changed(v.page);
  }

  push(op) {
    this.undoStack.push(op);
    if (this.undoStack.length > 200) this.undoStack.shift();
    this.redoStack = [];
    this.updateUndo();
  }

  changed(page) {
    lib.touch(this.nb, { thumb: page === this.nb.pages[0] });
    if (page) this.dirtyThumb(page);
  }

  apply(op, dir) {
    if (op.kind === 'items') {
      op.page.items = dir < 0 ? op.before : op.after;
      const v = this.views.find(x => x.page === op.page);
      if (v) { if (v.rendered) { this.redrawInk(v); this.layoutItems(v); } this.scrollIntoViewIfNeeded(v); }
      this.changed(op.page);
    } else if (op.kind === 'pages') {
      this.nb.pages = dir < 0 ? op.before : op.after;
      this.layout();
      this.changed(this.nb.pages[0]);
    } else if (op.kind === 'props') {
      // Papier, Format und ggf. umgefärbte Schrift, für eine oder alle Seiten
      for (const c of op.list) Object.assign(c.page, dir < 0 ? c.before : c.after);
      this.applyZoom();
      if (this.fitOnResize) this.setZoom(this.fitZoom());
      for (const v of this.views) if (v.rendered && op.list.some(c => c.page === v.page)) this.renderView(v, true);
      this.refreshNav();
      this.renderOpts();
      for (const c of op.list) this.changed(c.page);
    }
  }

  undo() {
    document.activeElement?.blur?.();
    const op = this.undoStack.pop();
    if (!op) return;
    this.clearSelection();
    this.apply(op, -1);
    this.redoStack.push(op);
    this.updateUndo();
  }
  redo() {
    const op = this.redoStack.pop();
    if (!op) return;
    this.clearSelection();
    this.apply(op, 1);
    this.undoStack.push(op);
    this.updateUndo();
  }
  updateUndo() {
    $('[data-a=undo]', this.el).disabled = !this.undoStack.length;
    $('[data-a=redo]', this.el).disabled = !this.redoStack.length;
  }

  scrollIntoViewIfNeeded(v) {
    const r = v.el.getBoundingClientRect(), s = this.scroller.getBoundingClientRect();
    if (r.bottom < s.top || r.top > s.bottom) this.scrollToPage(v.index);
  }

  // ---------- Radierer ----------
  eraseAt(v, a, b) {
    const R = settings.radierer.size / 2;
    const onlyM = settings.radierer.markerOnly;
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (R * 0.6)));
    const pts = Array.from({ length: steps + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / steps, a[1] + (b[1] - a[1]) * i / steps]);
    let changed = false;
    const out = [];
    let tapes = false;
    for (const it of v.page.items) {
      if (it.type === 'tape' && !onlyM) {
        const f = it.frame;
        if (pts.some(p => p[0] > f.x - R && p[0] < f.x + f.w + R && p[1] > f.y - R && p[1] < f.y + f.h + R)) { changed = tapes = true; continue; }
      }
      if (it.type !== 'stroke' || (onlyM && it.kind !== 'marker') || !pts.some(p => strokeNear(it, p[0], p[1], R))) { out.push(it); continue; }
      changed = true;
      if (settings.radierer.mode === 'strich') continue;
      out.push(...splitStroke(it, pts, R));
    }
    if (changed) {
      v.page.items = out;
      this.active.erased = true;
      this.redrawInk(v);
      if (tapes) this.layoutItems(v);
    }
  }

  clearPage() {
    const v = this.currentView();
    if (!v || !v.page.items.length) return;
    this.commit(v, v.page.items, [], { full: true });
    toast('Seite geleert. „Rückgängig“ holt alles zurück.');
  }

  // ---------- Lasso und Auswahl ----------
  // Oberstes Bild unter einem Punkt
  imageAt(v, p) {
    return v.page.items.findLast(i => i.type === 'image' && p[0] >= i.frame.x && p[1] >= i.frame.y && p[0] <= i.frame.x + i.frame.w && p[1] <= i.frame.y + i.frame.h) || null;
  }

  finishLasso(v, poly) {
    // Nur getippt statt umkreist: das Bild, den Sticker oder die Mindmap darunter auswählen
    const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
    if (Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * this.z < 8) {
      const im = this.imageAt(v, poly[0]);
      if (im) { this.sel = { v, ids: new Set([im.id]) }; this.drawSelection(); }
      return;
    }
    if (poly.length < 3) return;
    const ids = new Set();
    for (const it of v.page.items) {
      if (it.type === 'stroke') {
        let inside = 0;
        for (const p of it.points) if (pointInPoly(p, poly)) inside++;
        if (inside / it.points.length >= 0.5) ids.add(it.id);
      } else {
        const b = it.frame;
        if (pointInPoly([b.x + b.w / 2, b.y + Math.min(b.h, 20) / 2], poly)) ids.add(it.id);
      }
    }
    if (!ids.size) return;
    this.sel = { v, ids };
    this.drawSelection();
  }

  selItems() { return this.sel ? this.sel.v.page.items.filter(i => this.sel.ids.has(i.id)) : []; }

  selBounds() {
    const bs = this.selItems().map(itemBounds);
    if (!bs.length) return null;
    const x0 = Math.min(...bs.map(b => b.x)), y0 = Math.min(...bs.map(b => b.y));
    const x1 = Math.max(...bs.map(b => b.x + b.w)), y1 = Math.max(...bs.map(b => b.y + b.h));
    return { x: x0 - 4, y: y0 - 4, w: x1 - x0 + 8, h: y1 - y0 + 8 };
  }

  drawSelection() {
    $$('.sel, .selbar').forEach(e => e.remove());
    if (!this.sel) return;
    const b = this.selBounds();
    if (!b) { this.sel = null; return; }
    const { v } = this.sel;
    const z = this.z;
    const box = h(`<div class="sel" style="left:${b.x * z}px;top:${b.y * z}px;width:${b.w * z}px;height:${b.h * z}px"><span class="handle" aria-label="Größe ändern"></span></div>`);
    v.el.append(box);
    const only = this.selItems(), map = only.length === 1 && (only[0].map || only[0].formula);
    const cols = map ? [] : INK.concat(settings.custom).slice(0, 8);
    const bar = h(`<div class="selbar" style="left:${b.x * z + b.w * z / 2}px;top:${b.y * z}px">
      ${cols.map(c => `<button class="swatch sm" data-scol="${rgbaToHex(c)}" style="--c:${css(c)}" aria-label="Umfärben"></button>`).join('')}
      ${map ? `<button class="txt" data-sa="map">${icon(only[0].map ? 'mindmap' : 'formula')}<span>Bearbeiten</span></button>` : ''}
      <span class="sep"></span>
      <button data-sa="card" title="Als Lernkarte">${icon('cards')}</button>
      <button data-sa="tpl" title="Als Vorlage sichern" aria-label="Als Vorlage sichern">${icon('star')}</button>
      <button data-sa="copy" title="Kopieren">${icon('copy')}</button>
      <button data-sa="dup" title="Duplizieren">${icon('plus')}</button>
      <button data-sa="del" class="danger" title="Löschen">${icon('trash')}</button>
    </div>`);
    v.el.append(bar);
    if (b.y * z < 60) bar.classList.add('below'), bar.style.top = (b.y + b.h) * z + 'px';
    // Leiste immer ganz sichtbar halten (nicht über den Bildschirmrand hinaus)
    const sr = this.scroller.getBoundingClientRect(), br = bar.getBoundingClientRect();
    const dx = br.left < sr.left + 8 ? sr.left + 8 - br.left : br.right > sr.right - 8 ? sr.right - 8 - br.right : 0;
    if (dx) bar.style.left = parseFloat(bar.style.left) + dx + 'px';
    bar.addEventListener('pointerdown', e => e.stopPropagation());
    bar.addEventListener('click', e => {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.dataset.sa === 'map') this.editMap(v, only[0].id);
      else if (btn.dataset.scol) this.recolorSel(hexToRGBA(btn.dataset.scol));
      else if (btn.dataset.sa === 'del') this.deleteSel();
      else if (btn.dataset.sa === 'dup') this.duplicateSel();
      else if (btn.dataset.sa === 'card') this.makeCard();
      else if (btn.dataset.sa === 'tpl') this.saveTemplate();
      else if (btn.dataset.sa === 'copy') { this.clip = structuredClone(this.selItems()); toast('Kopiert. Mit „Einfügen“ auf jede Seite legen.'); this.renderOpts(); }
    });
  }

  // ---------- Lernkarte aus der Auswahl ----------
  async makeCard() {
    if (!this.sel) return;
    const v = this.sel.v, page = v.page;
    const items = this.selItems().filter(i => i.type !== 'tape');
    if (!items.length) return;
    const typed = items.filter(i => i.type === 'text' && i.text.trim()).sort((a, b) => a.frame.y - b.frame.y).map(i => i.text.trim());
    const ink = items.some(i => i.type === 'stroke' && i.kind !== 'marker');
    const visual = ink || items.some(i => i.type === 'image') || !!page.pdf;
    let image = null;
    if (visual) {
      const b = busy('Ausschnitt wird erstellt …');
      try { image = await this.snapshot(page, items); } catch (e) { console.error(e); } finally { b.done(); }
    }
    const [f, bk] = splitCardText(typed.join('\n'));
    await cardDialog(null, null, {
      image, imageSide: 'hinten', front: visual ? '' : f, back: visual ? '' : bk,
      source: { notebook: this.nb.id, page: v.index }, folder: this.nb.folder, deckName: this.nb.title,
    });
  }

  // Bild eines Ausschnitts: nur die gewählten Dinge, bei PDF-Seiten mit dem PDF darunter.
  async snapshot(page, items, maxPx = 0) {
    const bs = items.map(itemBounds);
    const x0 = Math.max(0, Math.min(...bs.map(b => b.x)) - 10), y0 = Math.max(0, Math.min(...bs.map(b => b.y)) - 10);
    const x1 = Math.min(page.size.w, Math.max(...bs.map(b => b.x + b.w)) + 10), y1 = Math.min(page.size.h, Math.max(...bs.map(b => b.y + b.h)) + 10);
    if (x1 - x0 < 2 || y1 - y0 < 2) return null;
    let sc = Math.min(3, Math.sqrt(4e6 / ((x1 - x0) * (y1 - y0))), Math.sqrt(8e6 / (page.size.w * page.size.h)));
    if (maxPx) sc = Math.min(sc, maxPx / Math.max(x1 - x0, y1 - y0));
    const cv = document.createElement('canvas');
    cv.width = Math.round((x1 - x0) * sc); cv.height = Math.round((y1 - y0) * sc);
    const ctx = cv.getContext('2d');
    ctx.translate(-x0 * sc, -y0 * sc);
    let bg = null;
    if (page.pdf) { bg = document.createElement('canvas'); try { await renderPDFPage(this.nb.id, page.pdf, bg, sc); } catch { bg = null; } }
    const images = await lib.imagesOf(this.nb, [{ items }]);
    renderPage(ctx, { ...page, items, paper: isDark(page.paper) ? page.paper : 'blanko' }, sc, { bg, images });
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    cv.width = cv.height = 0;
    if (bg) bg.width = bg.height = 0;
    for (const im of Object.values(images)) im.close?.();
    return blob;
  }

  clearSelection() {
    if (!this.sel) return;
    this.sel = null;
    $$('.sel, .selbar').forEach(e => e.remove());
  }

  startSelDrag(e) {
    if (!this.sel) return;
    e.preventDefault();
    e.stopPropagation();
    try { this.scroller.setPointerCapture(e.pointerId); } catch { /* egal */ }
    const v = this.sel.v;
    const b = this.selBounds();
    this.selDrag = {
      id: e.pointerId, start: this.toPage(v, e), scale: !!e.target.closest('.handle'), lastT: Date.now(),
      before: v.page.items, orig: new Map(this.selItems().map(i => [i.id, i])), box: b,
    };
    $$('.selbar').forEach(x => x.remove());
  }

  moveSelDrag(e) {
    const d = this.selDrag, v = this.sel.v;
    d.lastT = Date.now();
    const p = this.toPage(v, e);
    let f = 1, dx = 0, dy = 0;
    if (d.scale) {
      const ox = d.box.x, oy = d.box.y;
      f = clamp(Math.max((p[0] - ox) / (d.start[0] - ox), (p[1] - oy) / (d.start[1] - oy)), 0.1, 10);
      d.f = f;
    } else { dx = p[0] - d.start[0]; dy = p[1] - d.start[1]; }
    v.page.items = d.before.map(it => {
      const o = d.orig.get(it.id);
      if (!o) return it;
      return d.scale ? scaleItem(o, d.box.x, d.box.y, f) : moveItem(o, dx, dy);
    });
    d.moved = true;
    if (!this.selRAF) this.selRAF = requestAnimationFrame(() => {
      this.selRAF = 0;
      if (!this.sel) return;
      this.redrawInk(v); this.layoutItems(v);
      const b = this.selBounds(), z = this.z, box = $('.sel', v.el);
      if (b && box) Object.assign(box.style, { left: b.x * z + 'px', top: b.y * z + 'px', width: b.w * z + 'px', height: b.h * z + 'px' });
    });
  }

  endSelDrag() {
    const d = this.selDrag;
    this.selDrag = null;
    if (!this.sel || !d) return;
    const v = this.sel.v;
    if (d.moved) {
      const after = v.page.items;
      v.page.items = d.before;
      this.commit(v, d.before, after, { full: true });
    }
    this.drawSelection();
  }

  recolorSel(col) {
    const v = this.sel.v;
    const after = v.page.items.map(i => this.sel.ids.has(i.id) && (i.type === 'stroke' || i.type === 'text') ? recolor(i, col) : i);
    this.commit(v, v.page.items, after, { full: true });
    this.drawSelection();
  }
  deleteSel() {
    const v = this.sel.v;
    this.commit(v, v.page.items, v.page.items.filter(i => !this.sel.ids.has(i.id)), { full: true });
    this.clearSelection();
  }
  duplicateSel() {
    const v = this.sel.v;
    const copies = this.selItems().map(i => ({ ...moveItem(i, 16, 16), id: uuid() }));
    this.commit(v, v.page.items, [...v.page.items, ...copies], { full: true });
    this.sel = { v, ids: new Set(copies.map(c => c.id)) };
    this.drawSelection();
  }
  paste() {
    if (!this.clip?.length) return;
    const v = this.currentView();
    if (!v) return;
    const copies = this.clip.map(i => ({ ...moveItem(i, 12, 12), id: uuid() }));
    this.clip = copies.map(c => structuredClone(c));
    if (!v.rendered) this.renderView(v);
    this.commit(v, v.page.items, [...v.page.items, ...copies], { full: true });
    this.setTool('lasso');
    this.sel = { v, ids: new Set(copies.map(c => c.id)) };
    this.drawSelection();
  }

  // ---------- Text ----------
  makeTextEl(v, t) {
    const el = h(`<div class="tb" data-id="${t.id}" spellcheck="true" lang="de"></div>`);
    el.addEventListener('focus', () => this.textFocus(v, el));
    el.addEventListener('blur', () => this.textBlur(v, el));
    el.addEventListener('input', () => this.textInput(v, el));
    el.addEventListener('paste', e => {
      // nur reinen Text einfügen
      e.preventDefault();
      const s = e.clipboardData.getData('text/plain');
      document.execCommand('insertText', false, s);
    });
    el.addEventListener('drop', e => e.preventDefault()); // Bilder und fremde Formatierung nicht hineinziehen
    el.addEventListener('beforeinput', e => this.beforeText(el, e));
    return el;
  }

  newTextAt(v, p) {
    const conf = settings.text;
    const w = Math.max(140, Math.min(360, v.page.size.w - p[0] - 24));
    const t = textItem({ x: p[0], y: p[1] - conf.size * 0.7, w, h: lineHeight(conf.size) }, '', { size: conf.size, color: colorOn(v.page, conf.color) });
    const before = v.page.items;
    v.page.items = [...before, t];
    this.layoutItems(v);
    const el = $(`.tb[data-id="${t.id}"]`, v.texts);
    el._created = before;
    el.focus();
  }

  textFocus(v, el) {
    const id = el.dataset.id;
    const it = v.page.items.find(i => i.id === id);
    if (!it) return;
    // Kopie bearbeiten, damit „Rückgängig“ den alten Stand behält
    const before = el._created || v.page.items;
    const copy = { ...it, frame: { ...it.frame } };
    v.page.items = v.page.items.map(i => i.id === id ? copy : i);
    this.editing = { v, el, before, item: copy, orig: el._created ? null : it };
    el._created = null;
    el._html = null;
    settings.text.size = copy.size;
    this.showTextBar(v, el);
    this.syncFormat();
  }

  textInput(v, el) {
    // Sicherheitsnetz: Fehlt das „focus“-Ereignis (z. B. Fenster nicht aktiv), beginnt die Bearbeitung mit der ersten Eingabe.
    if (this.editing?.el !== el) { if (!el.isConnected) return; this.textFocus(v, el); }
    const ed = this.editing;
    if (!ed || ed.el !== el) return;
    this.autoList(el);
    setParas(ed.item, fromDOM(el));
    el.classList.toggle('blank', !ed.item.text);
    ed.item.frame.h = Math.max(lineHeight(ed.item.size), el.offsetHeight);
    lib.touch(this.nb, { thumb: false });
  }

  textBlur(v, el) {
    const ed = this.editing;
    setTimeout(() => {
      // Klick auf die eigene Leiste: Fokus bleibt logisch beim Textfeld
      if (document.activeElement === el) return;
      if (this.textBarEl?.contains(document.activeElement)) { el.focus(); return; }
      this.hideTextBar();
      if (!ed || ed.el !== el) return;
      this.editing = null;
      const it = ed.item;
      setParas(it, fromDOM(el));
      it.frame.h = Math.max(lineHeight(it.size), el.offsetHeight);
      let after = v.page.items;
      if (!it.text.trim() && !it.ph) after = after.filter(i => i.id !== it.id);
      const same = ed.orig && ed.orig.text === it.text && JSON.stringify(ed.orig.rich) === JSON.stringify(it.rich) && ed.orig.size === it.size && sameColor(ed.orig.color, it.color) && ed.orig.frame.x === it.frame.x && ed.orig.frame.y === it.frame.y && ed.orig.frame.w === it.frame.w;
      if (same) { v.page.items = ed.before; this.layoutItems(v); return; }
      if (!ed.orig && !it.text.trim()) { v.page.items = ed.before; this.layoutItems(v); return; }
      v.page.items = after;
      this.push({ kind: 'items', page: v.page, before: ed.before, after });
      this.layoutItems(v);
      this.changed(v.page);
    }, 0);
  }

  applyToFocusedText(patch) {
    const ed = this.editing;
    if (!ed) return;
    Object.assign(ed.item, patch);
    this.layoutItems(ed.v);
    ed.item.frame.h = Math.max(lineHeight(ed.item.size), ed.el.offsetHeight);
    ed.el.focus();
    this.positionTextBar();
  }

  // ---------- Formatieren wie in Word ----------
  textOpts() {
    const b = (f, name, label, cls = '') => `<button class="chip fmt ${cls}" data-fmt="${f}" aria-label="${name}" title="${name}" aria-pressed="false">${label}</button>`;
    return `<div class="grp seg">${b('h0', 'Normaler Text', 'Text')}${b('h2', 'Überschrift', 'Überschrift')}${b('h1', 'Titel', 'Titel')}</div>
      <div class="grp seg size"><button class="chip fmt" data-a="tsize-" aria-label="Schrift kleiner">−</button><button class="chip fmt num" data-a="tsizes" aria-label="Schriftgröße">${Math.round(settings.text.size)}</button><button class="chip fmt" data-a="tsize+" aria-label="Schrift größer">+</button></div>
      <div class="grp seg">${b('bold', 'Fett', '<b>F</b>')}${b('italic', 'Kursiv', '<i>K</i>')}${b('underline', 'Unterstrichen', '<u>U</u>')}${b('strikeThrough', 'Durchgestrichen', '<s>S</s>')}</div>
      <div class="grp seg">${b('ul', 'Aufzählung', icon('ul'))}${b('ol', 'Nummerierung', icon('ol'))}</div>
      <div class="grp seg">${b('al', 'Linksbündig', icon('alignL'))}${b('ac', 'Zentriert', icon('alignC'))}${b('ar', 'Rechtsbündig', icon('alignR'))}</div>`;
  }

  format(f) {
    const ed = this.editing;
    if (!ed) { toast('Tippe zuerst in ein Textfeld, dann kannst du den Text formatieren.'); return; }
    if (!ed.el.contains(getSelection().anchorNode)) ed.el.focus();
    if (/^(bold|italic|underline|strikeThrough)$/.test(f)) {
      if (f === 'bold' && selectedBlocks(ed.el).some(d => d.dataset.h)) { toast('Titel und Überschriften sind immer fett.'); return; }
      document.execCommand('styleWithCSS', false, false);
      document.execCommand(f);
    } else {
      const bl = selectedBlocks(ed.el);
      const set = (d, k, v) => { if (v) d.dataset[k] = v; else delete d.dataset[k]; };
      if (f === 'ul' || f === 'ol') { const on = bl.every(d => d.dataset.l === f); bl.forEach(d => set(d, 'l', on ? '' : f)); }
      else if (f[0] === 'h') bl.forEach(d => set(d, 'h', f === 'h0' ? '' : f[1]));
      else bl.forEach(d => set(d, 'al', f === 'al' ? '' : f[1]));
    }
    this.textInput(ed.v, ed.el);
    this.syncFormat();
    this.positionTextBar();
  }

  // Zeigt in der Leiste an, was an der Schreibmarke gilt.
  syncFormat() {
    const ed = this.editing;
    if (!ed || this.tool !== 'text') return;
    const s = getSelection();
    if (!s.rangeCount || !ed.el.contains(s.anchorNode)) return;
    let d = s.anchorNode;
    while (d && d.parentNode !== ed.el && d !== ed.el) d = d.parentNode;
    const at = d && d !== ed.el && d.dataset ? d.dataset : {};
    const q = c => { try { return document.queryCommandState(c); } catch { return false; } };
    const on = { h0: !at.h, h1: at.h === '1', h2: at.h === '2', ul: at.l === 'ul', ol: at.l === 'ol', al: !at.al, ac: at.al === 'c', ar: at.al === 'r', bold: q('bold'), italic: q('italic'), underline: q('underline'), strikeThrough: q('strikeThrough') };
    for (const b of $$('[data-fmt]', this.opts)) b.setAttribute('aria-pressed', String(!!on[b.dataset.fmt]));
    const num = $('.num', this.opts);
    if (num) num.textContent = Math.round(ed.item.size);
  }

  setSize(n) {
    n = clamp(Math.round(n), 6, 200);
    settings.text.size = n;
    saveSettings();
    this.applyToFocusedText({ size: n });
    const num = $('.num', this.opts);
    if (num) num.textContent = n;
  }
  stepSize(d) { const n = Math.round(settings.text.size); this.setSize(n + d * (n >= 40 ? 4 : n >= 20 ? 2 : 1)); }
  sizeList(anchor) {
    const box = h(`<div class="sizes">${SIZES.map(n => `<button data-n="${n}">${n}</button>`).join('')}</div>`);
    box.addEventListener('mousedown', e => e.preventDefault());
    box.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { closeMenus(); this.setSize(+b.dataset.n); } });
    popover(anchor, box);
  }

  // Listen wie in Word: Eingabe in einem leeren Punkt oder Löschen am Anfang beendet die Liste, nach einer Überschrift kommt normaler Text.
  beforeText(el, e) {
    const s = getSelection();
    if (!s.rangeCount || !s.isCollapsed) return;
    let d = s.anchorNode;
    while (d && d.parentNode !== el) d = d.parentNode;
    if (!d?.dataset) return;
    if (e.inputType === 'insertParagraph') {
      if (d.dataset.l && !d.textContent) { e.preventDefault(); delete d.dataset.l; this.textInput(el.closest('.page')._view, el); this.syncFormat(); }
      else if (d.dataset.h) setTimeout(() => {
        let n = getSelection().anchorNode;
        while (n && n.parentNode !== el) n = n.parentNode;
        if (n && n !== d && n.dataset?.h && !n.textContent) { delete n.dataset.h; this.textInput(el.closest('.page')._view, el); this.syncFormat(); }
      }, 0);
    } else if (e.inputType === 'deleteContentBackward' && d.dataset.l) {
      const pos = saveSel(el);
      if (pos && pos[0].off === 0) { e.preventDefault(); delete d.dataset.l; this.textInput(el.closest('.page')._view, el); this.syncFormat(); }
    }
  }
  // „- “ oder „1. “ am Zeilenanfang wird zur Liste.
  autoList(el) {
    const s = getSelection();
    if (!s.rangeCount || !s.isCollapsed) return;
    let d = s.anchorNode;
    while (d && d.parentNode !== el) d = d.parentNode;
    if (!d?.dataset || d.dataset.l || d.dataset.h) return;
    const m = /^(?:([-*•])|1\.)[ \u00a0]$/.exec(d.textContent);
    if (!m) return;
    d.dataset.l = m[1] ? 'ul' : 'ol';
    d.innerHTML = '<br>';
    const r = document.createRange();
    r.setStart(d, 0);
    s.removeAllRanges(); s.addRange(r);
    setTimeout(() => this.syncFormat(), 0);
  }

  showTextBar(v, el) {
    this.hideTextBar();
    const bar = h(`<div class="tb-bar">
      <span class="tb-grip" title="Verschieben" aria-label="Verschieben">${icon('hand')}</span>
      <button data-ta="smaller" aria-label="Kleiner">A−</button><button data-ta="bigger" aria-label="Größer">A+</button>
      <button data-ta="del" class="danger" aria-label="Textfeld löschen">${icon('trash')}</button>
      <span class="tb-width" title="Breite ändern" aria-label="Breite ändern">⟷</span>
    </div>`);
    v.over.append(bar);
    this.textBarEl = bar;
    this.positionTextBar();
    bar.addEventListener('pointerdown', e => {
      e.preventDefault();
      e.stopPropagation();
      const grip = e.target.closest('.tb-grip, .tb-width');
      if (!grip || !this.editing) return;
      const ed = this.editing, start = this.toPage(v, e), f0 = { ...ed.item.frame }, isW = grip.classList.contains('tb-width');
      bar.setPointerCapture(e.pointerId);
      const mv = ev => {
        const p = this.toPage(v, ev);
        if (isW) ed.item.frame.w = Math.max(60, f0.w + p[0] - start[0]);
        else { ed.item.frame.x = f0.x + p[0] - start[0]; ed.item.frame.y = f0.y + p[1] - start[1]; }
        this.layoutItems(v);
        this.positionTextBar();
      };
      const upH = () => { bar.removeEventListener('pointermove', mv); bar.removeEventListener('pointerup', upH); bar.removeEventListener('pointercancel', upH); ed.el.focus(); };
      bar.addEventListener('pointermove', mv);
      bar.addEventListener('pointerup', upH);
      bar.addEventListener('pointercancel', upH);
    });
    bar.addEventListener('click', e => {
      const b = e.target.closest('[data-ta]');
      if (!b || !this.editing) return;
      const ed = this.editing;
      if (b.dataset.ta === 'del') { ed.el.textContent = ''; ed.item.text = ''; delete ed.item.ph; delete ed.item.rich; ed.el.blur(); this.hideTextBar(); return; }
      const steps = [10, 12, 15, 18, 20, 24, 28, 36, 48];
      const i = steps.findIndex(s => s >= ed.item.size);
      const ns = b.dataset.ta === 'bigger' ? steps[Math.min(steps.length - 1, (steps[i] === ed.item.size ? i : i - 1) + 1)] : steps[Math.max(0, (i < 0 ? steps.length : i) - 1)];
      this.applyToFocusedText({ size: ns });
    });
  }
  positionTextBar() {
    const ed = this.editing, bar = this.textBarEl;
    if (!ed || !bar) return;
    const f = ed.item.frame;
    bar.style.left = f.x + 'px';
    bar.style.top = f.y + 'px';
    bar.style.setProperty('--w', f.w + 'px');
    bar.style.setProperty('--inv', 1 / this.z);
  }
  hideTextBar() { this.textBarEl?.remove(); this.textBarEl = null; }

  // ---------- Zoom ----------
  setZoom(z) {
    z = clamp(z, 0.3, 4);
    if (Math.abs(z - this.z) < 0.001) return;
    this.z = z;
    this.applyZoom();
    this.positionTextBar();
    this.badge();
  }

  anchorAt(cx, cy) {
    for (const v of this.views) {
      const r = v.el.getBoundingClientRect();
      if (cy >= r.top - GAP && cy <= r.bottom + GAP) return { v, px: (cx - r.left) / this.z, py: (cy - r.top) / this.z };
    }
    return null;
  }

  zoomAround(z, cx, cy, tx = cx, ty = cy) {
    this.fitOnResize = false;
    const an = this.anchorAt(cx, cy);
    this.setZoom(z);
    if (!an) return;
    const r = an.v.el.getBoundingClientRect();
    this.scroller.scrollLeft += r.left + an.px * this.z - tx;
    this.scroller.scrollTop += r.top + an.py * this.z - ty;
  }

  startPinch(t1, t2, gesture = false) {
    const mid = t2 ? [(t1.clientX + t2.clientX) / 2, (t1.clientY + t2.clientY) / 2] : [t1.clientX, t1.clientY];
    const sr = this.scroller.getBoundingClientRect();
    this.pinch = {
      lastT: Date.now(), touch: !gesture, d0: t2 ? Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY) : 1, mid0: mid, mid: mid, s: 1, z0: this.z,
      origin: [this.scroller.scrollLeft + mid[0] - sr.left, this.scroller.scrollTop + mid[1] - sr.top],
    };
    this.pagesEl.style.transformOrigin = `${this.pinch.origin[0]}px ${this.pinch.origin[1]}px`;
    this.pagesEl.style.willChange = 'transform';
  }

  movePinch(t1, t2, scale) {
    const p = this.pinch;
    p.lastT = Date.now();
    if (t1 && t2) {
      p.s = Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY) / p.d0;
      p.mid = [(t1.clientX + t2.clientX) / 2, (t1.clientY + t2.clientY) / 2];
    } else p.s = scale;
    p.s = clamp(p.z0 * p.s, 0.3, 4) / p.z0;
    this.pagesEl.style.transform = `translate(${p.mid[0] - p.mid0[0]}px, ${p.mid[1] - p.mid0[1]}px) scale(${p.s})`;
    this.badge(p.z0 * p.s);
  }

  endPinch() {
    const p = this.pinch;
    if (!p) return;
    this.pinch = null;
    // Ankerpunkt (unter den Fingern am Anfang) bestimmen, bevor die Vorschau entfernt wird
    this.pagesEl.style.transform = '';
    this.pagesEl.style.willChange = '';
    if (Math.abs(p.s - 1) < 0.01) {
      this.scroller.scrollLeft -= p.mid[0] - p.mid0[0];
      this.scroller.scrollTop -= p.mid[1] - p.mid0[1];
      return;
    }
    this.zoomAround(p.z0 * p.s, p.mid0[0], p.mid0[1], p.mid[0], p.mid[1]);
  }

  badge(z = this.z) {
    const b = $('.zoom-badge', this.el);
    b.hidden = false;
    b.textContent = Math.round(z / this.fitZoom() * 100) + ' %';
    clearTimeout(this.badgeT);
    this.badgeT = setTimeout(() => { b.hidden = true; }, 900);
  }

  // ---------- Seiten ----------
  currentView() { return this.views[this.current ?? 0]; }

  onScroll() {
    this.scrollT = Date.now();
    if (this.scrollRAF) return;
    this.scrollRAF = requestAnimationFrame(() => {
      this.scrollRAF = 0;
      const sr = this.scroller.getBoundingClientRect();
      const mid = sr.top + sr.height * 0.4;
      let best = 0, bd = Infinity;
      this.views.forEach((v, i) => {
        const r = v.el.getBoundingClientRect();
        const d = r.top <= mid && r.bottom >= mid ? 0 : Math.min(Math.abs(r.top - mid), Math.abs(r.bottom - mid));
        if (d < bd) { bd = d; best = i; }
      });
      this.current = best;
      // Sicherheitsnetz: sichtbare Seiten, die (z. B. wegen des Speicherbudgets) freigegeben wurden, neu zeichnen.
      for (const v of this.views) {
        if (v.rendered) continue;
        const r = v.el.getBoundingClientRect();
        if (r.bottom > sr.top - 200 && r.top < sr.bottom + 200) this.renderView(v);
      }
      $('.ed-title .pg', this.el).textContent = `Seite ${best + 1} von ${this.views.length}`;
      for (const it of $$('.nav-item', this.navEl)) it.classList.toggle('on', +it.dataset.i === best);
    });
  }

  scrollToPage(i, smooth = true) {
    const v = this.views[clamp(i, 0, this.views.length - 1)];
    if (!v) return;
    this.scroller.scrollTo({ top: v.el.offsetTop - 12, behavior: smooth ? 'smooth' : 'auto' });
    setTimeout(() => this.onScroll(), smooth ? 450 : 30);
  }

  async addPage(after = this.current ?? this.nb.pages.length - 1, paper) {
    const ref = this.nb.pages[after] || this.nb.pages[this.nb.pages.length - 1];
    const p = newPage(paper || (ref && !ref.pdf ? ref.paper : (this.lastPaper || 'liniert')), ref && !ref.pdf ? ref.size : undefined);
    const before = this.nb.pages;
    const pages = before.slice();
    pages.splice(after + 1, 0, p);
    this.setPages(before, pages);
    requestAnimationFrame(() => this.scrollToPage(after + 1));
  }

  setPages(before, after) {
    this.nb.pages = after;
    this.push({ kind: 'pages', before, after });
    this.layout();
    this.changed(after[0]);
  }

  async deletePage(i) {
    if (this.nb.pages.length <= 1) { toast('Ein Heft braucht mindestens eine Seite.'); return; }
    if (!await confirmDialog(`Seite ${i + 1} löschen?`, 'Du kannst das mit „Rückgängig“ zurückholen, solange das Heft offen ist.')) return;
    const before = this.nb.pages;
    this.setPages(before, before.filter((_, k) => k !== i));
    this.clearSelection();
  }

  duplicatePage(i) {
    const src = this.nb.pages[i];
    const copy = { ...structuredClone(src), id: uuid() };
    copy.items = copy.items.map(it => ({ ...it, id: uuid() }));
    const before = this.nb.pages, after = before.slice();
    after.splice(i + 1, 0, copy);
    this.setPages(before, after);
  }

  movePage(i, d) {
    const j = i + d;
    if (j < 0 || j >= this.nb.pages.length) return;
    const before = this.nb.pages, after = before.slice();
    [after[i], after[j]] = [after[j], after[i]];
    this.setPages(before, after);
    requestAnimationFrame(() => this.scrollToPage(j));
  }

  async changePaper(i) {
    const page = this.nb.pages[i];
    if (page.pdf) { toast('Diese Seite ist eine PDF-Seite. Papier und Format lassen sich nur bei eigenen Seiten ändern.'); return; }
    const chips = list => list.map(p => ({ value: p.id, html: paperChip(p) }));
    const many = this.nb.pages.filter(p => !p.pdf).length > 1;
    const r = await dialog({
      title: 'Papier und Format',
      fields: [
        { id: 'format', label: 'Format', type: 'choice', value: formatOf(page.size), options: FORMATS.map(f => ({ value: f.id, html: formatChip(f) })) },
        { id: 'paper', label: 'Papier und Folien-Design', type: 'choice', value: page.paper, options: chips(PAPERS.concat(DESIGNS)) },
        ...(many ? [{ id: 'all', label: 'Gilt für', type: 'choice', value: '', options: [{ value: '', label: 'Diese Seite' }, { value: '1', label: 'Alle Seiten' }] }] : []),
      ],
      ok: 'Übernehmen',
    });
    if (!r) return;
    const f = FORMATS.find(x => x.id === r.format);
    const pages = r.all ? this.nb.pages : [page], turned = pages.filter(p => !p.pdf && isDark(p.paper) !== isDark(r.paper));
    const flipped = await this.flipFormulas(turned.flatMap(p => p.items), isDark(r.paper));
    if (this.closing) return;
    const list = [];
    for (const p of pages) {
      if (p.pdf) continue;
      const size = f ? { w: f.w, h: f.h } : p.size;
      if (p.paper === r.paper && size.w === p.size.w && size.h === p.size.h) continue;
      let items = p.items;
      if (isDark(p.paper) !== isDark(r.paper)) items = items.map(it => flipped.get(it.id) || flipInk(it, isDark(r.paper)));
      // Ragt etwas über das neue Format hinaus, wird alles gleichmäßig verkleinert.
      const bs = items.map(itemBounds);
      const right = Math.max(0, ...bs.map(b => b.x + b.w)), low = Math.max(0, ...bs.map(b => b.y + b.h));
      const k = Math.min(1, right > size.w ? size.w / Math.max(right, p.size.w) : 1, low > size.h ? size.h / Math.max(low, p.size.h) : 1);
      if (k < 1) items = items.map(it => scaleItem(it, 0, 0, k));
      list.push({ page: p, before: { paper: p.paper, size: p.size, items: p.items }, after: { paper: r.paper, size, items } });
    }
    if (!list.length) return;
    this.clearSelection();
    if (!isDesign(r.paper)) this.lastPaper = r.paper;
    const op = { kind: 'props', list };
    this.push(op);
    this.apply(op, 1);
  }

  async pageTitle(i) {
    const p = this.nb.pages[i];
    const r = await dialog({ title: 'Titel für das Inhaltsverzeichnis', text: 'Überschriften aus Textfeldern stehen automatisch darin. Hier kannst du der Seite einen eigenen Titel geben.', fields: [{ id: 't', label: `Seite ${i + 1}`, value: p.title || '', placeholder: 'z. B. Kapitel 2: Funktionen' }], ok: 'Speichern' });
    if (!r) return;
    if (r.t.trim()) p.title = r.t.trim().slice(0, 120); else delete p.title;
    lib.touch(this.nb, { thumb: false });
    this.refreshNav();
  }

  drawToc(list) {
    const toc = outlineOf(this.nb);
    list.innerHTML = (toc.map(e => `<button class="toc l${e.level}" data-nav="${e.page}"><span>${esc(e.title)}</span><small>${e.page + 1}</small></button>`).join('')
      || '<p class="muted pad">Noch leer. Texte mit „Titel“ oder „Überschrift“ erscheinen hier von selbst.</p>')
      + `<button class="btn ghost wide" data-a="page-title" data-i="${this.current ?? 0}">Seite ${(this.current ?? 0) + 1} benennen</button>`;
  }

  async pageNotes(i = this.current ?? 0) {
    const p = this.nb.pages[i];
    const r = await dialog({ title: `Notizen zu Seite ${i + 1}`, text: 'Nur für dich: Sie stehen nicht auf der Seite und nicht im PDF. Beim Präsentieren kannst du sie einblenden.', fields: [{ id: 'n', label: 'Was willst du dazu sagen?', type: 'textarea', rows: 7, value: p.notes || '' }], ok: 'Speichern' });
    if (!r) return;
    if (r.n.trim()) p.notes = r.n.trim(); else delete p.notes;
    lib.touch(this.nb, { thumb: false });
  }

  toggleMark(i) {
    const p = this.nb.pages[i];
    p.bookmark = !p.bookmark;
    lib.touch(this.nb, { thumb: false });
    this.refreshNav();
  }

  pageMenu(anchor, i) {
    const p = this.nb.pages[i];
    menu(anchor, [
      { label: 'Neue Seite danach', icon: 'plus', run: () => this.addPage(i) },
      { label: 'Seite duplizieren', icon: 'copy', run: () => this.duplicatePage(i) },
      { label: p.bookmark ? 'Lesezeichen entfernen' : 'Lesezeichen setzen', icon: 'bookmark', run: () => this.toggleMark(i) },
      { label: 'Titel für Inhalt', icon: 'text', run: () => this.pageTitle(i) },
      { label: 'Notizen', icon: 'chat', run: () => this.pageNotes(i) },
      { label: 'Papier und Format', icon: 'file', run: () => this.changePaper(i) },
      { label: 'Nach oben', icon: 'back', run: () => this.movePage(i, -1) },
      { label: 'Nach unten', icon: 'back', run: () => this.movePage(i, 1) },
      '-',
      { label: 'Seite löschen', icon: 'trash', danger: true, run: () => this.deletePage(i) },
    ]);
  }

  // Seiten in der Übersicht umsortieren: Vorschaubild kurz halten, dann ziehen.
  bindNavDrag() {
    const list = $('.nav-list', this.navEl);
    let d = null;
    const stop = () => { clearTimeout(d?.timer); d?.ghost?.remove(); d?.item?.classList.remove('dragging'); $$('.drop-line', list).forEach(x => x.remove()); d = null; };
    list.addEventListener('pointerdown', e => {
      const th = e.target.closest('.thumb');
      if (!th || this.navMode !== 'pages') return;
      const item = th.closest('.nav-item');
      d = { id: e.pointerId, from: +item.dataset.i, item, x: e.clientX, y: e.clientY, on: false };
      d.timer = setTimeout(() => {
        if (!d) return;
        d.on = true;
        item.classList.add('dragging');
        try { list.setPointerCapture(d.id); } catch { /* egal */ }
        navigator.vibrate?.(10);
      }, 380);
    });
    const moveTo = (x, y) => {
      if (!d.on) { if (Math.hypot(x - d.x, y - d.y) > 8) stop(); return; }
      const items = $$('.nav-item', list);
      let to = items.length;
      for (const it of items) { const r = it.getBoundingClientRect(); if (y < r.top + r.height / 2) { to = +it.dataset.i; break; } }
      d.to = to;
      $$('.drop-line', list).forEach(x => x.remove());
      const ref = items.find(it => +it.dataset.i === to);
      const line = h('<div class="drop-line"></div>');
      ref ? list.insertBefore(line, ref) : list.append(line);
      const lr = list.getBoundingClientRect();
      if (y < lr.top + 40) list.scrollTop -= 12; else if (y > lr.bottom - 40) list.scrollTop += 12;
    };
    list.addEventListener('pointermove', e => {
      if (!d || e.pointerId !== d.id) return;
      if (d.on) e.preventDefault();
      moveTo(e.clientX, e.clientY);
    });
    const finish = () => {
      if (!d) return;
      const { on, from, to } = d;
      stop();
      if (!on) return;
      this.swallowClick = true;
      setTimeout(() => { this.swallowClick = false; }, 400);
      if (to === undefined || to === from || to === from + 1) return;
      const before = this.nb.pages, after = before.slice();
      const [pg] = after.splice(from, 1);
      const j = to > from ? to - 1 : to;
      after.splice(j, 0, pg);
      this.setPages(before, after);
      requestAnimationFrame(() => this.scrollToPage(j));
      toast(`Seite ${from + 1} ist jetzt Seite ${j + 1}.`);
    };
    list.addEventListener('pointerup', e => { if (d && e.pointerId === d.id) finish(); });
    // Mit dem Finger übernimmt iPadOS die Geste evtl. selbst (pointercancel): dann über Touch-Ereignisse weiter.
    list.addEventListener('pointercancel', e => { if (d && e.pointerId === d.id && !(d.on && e.pointerType === 'touch')) stop(); });
    list.addEventListener('touchmove', e => {
      if (!d?.on) return;
      e.preventDefault(); // während des Ziehens nicht scrollen
      const t = e.touches[0];
      if (t) moveTo(t.clientX, t.clientY);
    }, { passive: false });
    list.addEventListener('touchend', () => { if (d?.on) finish(); });
    list.addEventListener('touchcancel', () => { if (d) stop(); });
    list.addEventListener('contextmenu', e => e.preventDefault());
  }

  // ---------- Seitenübersicht ----------
  toggleNav(force) {
    const open = force ?? this.navEl.hidden;
    this.navEl.hidden = !open;
    $('[data-a=nav]', this.el).setAttribute('aria-pressed', String(open));
    if (open) this.refreshNav();
    requestAnimationFrame(() => { if (this.fitOnResize) this.setZoom(this.fitZoom()); });
  }

  refreshNav() {
    if (this.navEl.hidden) return;
    const onlyMarks = this.navMode === 'marks';
    const list = $('.nav-list', this.navEl);
    if (this.navMode === 'toc') { this.thumbIO?.disconnect(); this.drawToc(list); return; }
    this.thumbIO?.disconnect();
    this.thumbIO = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { this.thumbIO.unobserve(en.target); this.drawThumb(en.target); } }), { root: list, rootMargin: '300px' });
    this.thumbURLs ??= new Map();
    list.innerHTML = this.nb.pages.map((p, i) => onlyMarks && !p.bookmark ? '' : `
      <div class="nav-item ${i === this.current ? 'on' : ''}" data-i="${i}">
        <button class="thumb" data-nav="${i}" aria-label="Zu Seite ${i + 1}" style="aspect-ratio:${p.size.w}/${p.size.h}"><img data-pid="${p.id}" alt="" draggable="false"></button>
        <div class="nav-meta"><span>${i + 1}</span>
          <button class="mini ${p.bookmark ? 'marked' : ''}" data-a="mark" data-i="${i}" aria-label="Lesezeichen">${icon('bookmark')}</button>
          <button class="mini" data-a="page-menu" data-i="${i}" aria-label="Seite ${i + 1}: Aktionen">${icon('more')}</button></div>
      </div>`).join('') || '<p class="muted pad">Noch keine Lesezeichen. Setze eins über ⋯ an einer Seite.</p>';
    for (const im of $$('img[data-pid]', list)) {
      const u = this.thumbURLs.get(im.dataset.pid);
      if (u) im.src = u; else this.thumbIO.observe(im);
    }
  }

  dirtyThumb(page) {
    const old = this.thumbURLs?.get(page.id);
    if (old) { this.thumbURLs.delete(page.id); setTimeout(() => URL.revokeObjectURL(old), 2000); }
    if (this.navEl.hidden) return;
    clearTimeout(this.thumbT);
    this.thumbT = setTimeout(() => { const im = $(`img[data-pid="${page.id}"]`, this.navEl); if (im) this.drawThumb(im); }, 500);
  }

  // Vorschaubild als <img>: belegt keinen Canvas-Speicher (der ist auf dem iPad knapp).
  async drawThumb(im) {
    const page = this.nb.pages.find(p => p.id === im.dataset.pid);
    if (!page) return;
    const W = 150 * Math.min(devicePixelRatio || 1, 2), s = W / page.size.w;
    let bg = null;
    if (page.pdf) { bg = document.createElement('canvas'); try { await renderPDFPage(this.nb.id, page.pdf, bg, s); } catch { bg = null; } }
    const imgs = await lib.imagesOf(this.nb, [page]);
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = Math.round(page.size.h * s);
    renderPage(cv.getContext('2d'), page, s, { bg, images: imgs, boost: 2 });
    const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.85));
    cv.width = cv.height = 0;
    if (bg) bg.width = bg.height = 0;
    for (const b of Object.values(imgs)) b.close?.();
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const old = this.thumbURLs.get(page.id);
    this.thumbURLs.set(page.id, url);
    if (old) setTimeout(() => URL.revokeObjectURL(old), 2000);
    im.src = url;
  }

  // ---------- Menüs „Einfügen“ und „Mehr“ ----------
  insertMenu(anchor) {
    const i = this.current ?? 0;
    menu(anchor, [
      { label: 'Neue Seite', icon: 'plus', run: () => this.addPage(i) },
      { label: 'Neue Folie …', icon: 'slides', run: () => this.addSlide(i) },
      '-',
      { label: 'Bild oder Foto', icon: 'image', run: () => this.insertImage() },
      { label: 'Formel', icon: 'formula', run: () => this.openFormula() },
      { label: 'Mindmap', icon: 'mindmap', run: () => this.openMap() },
      { label: 'Sticker und Vorlagen', icon: 'star', run: () => this.stickerPanel(anchor) },
      { label: 'Tabelle', icon: 'table', run: () => this.insertTable() },
      { label: 'PDF-Seiten', icon: 'file', run: () => this.insertPDF() },
      ...(this.clip ? [{ label: 'Kopiertes einfügen', icon: 'copy', run: () => this.paste() }] : []),
    ]);
  }

  moreMenu(anchor) {
    const i = this.current ?? 0;
    menu(anchor, [
      { label: 'Präsentieren', icon: 'play', run: () => this.startPresent() },
      { label: 'Notizen zu dieser Seite', icon: 'chat', run: () => this.pageNotes(i) },
      '-',
      { label: 'Papier und Format', icon: 'file', run: () => this.changePaper(i) },
      { label: 'Gehe zu Seite …', icon: 'pages', run: () => this.goToPage() },
      { label: 'An Breite anpassen', icon: 'zoomOut', run: () => { this.fitOnResize = true; this.setZoom(this.fitZoom()); } },
      '-',
      { label: 'Als PDF teilen', icon: 'share', run: () => this.exportPDF() },
      { label: 'Text als Word-Datei teilen', icon: 'text', run: () => this.exportWord() },
      { label: 'Als Inkleaf-Datei sichern', icon: 'download', run: () => this.exportFile() },
      '-',
      { label: 'Seite löschen', icon: 'trash', danger: true, run: () => this.deletePage(i) },
    ]);
  }

  async startPresent() {
    if (this.present) return;
    document.activeElement?.blur?.();
    await new Promise(r => setTimeout(r, 10));
    this.clearSelection();
    const { Present } = await import('./present.js');
    // Grafikspeicher für die Vorführung freigeben
    for (const v of this.views) this.releaseView(v);
    this.present = new Present(this.nb, this.current ?? 0, page => {
      this.present = null;
      this.scrollToPage(page, false);
    });
  }

  async addSlide(after = this.current ?? 0) {
    const ref = this.nb.pages[after];
    const slide = ref && !ref.pdf && ref.size.w > ref.size.h;
    const r = await dialog({
      title: 'Neue Folie',
      fields: [
        { id: 'layout', label: 'Aufbau', type: 'choice', value: 'inhalt', options: LAYOUTS.map(l => ({ value: l.id, html: layoutChip(l) })) },
        { id: 'paper', label: 'Design', type: 'choice', value: slide && isDesign(ref.paper) ? ref.paper : 'folie-hell', options: DESIGNS.map(p => ({ value: p.id, html: paperChip(p) })) },
      ],
      ok: 'Einfügen',
    });
    if (!r) return;
    const f = slide ? ref.size : FORMATS.find(x => x.id === 'folie');
    const p = newPage(r.paper, { w: f.w, h: f.h });
    p.items = slideItems(r.layout, p);
    const before = this.nb.pages, pages = before.slice();
    pages.splice(after + 1, 0, p);
    this.setPages(before, pages);
    if (p.items.length) this.setTool('text');
    if (this.fitOnResize) this.setZoom(this.fitZoom());
    requestAnimationFrame(() => this.scrollToPage(after + 1));
  }

  toggleRuler() {
    if (this.ruler) { this.ruler.remove(); this.ruler = null; }
    else {
      this.ruler = new Ruler($('.ed-body', this.el), e => {
        if (!['stift', 'marker'].includes(this.tool) || !this.draws(e)) return false;
        this.down(e);
        return !!this.active;
      });
      toast('Lineal: mit dem Finger verschieben, am runden Griff drehen. Zeichne an der Kante entlang.', 3800);
    }
    this.renderOpts();
  }

  // ---------- Mindmap ----------
  editMap(v, id) {
    const it = v.page.items.find(i => i.id === id);
    if (it?.map) this.openMap(v, it);
    else if (it?.formula) this.openFormula(v, it);
  }

  // Ohne Angabe: neue Mindmap. draft: wiederhergestellter Zwischenstand.
  async openMap(v = null, item = null, draft = null) {
    if (this.mm || this.mmLoading) return;
    this.mmLoading = true;
    try {
      document.activeElement?.blur?.();
      closeMenus();
      this.clearSelection();
      const { MindMap } = await import('./mindmap.js');
      if (this.closing) return;
      const page = v ? v.page : this.currentView()?.page, i = this.nb.pages.indexOf(page);
      const key = { nb: this.nb.id, page: page?.id, item: item?.id || null };
      this.mm = new MindMap({
        map: draft || (item && structuredClone(item.map)),
        sources: item || draft ? [] : [
          { name: 'Aus allen Überschriften', hint: 'Das ganze Heft als Übersicht', make: () => mapFromNotebook(this.nb) },
          ...(this.nb.pages.length > 1 ? [{ name: 'Nur diese Seite', hint: `Überschriften von Seite ${i + 1}`, make: () => mapFromNotebook(this.nb, i) }] : []),
        ],
        onSave: map => this.saveMap(map, page, item),
        onDraft: map => { try { localStorage.setItem(DRAFT, JSON.stringify({ ...key, map })); } catch { /* voll oder nicht erlaubt */ } },
        onClose: keep => { this.mm = null; if (!keep) clearDraft(); },
      });
    } catch (e) { console.error(e); this.mm = null; toast('Die Mindmap ließ sich nicht öffnen.'); }
    finally { this.mmLoading = false; }
  }

  async saveMap(map, page, item) {
    const L = layoutMap(map);
    const file = await lib.storeFile(this.nb.id, await mapPNG(L), 'png', 'mindmap-');
    // 0.8: Schrift auf dem Papier etwa so groß wie getippter Text
    const f = this.placeLive(page, item, { file, map }, L.bounds, 0.8, old => layoutMap(old.map).bounds);
    if (!item && f.w / L.bounds.w < 0.45) toast('Die Mindmap ist groß. Auf einer Seite im Querformat ist sie besser lesbar (⋯, „Papier und Format“).', 5000);
  }

  // Legt eine Mindmap oder Formel auf die Seite oder ersetzt die vorhandene. B: natürliche Größe, k0: Maßstab für neue.
  placeLive(page, item, data, B, k0, was) {
    const v = this.views.find(x => x.page === page) || this.currentView();
    const old = item && v.page.items.find(i => i.id === item.id);
    if (!old) {
      this.scrollIntoViewIfNeeded(v);
      if (v !== this.currentView()) this.current = v.index;
      this.dropIn([{ id: uuid(), type: 'image', frame: { x: 0, y: 0, w: B.w * k0, h: B.h * k0 }, ...data }], B.w * k0, B.h * k0, true);
      const over = v.el.getBoundingClientRect().top + (v.page.items.at(-1).frame.y + v.page.items.at(-1).frame.h) * this.z + 30 - this.scroller.getBoundingClientRect().bottom;
      if (over > 0) this.scroller.scrollTop += over;
      return v.page.items.at(-1).frame;
    }
    // Größe der Schrift behalten. Mindmaps wachsen um die Mitte, Formeln nach rechts. Nie über den Rand hinaus.
    const S = v.page.size, f = old.frame;
    const k = Math.min(f.w / was(old).w, (S.w - 20) / B.w, (S.h - 20) / B.h), w = B.w * k, hh = B.h * k;
    const x = data.formula ? f.x : f.x + f.w / 2 - w / 2;
    const frame = { x: clamp(x, Math.min(f.x, 10), S.w - w - 10), y: clamp(f.y + f.h / 2 - hh / 2, Math.min(f.y, 10), S.h - hh - 10), w, h: hh };
    this.commit(v, v.page.items, v.page.items.map(i => i === old ? { ...old, frame, ...data } : i), { full: true });
    return frame;
  }

  // ---------- Formeln ----------
  async openFormula(v = null, item = null, draft = null) {
    if (this.mm || this.mmLoading) return;
    this.mmLoading = true;
    try {
      document.activeElement?.blur?.();
      closeMenus();
      this.clearSelection();
      const { FormulaPad } = await import('./formula.js');
      if (this.closing) return;
      const view = v || this.currentView(), page = view?.page;
      const key = { kind: 'formula', nb: this.nb.id, page: page?.id, item: item?.id || null };
      this.mm = new FormulaPad({
        formula: draft || (item && structuredClone(item.formula)), fresh: !item,
        color: view && this.isDark(view) ? '#ffffff' : '#1a1c24',
        onSave: formula => this.saveFormula(formula, page, item),
        onDraft: formula => { try { localStorage.setItem(DRAFT, JSON.stringify({ ...key, formula })); } catch { /* voll oder nicht erlaubt */ } },
        onClose: keep => { this.mm = null; if (!keep) clearDraft(); },
      });
    } catch (e) { console.error(e); this.mm = null; toast('Das Formel-Fenster ließ sich nicht öffnen.'); }
    finally { this.mmLoading = false; }
  }
  async saveFormula(formula, page, item) {
    const L = layoutFormula(formula);
    const file = await lib.storeFile(this.nb.id, await formulaPNG(L), 'png', 'formel-');
    this.placeLive(page, item, { file, formula }, L.bounds, 0.62, old => layoutFormula(old.formula).bounds);
  }
  // Schwarze Formeln werden auf dunklem Papier weiß und umgekehrt. Ergebnis: id → neuer Baustein
  async flipFormulas(items, dark) {
    const out = new Map();
    for (const it of items) {
      if (!it.formula || it.formula.color !== (dark ? '#1a1c24' : '#ffffff')) continue;
      try {
        const formula = { ...it.formula, color: dark ? '#ffffff' : '#1a1c24' };
        out.set(it.id, { ...it, formula, file: await lib.storeFile(this.nb.id, await formulaPNG(layoutFormula(formula)), 'png', 'formel-') });
      } catch (e) { console.warn(e); }
    }
    return out;
  }

  // Wurde Inkleaf mitten in einer Mindmap oder Formel beendet, liegt noch ein Zwischenstand da.
  async offerDraft() {
    let d;
    try { d = JSON.parse(localStorage.getItem(DRAFT) || 'null'); } catch { d = null; }
    if (!d || d.nb !== this.nb.id || this.closing || this.mm) return;
    const fx = d.kind === 'formula', data = fx ? cleanFormula(d.formula) : cleanMap(d.map);
    const v = this.views.find(x => x.page.id === d.page), item = v?.page.items.find(i => i.id === d.item && (fx ? i.formula : i.map));
    if (!data) { clearDraft(); return; }
    const what = fx ? 'eine Formel' : `die Mindmap „${data.nodes[0].t.replace(/\n/g, ' ').slice(0, 60)}“`;
    const ok = await dialog({ title: `${fx ? 'Formel' : 'Mindmap'} weiter bearbeiten?`, text: `Beim letzten Mal war ${what} noch nicht fertig. Inkleaf hat den Zwischenstand aufgehoben.`, ok: 'Weiter bearbeiten', cancel: 'Verwerfen' });
    if (this.closing) return;
    if (!ok) { clearDraft(); return; }
    if (v) this.scrollToPage(v.index, false);
    if (fx) this.openFormula(v || null, item || null, data); else this.openMap(v || null, item || null, data);
  }

  // ---------- Sticker und eigene Vorlagen ----------
  async stickerPanel(anchor) {
    const mine = await own.all();
    const box = h(`<div class="stickers">
      <div class="st-head">Sticker</div>
      <div class="st-grid">${STICKERS.map(s => `<button data-st="${s.id}" title="${s.name}" aria-label="${s.name}">${svgOf(s)}</button>`).join('')}</div>
      <div class="st-head">Eigene Vorlagen</div>
      ${mine.length ? `<div class="st-grid own">${mine.map(s => `<span class="st-own"><button data-own="${esc(s.id)}" title="${esc(s.name)}" aria-label="${esc(s.name)}"><img alt="" src="${esc(s.thumb)}"></button><button class="st-x" data-delown="${esc(s.id)}" aria-label="Vorlage löschen">${icon('close')}</button></span>`).join('')}</div>`
        : '<p class="muted tiny">Umkreise etwas mit dem Lasso und tippe auf den Stern. Dann liegt es hier zum Wiederverwenden.</p>'}
    </div>`);
    box.addEventListener('click', async e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.delown) {
        closeMenus();
        if (await confirmDialog('Vorlage löschen?', 'Schon eingefügte Kopien in deinen Heften bleiben.')) { await own.remove(b.dataset.delown); toast('Vorlage gelöscht.'); }
        return;
      }
      closeMenus();
      try {
        if (b.dataset.st) {
          const s = STICKERS.find(x => x.id === b.dataset.st);
          const file = await stickerFile(this.nb.id, s);
          this.dropIn([{ id: uuid(), type: 'image', frame: { x: 0, y: 0, w: s.w, h: s.h }, file }], s.w, s.h);
        } else {
          const s = mine.find(x => x.id === b.dataset.own);
          this.dropIn(await own.place(this.nb.id, s), s.w, s.h);
        }
      } catch (err) { console.error(err); toast('Das ließ sich nicht einfügen.'); }
    });
    popover(anchor, box, 'wide-pop');
  }

  // Legt Dinge in die Mitte des sichtbaren Bereichs und wählt sie aus. free: nicht auf vorhandene Dinge legen.
  dropIn(items, w, ht, free = false) {
    const v = this.currentView();
    if (!v) return;
    if (!v.rendered) this.renderView(v);
    const S = v.page.size, k = Math.min(1, (S.w - 40) / w, (S.h - 40) / ht);
    if (k < 1) { items = items.map(i => scaleItem(i, 0, 0, k)); w *= k; ht *= k; }
    const sr = this.scroller.getBoundingClientRect(), r = v.el.getBoundingClientRect();
    const mid = (Math.max(sr.top, r.top) + Math.min(sr.bottom, r.bottom)) / 2;
    const x = (S.w - w) / 2;
    let y = clamp((mid - r.top) / this.z - ht / 2, 20, Math.max(20, S.h - ht - 20));
    if (free) {
      const taken = v.page.items.map(itemBounds).filter(b => b.x < x + w && b.x + b.w > x).sort((a, b) => a.y - b.y);
      let t = y;
      for (const b of taken) if (b.y < t + ht + 6 && b.y + b.h + 6 > t) t = b.y + b.h + 12;
      if (t + ht <= S.h - 20) y = t; // kein Platz mehr darunter: Mitte
    }
    items = items.map(i => moveItem(i, x, y));
    this.commit(v, v.page.items, [...v.page.items, ...items], { full: true });
    this.setTool('lasso');
    this.sel = { v, ids: new Set(items.map(i => i.id)) };
    this.drawSelection();
  }

  async saveTemplate() {
    if (!this.sel) return;
    const items = this.selItems(), page = this.sel.v.page;
    const r = await dialog({ title: 'Als Vorlage sichern', text: 'Du findest sie danach in jedem Heft unter „Einfügen“, „Sticker und Vorlagen“.', fields: [{ id: 'n', label: 'Name', value: '', placeholder: 'z. B. Koordinatensystem' }], ok: 'Sichern' });
    if (!r) return;
    try {
      const pic = await this.snapshot({ ...page, pdf: null, paper: isDark(page.paper) ? page.paper : 'blanko' }, items, 200);
      const thumb = pic ? await new Promise(res => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = () => res(''); f.readAsDataURL(pic); }) : '';
      await own.add(this.nb.id, items, thumb, r.n.trim() || 'Vorlage');
      toast('Vorlage gesichert. Du findest sie unter „Einfügen“.');
    } catch (e) { console.error(e); toast('Die Vorlage ließ sich nicht sichern.'); }
  }

  async goToPage() {
    const n = this.nb.pages.length;
    const r = await dialog({ title: 'Gehe zu Seite', fields: [{ id: 'p', label: `Seite (1 bis ${n})`, value: String((this.current ?? 0) + 1) }], ok: 'Springen',
      validate: x => (+x.p >= 1 && +x.p <= n) ? null : `Bitte eine Zahl von 1 bis ${n}.` });
    if (r) this.scrollToPage(Math.round(+r.p) - 1);
  }

  // Tabelle aus geraden Linien: lässt sich mit dem Pencil ausfüllen, mit dem Lasso verschieben und größer ziehen.
  async insertTable() {
    const r = await dialog({
      title: 'Tabelle einfügen',
      fields: [
        { id: 'rows', label: 'Zeilen', type: 'select', value: '5', options: Array.from({ length: 19 }, (_, i) => ({ value: String(i + 2), label: String(i + 2) })) },
        { id: 'cols', label: 'Spalten', type: 'select', value: '3', options: Array.from({ length: 8 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) })) },
      ],
      ok: 'Einfügen',
    });
    if (!r) return;
    const v = this.currentView();
    if (!v) return;
    if (!v.rendered) await this.renderView(v);
    const { w: pw, h: ph } = v.page.size;
    const R = +r.rows, C = +r.cols;
    // an Linien bzw. Kästchen ausrichten, damit es ordentlich aussieht
    const paper = v.page.pdf ? 'blanko' : v.page.paper;
    const rowH = paper === 'kariert' || paper === 'gepunktet' ? GRID * 2 : LINE;
    const colW = Math.min(150, Math.floor((pw - 120) / C / (paper === 'kariert' || paper === 'gepunktet' ? GRID : 1)) * (paper === 'kariert' || paper === 'gepunktet' ? GRID : 1));
    const W = colW * C, H = rowH * R;
    let x0 = Math.max(40, (pw - W) / 2);
    const sr = this.scroller.getBoundingClientRect(), vr = v.el.getBoundingClientRect();
    let y0 = clamp(((sr.top + sr.height / 3) - vr.top) / this.z, 40, Math.max(40, ph - H - 40));
    // nicht auf vorhandene Schrift legen: unter den untersten Inhalt, wenn dort noch Platz ist
    const used = v.page.items.filter(i => i.type !== 'tape').map(itemBounds);
    const bottom = used.length ? Math.max(...used.map(b => b.y + b.h)) + 18 : 0;
    if (bottom > y0 && bottom + H < ph - 30) y0 = bottom;
    if (paper === 'liniert' || paper === 'cornell') { y0 = FIRST + Math.round((y0 - FIRST) / LINE) * LINE; if (paper === 'liniert') x0 = Math.max(62, x0); }
    if (paper === 'kariert' || paper === 'gepunktet') {
      const ox = (pw % GRID) / 2, oy = (ph % GRID) / 2;
      x0 = ox + Math.round((x0 - ox) / GRID) * GRID; y0 = oy + Math.round((y0 - oy) / GRID) * GRID;
    }
    const col = { ...INK[0] };
    const line = (a, b, wd) => strokeItem({ points: [a, b], color: col, width: wd, kind: 'stift', straight: true });
    const items = [];
    for (let i = 0; i <= R; i++) items.push(line([x0, y0 + i * rowH], [x0 + W, y0 + i * rowH], i === 0 || i === R || i === 1 ? 1.4 : 0.9));
    for (let j = 0; j <= C; j++) items.push(line([x0 + j * colW, y0], [x0 + j * colW, y0 + H], j === 0 || j === C ? 1.4 : 0.9));
    this.commit(v, v.page.items, [...v.page.items, ...items], { full: true });
    this.setTool('lasso');
    this.sel = { v, ids: new Set(items.map(i => i.id)) };
    this.drawSelection();
    toast('Tabelle eingefügt. Mit dem Lasso verschieben oder an der Ecke größer ziehen.', 3500);
  }

  async insertPDF() {
    const [f] = await pickFiles('application/pdf,.pdf');
    if (!f) return;
    const b = busy('PDF wird eingefügt …');
    try {
      const pages = await lib.pdfPages(this.nb.id, f);
      const i = this.current ?? 0;
      const before = this.nb.pages, after = before.slice();
      after.splice(i + 1, 0, ...pages);
      this.setPages(before, after);
      requestAnimationFrame(() => this.scrollToPage(i + 1));
      toast(`${pages.length} Seite${pages.length === 1 ? '' : 'n'} eingefügt.`);
    } catch (e) { console.error(e); toast('Dieses PDF ließ sich nicht öffnen.'); }
    finally { b.done(); }
  }

  async insertImage() {
    const [f] = await pickFiles('image/*');
    if (!f) return;
    try {
      const bmp = await createImageBitmap(f);
      let blob = f, ext = /png/.test(f.type) ? 'png' : 'jpg';
      // große Fotos verkleinern und HEIC in JPEG umwandeln (spart Platz, PDF-Export versteht es)
      if (Math.max(bmp.width, bmp.height) > 2400 || !/png|jpe?g/.test(f.type)) {
        const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
        const c = document.createElement('canvas');
        c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
        c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
        blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.88)); ext = 'jpg';
      }
      const file = await lib.storeFile(this.nb.id, blob, ext);
      const v = this.currentView();
      const W = Math.min(320, v.page.size.w - 80), H = W * bmp.height / bmp.width;
      const sr = this.scroller.getBoundingClientRect(), r = v.el.getBoundingClientRect();
      const cy = clamp(((sr.top + sr.height / 2) - r.top) / this.z - H / 2, 20, v.page.size.h - H - 20);
      const item = { id: uuid(), type: 'image', frame: { x: (v.page.size.w - W) / 2, y: cy, w: W, h: H }, file };
      this.commit(v, v.page.items, [...v.page.items, item], { full: false });
      this.setTool('lasso');
      this.sel = { v, ids: new Set([item.id]) };
      this.drawSelection();
    } catch (e) { console.error(e); toast('Dieses Bild ließ sich nicht öffnen.'); }
  }

  async exportPDF() {
    document.activeElement?.blur?.();
    await lib.flush();
    const b = busy('PDF wird erstellt …');
    try {
      const file = await exportPDF(this.nb, (i, n) => b.set(`PDF wird erstellt … Seite ${i} von ${n}`));
      b.done();
      await shareFile(file);
    } catch (e) { b.done(); console.error(e); toast('Das PDF konnte nicht erstellt werden.'); }
  }

  async exportWord() {
    document.activeElement?.blur?.();
    await new Promise(r => setTimeout(r, 10));
    const { exportDocx } = await import('./docx.js');
    const b = busy('Word-Datei wird erstellt …');
    try {
      const { file, texts, images, ink } = await exportDocx(this.nb);
      b.done();
      if (!texts && !images) { toast('In diesem Heft gibt es noch keinen getippten Text und keine Bilder. Handschrift bekommst du als PDF.', 4500); return; }
      await shareFile(file);
      if (ink) toast('Handschrift und Zeichnungen sind nicht in der Word-Datei. Dafür gibt es „Als PDF teilen“.', 5000);
    } catch (e) { b.done(); console.error(e); toast('Die Word-Datei konnte nicht erstellt werden.'); }
  }

  async exportFile() {
    await lib.flush();
    const file = await lib.exportFile(this.nb);
    await shareFile(file);
  }

  async rename() {
    const r = await dialog({ title: 'Heft umbenennen', fields: [{ id: 't', label: 'Name', value: this.nb.title }], ok: 'Umbenennen' });
    if (!r || !r.t.trim()) return;
    this.nb.title = r.t.trim();
    $('.ed-title .t', this.el).textContent = this.nb.title;
    lib.touch(this.nb, { thumb: false });
  }

  onKey(e) {
    if (e.target.closest?.('input, textarea, [contenteditable=true], [contenteditable=plaintext-only]')) {
      if (e.key === 'Escape') e.target.blur();
      return;
    }
    if ($('.modal')) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? this.redo() : this.undo(); return; }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); this.redo(); return; }
    if (mod && e.key.toLowerCase() === 'c' && this.sel) { this.clip = structuredClone(this.selItems()); toast('Kopiert.'); return; }
    if (mod && e.key.toLowerCase() === 'v' && this.clip) { e.preventDefault(); this.paste(); return; }
    if (mod && (e.key === '+' || e.key === '=')) { e.preventDefault(); this.zoomCenter(1.2); return; }
    if (mod && e.key === '-') { e.preventDefault(); this.zoomCenter(1 / 1.2); return; }
    if (mod && e.key === '0') { e.preventDefault(); this.fitOnResize = true; this.setZoom(this.fitZoom()); return; }
    if ((e.key === 'Backspace' || e.key === 'Delete') && this.sel) { e.preventDefault(); this.deleteSel(); return; }
    if (e.key === 'Escape') { this.clearSelection(); closeMenus(); return; }
    if (mod || e.altKey) return;
    const t = TOOLS.find(x => x.key === e.key.toLowerCase());
    if (t) this.setTool(t.id);
  }

  zoomCenter(f) {
    const r = this.scroller.getBoundingClientRect();
    this.zoomAround(this.z * f, r.left + r.width / 2, r.top + r.height / 2);
  }

  async close() {
    this.closing = true;
    clearTimeout(this.draftT);
    this.mm?.close(true);
    document.activeElement?.blur?.();
    await new Promise(r => setTimeout(r, 10));
    closeMenus();
    removeEventListener('keydown', this.keyHandler);
    document.removeEventListener('visibilitychange', this.visHandler);
    document.removeEventListener('selectionchange', this.selHandler);
    this.ruler?.remove();
    this.present?.close();
    this.resetInput();
    this.io.disconnect();
    this.ro.disconnect();
    this.thumbIO?.disconnect();
    for (const v of this.views) { v.bg.width = v.bg.height = v.ink.width = v.ink.height = 0; }
    this.live.width = this.live.height = 0;
    await lib.flush();
    await lib.makeThumb(this.nb);
    for (const p of this.urls.values()) p.then(u => u && URL.revokeObjectURL(u));
    for (const u of this.thumbURLs?.values() || []) URL.revokeObjectURL(u);
    forgetDocs(this.nb.id);
    await lib.tidyMaps(this.nb).catch(e => console.warn(e));
    setStatus('saved');
    this.onClose?.();
  }
}


export function paperChip(p) {
  const lines = {
    blanko: '',
    liniert: '<path d="M2 8h20M2 13h20M2 18h20" stroke="#8fb3e0"/><path d="M6 2v20" stroke="#e58b8b"/>',
    kariert: '<path d="M2 6h20M2 10h20M2 14h20M2 18h20M6 2v20M10 2v20M14 2v20M18 2v20" stroke="#a9c5ea"/>',
    gepunktet: [6, 10, 14, 18].flatMap(y => [6, 10, 14, 18].map(x => `<circle cx="${x}" cy="${y}" r=".9" fill="#8796ab"/>`)).join(''),
    cornell: '<path d="M2 6h20M8 6v12M2 18h20" stroke="#e58b8b"/><path d="M8 10h14M8 14h14" stroke="#8fb3e0"/>',
    noten: '<path d="M3 6h18M3 7.6h18M3 9.2h18M3 10.8h18M3 14h18M3 15.6h18M3 17.2h18M3 18.8h18" stroke="#9aa3ab" stroke-width=".6"/>',
    vokabeln: '<path d="M2 10h20M2 14h20M2 18h20" stroke="#8fb3e0"/><path d="M12 5v17M2 6h20" stroke="#e58b8b"/>',
    todo: '<path d="M4 6h3v3H4zM4 11h3v3H4zM4 16h3v3H4z" stroke="#7d8790" fill="none"/><path d="M9.5 9h11M9.5 14h11M9.5 19h11" stroke="#8fb3e0"/>',
    woche: '<path d="M4 6h16v14H4zM4 8.8h16M4 11.6h16M4 14.4h16M4 17.2h16" stroke="#9aa3ab" stroke-width=".8" fill="none"/>',
    millimeter: '<path d="M4 2v20M6 2v20M10 2v20M12 2v20M14 2v20M18 2v20M20 2v20M2 4h20M2 6h20M2 10h20M2 12h20M2 14h20M2 18h20M2 20h20" stroke="#f3cdb8" stroke-width=".5"/><path d="M8 2v20M16 2v20M2 8h20M2 16h20" stroke="#e79a78" stroke-width=".7"/>',
  }[p.id] || '';
  if (isDesign(p.id)) {
    const [bg, bar] = { 'folie-hell': ['#fff', '<path d="M1.5 17.5h21v1.5h-21z" fill="#1f7054"/>'], 'folie-blatt': ['#174a37', '<path d="M1.5 5h1.2v14H1.5z" fill="#4ab38b"/>'], 'folie-nacht': ['#13171f', '<path d="M1.5 18h6v1h-6z" fill="#e8553d"/>'], 'folie-korall': ['#fff', '<path d="M1.5 5h21v1.8h-21z" fill="#e8553d"/>'], 'folie-sand': ['#fbf3e4', '<path d="M3.5 16.5h4v.9h-4z" fill="#d1a86b"/>'] }[p.id];
    return `<svg viewBox="0 0 24 24" class="paper-ic"><rect x="1.5" y="5" width="21" height="14" fill="${bg}"/>${bar}<path d="M5 9.5h9" stroke="${isDark(p.id) ? '#fff' : '#333'}" stroke-width="1.5" stroke-linecap="round"/><rect x="1.5" y="5" width="21" height="14" fill="none" stroke="#c9ccd2"/></svg><span>${esc(p.name)}</span>`;
  }
  return `<svg viewBox="0 0 24 24" class="paper-ic"><rect x="1.5" y="1.5" width="21" height="21" rx="2" fill="#fff" stroke="#c9ccd2"/>${lines}</svg><span>${esc(p.name)}</span>`;
}

export function formatChip(f) {
  const k = 30 / Math.max(f.w, f.h), w = f.w * k, ht = f.h * k;
  return `<svg viewBox="0 0 36 36" class="paper-ic"><rect x="${18 - w / 2}" y="${18 - ht / 2}" width="${w}" height="${ht}" rx="2" fill="#fff" stroke="#8b949c"/></svg><span>${esc(f.name)}</span>`;
}
const layoutChip = l => `<svg viewBox="0 0 24 24" class="paper-ic"><rect x="1.5" y="4.5" width="21" height="14.5" rx="1.5" fill="#fff" stroke="#c9ccd2"/><g stroke="#4c5a52" stroke-width="1.5" stroke-linecap="round" fill="none">${l.svg}</g></svg><span>${esc(l.name)}</span>`;

export function slideItems(layout, page) {
  const color = isDark(page.paper) ? WHITE : INK[0];
  return layoutBoxes(layout, page.size).map(b => {
    const it = textItem(b.frame, '', { size: b.size, color: { ...color }, ph: b.ph });
    setParas(it, [{ ...(b.h ? { h: b.h } : {}), ...(b.l ? { l: b.l } : {}), ...(b.a ? { a: b.a } : {}), r: [] }]);
    if (b.h) it.frame.h *= 1.6;
    return it;
  });
}

// ---------- Hilfsfunktionen ----------
// Umfärben: eigene Farben einzelner Wörter gehen in der neuen Farbe auf.
function recolor(it, col) {
  if (it.kind === 'marker') return it;
  const out = { ...it, color: { ...col } };
  if (it.rich) setParas(out, parasOf(it).map(p => ({ ...p, r: p.r.map(({ c, ...x }) => x) })));
  return out;
}
function flipInk(it, toDark) {
  if ((it.type !== 'stroke' && it.type !== 'text') || it.kind === 'marker') return it;
  const bad = c => toDark ? lum(c) < 0.25 : lum(c) > 0.9;
  const to = toDark ? WHITE : INK[0];
  const out = bad(it.color) ? { ...it, color: { ...to } } : { ...it };
  if (it.rich) setParas(out, parasOf(it).map(p => ({ ...p, r: p.r.map(x => x.c && bad(hexToRGBA(x.c)) ? { ...x, c: rgbaToHex(to) } : x) })));
  return out;
}
function pointInPoly(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Genauer Radierer: Strich an den radierten Stellen auftrennen.
function splitStroke(s, pts, R) {
  // gerade Striche (Formen) erst verdichten, damit auch die Mitte langer Linien radiert werden kann
  let P = s.points, Pr = s.pressure;
  if (P.some((p, i) => i && Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]) > 2)) {
    const np = [P[0]], npr = Pr ? [Pr[0]] : null;
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
      for (let k = 1; k <= n; k++) {
        np.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
        if (npr) npr.push(Pr[i - 1] + (Pr[i] - Pr[i - 1]) * k / n);
      }
    }
    P = np; Pr = npr;
  }
  const rr = R + s.width / 2;
  const keep = P.map(p => !pts.some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) <= rr));
  const out = [];
  let cur = null;
  for (let i = 0; i < P.length; i++) {
    if (keep[i]) {
      if (!cur) cur = { pts: [], pr: [] };
      cur.pts.push(P[i]);
      if (Pr) cur.pr.push(Pr[i]);
    } else if (cur) { out.push(cur); cur = null; }
  }
  if (cur) out.push(cur);
  return out.filter(c => c.pts.length > 1).map(c => {
    const n = { ...s, id: uuid(), points: c.pts };
    if (Pr) n.pressure = c.pr; else delete n.pressure;
    return n;
  });
}
