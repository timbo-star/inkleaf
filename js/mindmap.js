// Das Mindmap-Fenster: Themen antippen, schreiben, umhängen, einklappen. Für Pencil, Finger und Maus.
import { THEMES, MAP_LAYOUTS, MAP_TEMPLATES, MAX_NODES, MAX_TEXT, LINEH, newId, cleanText, cleanMap, parseOutline, rootOf, kidsOf, under, styleOf, layoutMap, edgesSVG, nodeSVG, mapSVG } from './mapcore.js';
import { icon, esc, h, $, $$, toast, dialog, confirmDialog, menu, popover, closeMenus } from './ui.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class MindMap {
  // map: vorhandene Mindmap oder null (dann kommt zuerst die Auswahl der Vorlage)
  // sources: [{ name, hint, make() → Themen }] für „aus Überschriften“
  constructor({ map = null, sources = [], onSave, onClose, onDraft }) {
    Object.assign(this, { sources, onSave, onClose, onDraft });
    this.view = { x: 0, y: 0, k: 1 };
    this.U = []; this.R = [];
    this.pts = new Map();
    this.t0 = performance.now();
    const el = h(`<div class="mm" role="dialog" aria-modal="true" aria-label="Mindmap">
      <header class="mm-top">
        <button class="btn ghost" data-m="cancel" aria-label="Abbrechen">${icon('close')}<span>Abbrechen</span></button>
        <div class="mm-mid">
          <button class="icon-btn" data-m="undo" aria-label="Rückgängig" title="Rückgängig">${icon('undo')}</button>
          <button class="icon-btn" data-m="redo" aria-label="Wiederholen" title="Wiederholen">${icon('redo')}</button>
          <button class="chip" data-m="layout" title="Anordnung">${icon('mindmap')}<span></span></button>
          <button class="chip" data-m="theme" title="Farben">${icon('palette')}<span>Farben</span></button>
          <button class="chip" data-m="list" title="Liste einfügen">${icon('ul')}<span>Liste</span></button>
        </div>
        <button class="btn primary" data-m="done">Fertig</button>
      </header>
      <div class="mm-stage" tabindex="-1">
        <svg class="mm-svg"><g class="mm-world"><g class="mm-edges"></g><g class="mm-nodes"></g></g></svg>
        <textarea class="mm-ta" rows="1" tabindex="-1" maxlength="${MAX_TEXT}" placeholder="Thema" aria-label="Text des Themas" enterkeyhint="next" autocapitalize="sentences"></textarea>
        <p class="mm-hint"></p>
        <button class="icon-btn mm-fit" data-m="fit" aria-label="Alles zeigen" title="Alles zeigen">${icon('fit')}</button>
      </div>
      <div class="mm-bar" role="toolbar" aria-label="Thema bearbeiten">
        <button data-m="child" title="Unterthema (Tab)">${icon('child')}<span>Unterthema</span></button>
        <button data-m="sib" title="Thema daneben (Enter)">${icon('sibling')}<span>Daneben</span></button>
        <button data-m="edit" title="Text ändern">${icon('text')}<span>Text</span></button>
        <button data-m="color" title="Farbe">${icon('palette')}<span>Farbe</span></button>
        <button data-m="fold" title="Ein- oder ausklappen">${icon('fold')}<span>Einklappen</span></button>
        <button data-m="del" class="danger" title="Löschen">${icon('trash')}<span>Löschen</span></button>
      </div>
    </div>`);
    this.el = el;
    this.stage = $('.mm-stage', el);
    this.world = $('.mm-world', el);
    this.ta = $('.mm-ta', el);
    document.body.append(el);
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-m]');
      if (b && !b.disabled && performance.now() - this.t0 > 350) this.act(b.dataset.m, b);
    });
    this.bind();
    if (map) this.load(map);
    else this.choose();
  }

  load(map, editRoot = false) {
    this.map = map;
    this.U = []; this.R = [];
    this.sel = rootOf(map).id;
    this.render();
    this.first = this.snap();
    this.fit();
    if (editRoot) this.edit(this.sel);
    else this.stage.focus({ preventScroll: true });
  }

  // ---------- Vorlage wählen ----------
  choose() {
    this.el.classList.add('choosing');
    const card = (name, svg, i, hint = '') => `<button type="button" class="mm-tpl" data-t="${i}">${svg}<b>${esc(name)}</b>${hint ? `<small>${esc(hint)}</small>` : ''}</button>`;
    const made = MAP_TEMPLATES.map(t => () => ({ layout: t.layout, theme: 'bunt', nodes: parseOutline(t.text) }));
    const src = this.sources.map(s => ({ ...s, nodes: s.make() })).filter(s => s.nodes);
    const pre = m => mapSVG(layoutMap(m));
    const box = h(`<div class="mm-choose"><div class="mm-choose-in">
      <h2>Neue Mindmap</h2>
      ${src.length ? `<h3>Aus deinem Heft</h3><div class="mm-tpls">${src.map((s, i) => card(s.name, pre({ layout: 'mind', theme: 'bunt', nodes: structuredClone(s.nodes) }), 's' + i, s.hint)).join('')}</div>` : ''}
      <h3>Vorlage</h3>
      <div class="mm-tpls">${MAP_TEMPLATES.map((t, i) => card(t.name, pre(made[i]()), i)).join('')}
        <button type="button" class="mm-tpl list" data-t="list">${icon('ul')}<b>Aus einer Liste</b><small>Text einfügen, Einrückungen werden Unterthemen</small></button></div>
      ${src.length ? '' : '<p class="muted tiny">Tipp: Hat dein Heft getippte Überschriften, kann Inkleaf daraus eine Mindmap machen.</p>'}
      <div class="row end"><button type="button" class="btn ghost" data-t="x">Abbrechen</button></div>
    </div></div>`);
    this.el.append(box);
    box.addEventListener('click', async e => {
      const b = e.target.closest('[data-t]');
      if (!b || performance.now() - this.t0 < 350) return;
      const t = b.dataset.t;
      if (t === 'x') { this.close(); return; }
      let map;
      if (t === 'list') {
        const nodes = await this.askList('Mindmap aus einer Liste');
        if (!nodes) return;
        map = { layout: 'mind', theme: 'bunt', nodes };
      } else if (t[0] === 's') map = { layout: 'mind', theme: 'bunt', nodes: src[+t.slice(1)].nodes };
      else map = made[+t]();
      box.remove();
      this.el.classList.remove('choosing');
      this.load(map, t === '0');
    });
    $('.mm-tpl', box)?.focus({ preventScroll: true });
  }

  async askList(title) {
    const r = await dialog({
      title, text: 'Eine Zeile ist ein Thema. Eingerückte Zeilen werden Unterthemen.',
      fields: [{ id: 't', label: 'Liste', type: 'textarea', rows: 9, placeholder: 'Zelle\n  Zellkern\n  Zellwand\n    nur Pflanzen' }],
      ok: 'Übernehmen', validate: v => (parseOutline(v.t) ? '' : 'Schreib oder füge zuerst eine Liste ein.'),
    });
    return r ? parseOutline(r.t) : null;
  }

  // ---------- Zustand ----------
  get(id) { return this.map.nodes.find(n => n.id === id); }
  snap() { return JSON.stringify(this.map); }
  changed() { return !!this.map && this.snap() !== this.first; }
  // Führt eine Änderung aus und merkt sie sich für „Rückgängig“.
  change(fn) {
    this.finish();
    const before = this.snap();
    fn();
    this.render();
    this.record(before);
  }
  record(before) {
    if (this.snap() === before) return;
    this.U.push(before);
    if (this.U.length > 150) this.U.shift();
    this.R = [];
    this.bar();
    this.draft();
  }
  jump(from, to) {
    this.finish();
    if (!from.length) return;
    to.push(this.snap());
    this.restore(from.pop());
    this.draft();
  }
  restore(s) {
    this.map = JSON.parse(s);
    if (!this.get(this.sel)) this.sel = rootOf(this.map).id;
    this.render();
  }
  // Zwischenstand sichern, falls das iPad die Seite im Hintergrund beendet
  draft(now = false) {
    clearTimeout(this.draftT);
    const go = () => { if (!this.closed && this.changed()) this.onDraft?.(this.map); };
    if (now) go(); else this.draftT = setTimeout(go, 500);
  }

  // ---------- Zeichnen ----------
  render() {
    const L = this.L = layoutMap(this.map);
    // Eingeklapptes ist nicht sichtbar: Auswahl auf das nächste sichtbare Oberthema legen
    while (this.sel && !L.box.has(this.sel)) this.sel = this.get(this.sel)?.p || rootOf(this.map).id;
    $('.mm-edges', this.world).innerHTML = edgesSVG(L);
    $('.mm-nodes', this.world).innerHTML = [...L.box.values()].map(q => {
      const id = q.n.id, on = id === this.sel, ed = this.ed?.id === id;
      const S = styleOf(q.d);
      return `<g class="mm-n" data-id="${id}" transform="translate(${q.x} ${q.y})">${on ? `<rect class="mm-sel" x="${-q.w / 2 - 5}" y="${-q.h / 2 - 5}" width="${q.w + 10}" height="${q.h + 10}" rx="${S.r + 5}"/>` : ''}${nodeSVG(q, L.org, { hideText: ed, foldBtn: on && q.d > 0 && !ed })}</g>`;
    }).join('');
    this.bar();
    this.place();
  }

  bar() {
    const n = this.sel && this.get(this.sel), root = n && !n.p, B = k => $(`[data-m=${k}]`, this.el);
    $('.mm-bar', this.el).classList.toggle('off', !n);
    B('undo').disabled = !this.U.length; B('redo').disabled = !this.R.length;
    B('sib').disabled = B('color').disabled = B('del').disabled = !n || root;
    B('fold').disabled = !n || root || !kidsOf(this.map, n.id).length;
    $('span', B('fold')).textContent = n?.f ? 'Ausklappen' : 'Einklappen';
    $('span', B('layout')).textContent = MAP_LAYOUTS.find(l => l.id === this.map.layout).name;
    $('.mm-hint', this.el).textContent = !n ? 'Tippe auf ein Thema.' : this.map.nodes.length < 3 ? 'Tippe unten auf „Unterthema“. Tippe ein Thema zweimal an, um den Text zu ändern.' : '';
  }

  // Ausschnitt setzen; das Textfeld bleibt genau auf seinem Thema.
  place() {
    const { x, y, k } = this.view;
    this.world.setAttribute('transform', `translate(${x} ${y}) scale(${k})`);
    const q = this.ed && this.L.box.get(this.ed.id);
    this.ta.classList.toggle('on', !!q);
    if (!q) return;
    const S = styleOf(q.d), slack = 5;
    Object.assign(this.ta.style, {
      left: x + (q.x - q.w / 2 - slack) * k + 'px', top: y + (q.y - q.h / 2) * k + 'px', width: (q.w + 2 * slack) * k + 'px', height: q.h * k + 2 + 'px',
      padding: `${S.py * k}px ${S.px * k}px`, fontSize: S.fs * k + 'px', fontWeight: S.fw, lineHeight: LINEH, color: this.ink(q),
    });
  }
  ink(q) { return /fill="(#[0-9a-f]{6})" text-anchor/.exec(nodeSVG(q, this.L.org))[1]; }

  // Sichtbare Fläche; die Bildschirmtastatur verdeckt den unteren Teil.
  area() {
    const r = this.stage.getBoundingClientRect(), vv = window.visualViewport;
    const bottom = vv ? Math.min(r.bottom, vv.offsetTop + vv.height) : r.bottom;
    return { w: r.width, h: Math.max(120, bottom - r.top) };
  }
  fit() {
    const B = this.L.bounds, A = this.area(), pad = Math.min(36, A.w * 0.05);
    const k = clamp(Math.min((A.w - 2 * pad) / B.w, (A.h - 2 * pad) / B.h), 0.15, 1.25);
    this.view = { k, x: A.w / 2 - (B.x + B.w / 2) * k, y: A.h / 2 - (B.y + B.h / 2) * k };
    this.place();
  }
  reveal(id, minK = 0) {
    const q = this.L.box.get(id), A = this.area(), v = this.view;
    if (!q) return;
    if (v.k < minK) this.zoom(minK / v.k, v.x + q.x * v.k, v.y + q.y * v.k);
    const k = v.k, w = q.w * k / 2 + 24, hh = q.h * k / 2 + 24, sx = v.x + q.x * k, sy = v.y + q.y * k;
    if (2 * w > A.w) v.x += A.w / 2 - sx; else v.x += clamp(sx, w, A.w - w) - sx;
    if (2 * hh > A.h) v.y += A.h / 2 - sy; else v.y += clamp(sy, hh, A.h - hh) - sy;
    this.place();
  }
  zoom(f, sx, sy) {
    const v = this.view, k = clamp(v.k * f, 0.15, 3);
    v.x = sx - (sx - v.x) / v.k * k; v.y = sy - (sy - v.y) / v.k * k; v.k = k;
    this.place();
  }

  // ---------- Themen ----------
  add(pid, after = null) {
    this.finish();
    if (this.map.nodes.length >= MAX_NODES) { toast(`Mehr als ${MAX_NODES} Themen passen nicht in eine Mindmap.`); return; }
    const snap = this.snap(), from = this.sel, n = { id: newId(), p: pid, t: '' }, a = this.map.nodes;
    delete this.get(pid).f;
    if (after) {
      // neben einem Hauptast: auf derselben Seite weiter
      if (after.s) n.s = after.s;
      a.splice(a.indexOf(after) + 1, 0, n);
    } else a.push(n);
    this.sel = n.id;
    this.edit(n.id, { fresh: true, snap, from });
  }
  child() { this.finish(); if (this.sel) this.add(this.sel); }
  sibling() {
    this.finish();
    const n = this.sel && this.get(this.sel);
    if (n) n.p ? this.add(n.p, n) : this.add(n.id);
  }
  remove() {
    const n = this.sel && this.get(this.sel);
    if (!n?.p) return;
    const sibs = kidsOf(this.map, n.p), i = sibs.indexOf(n), next = sibs[i + 1] || sibs[i - 1];
    const gone = new Set([n.id, ...under(this.map, n.id).map(x => x.id)]);
    this.change(() => { this.map.nodes = this.map.nodes.filter(x => !gone.has(x.id)); this.sel = next ? next.id : n.p; });
    if (gone.size > 1) toast(`${gone.size} Themen gelöscht. Mit „Rückgängig“ kommen sie zurück.`);
  }
  fold(id = this.sel) {
    const n = this.get(id);
    if (!n?.p || !kidsOf(this.map, id).length) return;
    this.change(() => { if (n.f) delete n.f; else n.f = true; });
  }
  addNodes(nodes, pid) {
    if (this.map.nodes.length + nodes.length > MAX_NODES) { toast(`Das sind zu viele Themen. Mehr als ${MAX_NODES} gehen nicht.`); return; }
    this.change(() => {
      delete this.get(pid).f;
      const top = nodes[0];
      top.p = pid;
      this.map.nodes.push(...nodes);
      this.sel = top.id;
    });
    this.fit();
  }

  // ---------- Schreiben ----------
  edit(id, { fresh = false, snap = null, from = null, initial = null } = {}) {
    this.finish();
    const n = this.get(id);
    if (!n) return;
    this.sel = id;
    this.ed = { id, fresh, from, before: n.t, snap: snap || this.snap() };
    const ta = this.ta;
    if (initial !== null) n.t = initial;
    ta.value = n.t;
    ta.setAttribute('enterkeyhint', fresh ? 'next' : 'done');
    this.render();
    ta.focus({ preventScroll: true });
    if (initial !== null) ta.setSelectionRange(initial.length, initial.length); else ta.select();
    const q = this.L.box.get(id);
    this.reveal(id, 16 / styleOf(q.d).fs);
  }
  typed() {
    const n = this.ed && this.get(this.ed.id);
    if (!n) return;
    n.t = cleanText(this.ta.value);
    this.render();
    this.reveal(n.id);
  }
  // keep = false: Text wie vorher. Ein neues Thema ohne Text verschwindet wieder.
  finish(keep = true) {
    const e = this.ed;
    if (!e) return false;
    this.ed = null;
    const n = this.get(e.id), t = cleanText(this.ta.value).trim();
    if (e.fresh && (!t || !keep)) {
      this.sel = e.from;
      this.restore(e.snap);
      return false;
    }
    n.t = keep && t ? t : e.before;
    this.render();
    this.record(e.snap);
    return true;
  }
  leave() { if (document.activeElement === this.ta) this.stage.focus({ preventScroll: true }); }

  // ---------- Knöpfe ----------
  act(a, b) {
    if (a === 'cancel') { this.cancel(); return; }
    if (!this.map) return;
    if (a !== 'child' && a !== 'sib') this.finish();
    switch (a) {
      case 'done': this.done(); break;
      case 'undo': this.jump(this.U, this.R); break;
      case 'redo': this.jump(this.R, this.U); break;
      case 'fit': this.fit(); break;
      case 'child': this.child(); break;
      case 'sib': this.sibling(); break;
      case 'edit': this.edit(this.sel); break;
      case 'fold': this.fold(); break;
      case 'del': this.remove(); break;
      case 'layout': menu(b, MAP_LAYOUTS.map(l => ({ label: l.name, icon: l.id === this.map.layout ? 'check' : 'mindmap', run: () => { this.change(() => { this.map.layout = l.id; }); this.fit(); } }))); break;
      case 'theme': this.themes(b); break;
      case 'color': this.colors(b); break;
      case 'list': this.addList(); break;
    }
  }
  themes(anchor) {
    const box = h(`<div class="mm-themes">${Object.entries(THEMES).map(([id, t]) => `<button data-th="${id}" aria-pressed="${id === this.map.theme}"><span>${t.pal.slice(0, 5).map(c => `<i style="background:${c}"></i>`).join('')}</span>${t.name}</button>`).join('')}</div>`);
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-th]');
      if (!b) return;
      closeMenus();
      this.change(() => { this.map.theme = b.dataset.th; });
    });
    popover(anchor, box);
  }
  colors(anchor) {
    const id = this.sel, n = this.get(id);
    const cols = [...new Set([...THEMES[this.map.theme].pal, ...THEMES.bunt.pal])];
    const box = h(`<div class="mm-cols">${cols.map(c => `<button class="swatch" data-c="${c}" style="--c:${c}" aria-pressed="${n.c === c}" aria-label="Farbe ${c}"></button>`).join('')}<button class="chip" data-c="">Wie der Ast</button></div>`);
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-c]');
      if (!b) return;
      closeMenus();
      this.change(() => { const q = this.get(id); if (!q) return; if (b.dataset.c) q.c = b.dataset.c; else delete q.c; });
    });
    popover(anchor, box);
  }
  async addList() {
    const at = this.sel || rootOf(this.map).id;
    const nodes = await this.askList(`Liste unter „${this.get(at).t.slice(0, 40)}“ einfügen`);
    if (nodes && !this.closed && this.get(at)) this.addNodes(nodes, at);
  }

  async cancel() {
    this.finish();
    if (this.changed() && !await confirmDialog('Änderungen verwerfen?', 'Die Mindmap bleibt dann so, wie sie vorher war.', 'Verwerfen')) return;
    this.close();
  }
  async done() {
    this.finish();
    if (this.saving) return;
    this.saving = true;
    $('[data-m=done]', this.el).disabled = true;
    try { await this.onSave(cleanMap(this.map)); this.close(); }
    catch (e) {
      console.error(e);
      toast('Die Mindmap ließ sich nicht ablegen. Sie ist noch offen, versuch es gleich noch mal.', 4500);
    } finally { this.saving = false; $('[data-m=done]', this.el).disabled = false; }
  }
  // keepDraft: Heft wird geschlossen, während die Mindmap offen ist
  close(keepDraft = false) {
    if (this.closed) return;
    if (keepDraft && this.map) { this.finish(); this.draft(true); }
    this.closed = true;
    clearTimeout(this.draftT);
    removeEventListener('keydown', this.key, true);
    document.removeEventListener('visibilitychange', this.vis);
    window.visualViewport?.removeEventListener('resize', this.vv);
    this.sizeO.disconnect();
    closeMenus();
    this.el.remove();
    this.onClose?.(keepDraft);
  }

  // ---------- Eingabe ----------
  bind() {
    const s = this.stage, ta = this.ta;
    s.addEventListener('pointerdown', e => this.down(e));
    s.addEventListener('pointermove', e => this.move(e));
    s.addEventListener('pointerup', e => this.up(e));
    s.addEventListener('pointercancel', e => this.up(e, true));
    s.addEventListener('contextmenu', e => { if (e.target !== ta) e.preventDefault(); });
    this.el.addEventListener('touchmove', e => { if (e.target !== ta && !e.target.closest('.mm-choose, .mm-mid, .mm-bar')) e.preventDefault(); }, { passive: false });
    for (const ev of ['gesturestart', 'gesturechange']) this.el.addEventListener(ev, e => {
      e.preventDefault();
      if (!this.map || this.pts.size) return; // Finger werden über die Zeiger behandelt, hier nur das Trackpad
      const r = s.getBoundingClientRect();
      if (ev === 'gesturechange') this.zoom(e.scale / this.gs, e.clientX - r.left, e.clientY - r.top);
      this.gs = e.scale;
    }, { passive: false });
    s.addEventListener('wheel', e => {
      if (!this.map || this.closed) return;
      e.preventDefault();
      const r = s.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) this.zoom(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
      else { this.view.x -= e.deltaX; this.view.y -= e.deltaY; this.place(); }
    }, { passive: false });
    ta.addEventListener('input', () => this.typed());
    ta.addEventListener('blur', () => { if (!this.closed) { this.finish(); scrollTo(0, 0); } });
    ta.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter' && !e.shiftKey) {
        // Bei neuen Themen geht es mit Enter gleich weiter; ein leeres beendet die Reihe.
        e.preventDefault();
        const go = this.ed?.fresh;
        if (this.finish() && go) this.sibling(); else this.leave();
      } else if (e.key === 'Tab') { e.preventDefault(); if (this.finish()) this.child(); else this.leave(); }
      else if (e.key === 'Escape') { e.preventDefault(); this.finish(false); this.leave(); }
    });
    ta.addEventListener('paste', e => {
      // Mehrzeiliges in ein leeres neues Thema: gleich als Liste einfügen
      const t = e.clipboardData?.getData('text/plain') || '';
      if (!this.ed?.fresh || ta.value.trim() || !/\n\s*\S/.test(t.trim())) return;
      e.preventDefault();
      const pid = this.get(this.ed.id).p;
      this.finish(false);
      this.leave();
      this.paste(t, pid);
    });
    this.key = e => this.onKey(e);
    addEventListener('keydown', this.key, true);
    this.vis = () => { if (document.visibilityState === 'hidden' && this.map) { this.finish(); this.pts.clear(); this.drag = this.pinch = null; this.render(); this.draft(true); } };
    document.addEventListener('visibilitychange', this.vis);
    this.vv = () => { if (this.ed) this.reveal(this.ed.id); };
    window.visualViewport?.addEventListener('resize', this.vv);
    // Drehen des iPads oder Fenstergröße: Mitte behalten
    let last = null;
    this.sizeO = new ResizeObserver(() => {
      const w = s.clientWidth, hh = s.clientHeight;
      if (last && this.map && (last[0] !== w || last[1] !== hh)) { this.view.x += (w - last[0]) / 2; this.view.y += (hh - last[1]) / 2; this.place(); }
      last = [w, hh];
    });
    this.sizeO.observe(s);
  }

  // Mehrere oberste Zeilen werden einzeln angehängt, eine einzelne mit ihren Unterzeilen.
  paste(text, pid) {
    const mark = '\u2060', nodes = parseOutline(text, mark);
    if (!nodes) return;
    if (nodes[0].t !== mark) { this.addNodes(nodes, pid); return; }
    if (this.map.nodes.length + nodes.length > MAX_NODES) { toast(`Das sind zu viele Themen. Mehr als ${MAX_NODES} gehen nicht.`); return; }
    this.change(() => {
      delete this.get(pid).f;
      const top = nodes.shift();
      for (const n of nodes) if (n.p === top.id) n.p = pid;
      this.map.nodes.push(...nodes);
      this.sel = pid;
    });
    this.fit();
  }

  onKey(e) {
    if (e.target === this.ta || $('.modal')) return;
    const mod = e.metaKey || e.ctrlKey, k = e.key;
    e.stopPropagation();
    if (this.el.classList.contains('choosing')) { if (k === 'Escape') this.close(); return; }
    if (k === 'Escape') { e.preventDefault(); if ($('.popmenu')) closeMenus(); else { this.sel = null; this.render(); } return; }
    if ((k === 'Enter' || k === ' ' || k === 'Tab') && e.target.closest?.('button')) return;
    if (mod) {
      const c = k.toLowerCase();
      if (c === 'z') { e.preventDefault(); e.shiftKey ? this.jump(this.R, this.U) : this.jump(this.U, this.R); }
      else if (c === 'y') { e.preventDefault(); this.jump(this.R, this.U); }
      else if (k === '0') { e.preventDefault(); this.fit(); }
      else if (c === 'v' && this.sel) navigator.clipboard?.readText?.().then(t => { if (t.trim() && this.sel && !this.closed) this.paste(t, this.sel); }, () => {});
      return;
    }
    if (e.altKey && k.length !== 1) return;
    if (!this.sel) { if (k.startsWith('Arrow')) { e.preventDefault(); this.select(rootOf(this.map).id); } return; }
    if (k === 'Tab') { e.preventDefault(); this.child(); }
    else if (k === 'Enter') { e.preventDefault(); this.sibling(); }
    else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); this.remove(); }
    else if (k === 'F2' || k === ' ') { e.preventDefault(); this.edit(this.sel); }
    else if (k.startsWith('Arrow')) { e.preventDefault(); this.step(k); }
    else if ([...k].length === 1) { e.preventDefault(); this.edit(this.sel, { initial: k }); }
  }
  select(id) { this.sel = id; this.render(); this.reveal(id); }
  step(key) {
    const c = this.L.box.get(this.sel), d = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[key];
    let best = null, bs = Infinity;
    for (const q of this.L.box.values()) {
      const dx = q.x - c.x, dy = q.y - c.y, along = dx * d[0] + dy * d[1];
      if (along <= 4) continue;
      const s = along + Math.abs(dx * d[1] + dy * d[0]) * 2.5;
      if (s < bs) { bs = s; best = q; }
    }
    if (best) this.select(best.n.id);
  }

  // ---------- Finger, Pencil, Maus ----------
  at(e) { const r = this.stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  toWorld(p) { return [(p[0] - this.view.x) / this.view.k, (p[1] - this.view.y) / this.view.k]; }
  // Thema unter einem Punkt, mit etwas Rand für Fingerspitzen
  hit(p, pad = 6, skip = null) {
    const [x, y] = this.toWorld(p), m = pad / this.view.k;
    let best = null, bd = Infinity;
    for (const q of this.L.box.values()) {
      if (skip?.has(q.n.id)) continue;
      const dx = Math.max(0, Math.abs(x - q.x) - q.w / 2), dy = Math.max(0, Math.abs(y - q.y) - q.h / 2), d = Math.max(dx, dy);
      if (d <= m && d < bd) { bd = d; best = q; }
    }
    return best;
  }

  down(e) {
    if (!this.map || e.target === this.ta || e.target.closest('button') || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const pen = e.pointerType === 'pen';
    if (pen) this.penT = Date.now();
    // Der Pencil hat Vorrang: aufliegende Handballen werden nicht beachtet.
    if (!pen && e.pointerType === 'touch' && ([...this.pts.values()].some(q => q.pen) || Date.now() - (this.penT || 0) < 400)) return;
    if (pen) { for (const [i, q] of this.pts) if (!q.pen) this.pts.delete(i); this.dropDrag(); this.pinch = null; }
    e.preventDefault();
    const was = this.ed?.id;
    this.finish(); this.leave();
    try { this.stage.setPointerCapture(e.pointerId); } catch { /* egal */ }
    const p = this.at(e);
    this.pts.set(e.pointerId, { p, pen });
    if (this.pts.size === 2) {
      this.dropDrag();
      const [a, b] = [...this.pts.values()].map(q => q.p);
      this.pinch = { d: Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
      return;
    }
    if (this.pts.size > 2) return;
    const f = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.mm-fold');
    const q = f ? null : this.hit(p);
    this.drag = { id: e.pointerId, p0: p, last: p, q, was, fold: f?.closest('.mm-n').dataset.id, slop: e.pointerType === 'touch' ? 9 : 5 };
  }

  move(e) {
    const c = this.pts.get(e.pointerId);
    if (!c) return;
    c.p = this.at(e);
    if (this.pinch && this.pts.size >= 2) {
      const [a, b] = [...this.pts.values()].map(q => q.p), d = Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      this.view.x += m[0] - this.pinch.m[0]; this.view.y += m[1] - this.pinch.m[1];
      this.zoom(d / this.pinch.d, m[0], m[1]);
      this.pinch = { d, m };
      return;
    }
    const g = this.drag;
    if (!g || g.id !== e.pointerId) return;
    if (!g.moved) {
      if (Math.hypot(c.p[0] - g.p0[0], c.p[1] - g.p0[1]) < g.slop) return;
      g.moved = true;
      if (g.q?.n.p) {
        g.set = new Set([g.q.n.id, ...under(this.map, g.q.n.id).map(n => n.id)]);
        this.sel = g.q.n.id;
        this.render();
        g.q = this.L.box.get(g.q.n.id);
        this.el.classList.add('dragging');
        for (const el of $$('.mm-n', this.world)) if (g.set.has(el.dataset.id)) { el.classList.add('mv'); el.parentNode.append(el); }
      }
    }
    if (g.set) {
      const dx = (c.p[0] - g.p0[0]) / this.view.k, dy = (c.p[1] - g.p0[1]) / this.view.k;
      g.dx = dx; g.dy = dy;
      const off = new Map([...g.set].map(id => [id, [dx, dy]]));
      for (const el of $$('.mm-n.mv', this.world)) { const q = this.L.box.get(el.dataset.id); el.setAttribute('transform', `translate(${q.x + dx} ${q.y + dy})`); }
      $('.mm-edges', this.world).innerHTML = edgesSVG(this.L, off);
      const t = this.hit(c.p, 4, g.set)?.n.id || null;
      if (t !== g.t) {
        g.t = t;
        for (const el of $$('.mm-n', this.world)) el.classList.toggle('drop', el.dataset.id === t);
      }
    } else { this.view.x += c.p[0] - g.last[0]; this.view.y += c.p[1] - g.last[1]; this.place(); }
    g.last = c.p;
  }

  dropDrag() {
    const g = this.drag;
    this.drag = null;
    this.el.classList.remove('dragging');
    if (g?.set) this.render();
  }

  up(e, cancelled = false) {
    if (!this.pts.delete(e.pointerId)) return;
    if (e.pointerType === 'pen') this.penT = Date.now();
    if (this.pinch) { if (this.pts.size < 2) this.pinch = null; return; }
    const g = this.drag;
    if (!g || g.id !== e.pointerId) return;
    if (cancelled) { this.dropDrag(); return; }
    if (g.set) { this.drag = null; this.el.classList.remove('dragging'); this.moveTo(g); return; }
    this.drag = null;
    if (g.moved) return;
    if (g.fold) { this.fold(g.fold); return; }
    const id = g.q?.n.id || null;
    // Antippen wählt aus, noch einmal antippen ändert den Text.
    if (id && id === this.sel && g.was !== id) this.edit(id);
    else { this.sel = id; this.render(); }
  }

  // Thema losgelassen: auf einem anderen = umhängen, sonst zwischen den Geschwistern einsortieren.
  moveTo(g) {
    const n = this.get(g.q.n.id), root = rootOf(this.map), R = this.L.box.get(root.id), org = this.map.layout === 'org';
    const x = g.q.x + g.dx, y = g.q.y + g.dy, side = x < R.x ? -1 : 1;
    const target = g.t && this.get(g.t);
    this.change(() => {
      const a = this.map.nodes;
      a.splice(a.indexOf(n), 1);
      if (target && target.id !== n.p) {
        n.p = target.id;
        delete target.f; delete n.s; delete n.k;
        if (target === root && this.map.layout === 'mind') n.s = side;
        a.push(n);
        return;
      }
      if (n.p === root.id && this.map.layout === 'mind') n.s = side;
      const key = q => { const b = this.L.box.get(q.id); return org ? b.x : b.y; };
      const sibs = kidsOf(this.map, n.p).filter(q => n.p !== root.id || this.map.layout !== 'mind' || q.s === n.s);
      const next = sibs.find(q => key(q) > (org ? x : y));
      if (next) a.splice(a.indexOf(next), 0, n);
      else if (sibs.length) a.splice(a.indexOf(sibs[sibs.length - 1]) + 1, 0, n);
      else a.push(n);
    });
    if (target && target.id === n.p) toast(`Hängt jetzt an „${target.t.replace(/\n/g, ' ').slice(0, 30)}“.`, 1600);
    this.reveal(n.id);
  }
}
