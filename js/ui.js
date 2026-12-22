// Kleine Bausteine der Oberfläche: Symbole, Dialoge, Meldungen, Menüs, Teilen.

const P = {
  pen: '<path d="M4 20l1.2-4.6L15.6 5a2.1 2.1 0 013 3L8.2 18.4z"/><path d="M13.5 7l3.5 3.5"/>',
  marker: '<path d="M9 15l-3 3v2h5l2-2"/><path d="M9 15l8.5-8.5a2.1 2.1 0 013 3L12 18z"/><path d="M4 21h16" opacity=".5"/>',
  eraser: '<path d="M8.5 20H20"/><path d="M4.6 14.6l9-9a2 2 0 012.8 0l3 3a2 2 0 010 2.8L12 18.8a2 2 0 01-1.4.6H8.3a2 2 0 01-1.4-.6l-2.3-2.4a2 2 0 010-1.8z"/><path d="M9 10l5.5 5.5"/>',
  lasso: '<path d="M7 17.5C4.6 16.3 3 14.3 3 12c0-4 4-7 9-7s9 3 9 7-4 7-9 7c-1 0-2-.1-3-.4"/><path d="M7 17.5c0 1.5 1 3 3 3.5"/><circle cx="8" cy="17" r="1.6"/>',
  text: '<path d="M5 6V4.5h14V6"/><path d="M12 4.5V20"/><path d="M9 20h6"/>',
  shape: '<rect x="3.5" y="11" width="9" height="9" rx="1"/><circle cx="15.5" cy="8.5" r="5"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 010 11H11"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 000 11H13"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  pages: '<rect x="4" y="3.5" width="11" height="14" rx="1.5"/><path d="M9 20.5h9.5a1.5 1.5 0 001.5-1.5V8"/>',
  share: '<path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 00-1 1v8a1 1 0 001 1h14a1 1 0 001-1v-8a1 1 0 00-1-1h-1"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  folder: '<path d="M3.5 7.5A1.5 1.5 0 015 6h4l2 2h8a1.5 1.5 0 011.5 1.5v8A1.5 1.5 0 0119 19H5a1.5 1.5 0 01-1.5-1.5z"/>',
  star: '<path d="M12 3.8l2.5 5.2 5.6.7-4.1 3.9 1 5.6L12 16.5l-5 2.7 1-5.6-4.1-3.9 5.6-.7z"/>',
  trash: '<path d="M4.5 7h15"/><path d="M9.5 7V4.5h5V7"/><path d="M6.5 7l1 13h9l1-13"/>',
  more: '<circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/>',
  hand: '<path d="M8 13V5.5a1.5 1.5 0 013 0V12"/><path d="M11 11V4a1.5 1.5 0 013 0v7"/><path d="M14 11V5.5a1.5 1.5 0 013 0V14c0 4-2.5 7-6.5 7-2.5 0-4-1.2-5.5-3.5L3.3 14a1.5 1.5 0 012.5-1.6L8 15"/>',
  zoomIn: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5M8 11h6M11 8v6"/>',
  zoomOut: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5M8 11h6"/>',
  image: '<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 16l-5-5-8.5 8"/>',
  file: '<path d="M6 3.5h8l4.5 4.5v12.5H6z"/><path d="M14 3.5V8h4.5"/>',
  download: '<path d="M12 4v11"/><path d="M8 11l4 4 4-4"/><path d="M5 19.5h14"/>',
  bookmark: '<path d="M7 4h10v16.5l-5-3.5-5 3.5z"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  copy: '<rect x="8" y="8" width="11.5" height="12.5" rx="1.5"/><path d="M15.5 8V5a1.5 1.5 0 00-1.5-1.5H6A1.5 1.5 0 004.5 5v9.5A1.5 1.5 0 006 16h2"/>',
  palette: '<path d="M12 3.5a8.5 8.5 0 100 17c1.2 0 1.8-.8 1.8-1.7 0-1.2-1-1.5-1-2.6 0-1 .8-1.7 1.8-1.7h2.1a3.8 3.8 0 003.8-3.8C20.5 6.6 16.7 3.5 12 3.5z"/><circle cx="7.5" cy="11.5" r="1.2"/><circle cx="10" cy="7.5" r="1.2"/><circle cx="14.5" cy="7.5" r="1.2"/>',
  sun: '<circle cx="12" cy="12" r="4"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  chat: '<path d="M4 5h16v11.5h-8.5L7 20.5v-4H4z"/><path d="M8 9.2h8M8 12.4h5"/>',
  insert: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/>',
  slides: '<rect x="3" y="5" width="18" height="12" rx="1.5"/><path d="M12 17v3M8.5 20.5h7"/>',
  play: '<rect x="3" y="4.5" width="18" height="12.5" rx="1.5"/><path d="M10.5 8.3l4 2.5-4 2.5z" fill="currentColor"/><path d="M8.5 20.5h7"/>',
  ruler: '<path d="M3.5 15.5l12-12 5 5-12 12z"/><path d="M7 12l2 2M10 9l2.5 2.5M13 6l2 2"/>',
  ul: '<path d="M9.5 6.5h10M9.5 12h10M9.5 17.5h10"/><path d="M5 6.5h.1M5 12h.1M5 17.5h.1" stroke-width="3"/>',
  ol: '<path d="M10.5 6.5h9M10.5 12h9M10.5 17.5h9"/><path d="M4 5.5l1.5-1V9M4 14.8c.3-1.4 2.7-1.2 2.3.2-.2.8-1.6 1.8-2.3 2.7h2.5" stroke-width="1.4"/>',
  alignL: '<path d="M4 6.5h16M4 12h10M4 17.5h13"/>',
  alignC: '<path d="M4 6.5h16M7 12h10M5.5 17.5h13"/>',
  alignR: '<path d="M4 6.5h16M10 12h10M7 17.5h13"/>',
  laser: '<path d="M4.5 19.5l8-8" stroke-width="3"/><circle cx="17" cy="7" r="1.5" fill="currentColor"/><path d="M17 2.5v1.5M21.5 7H20M20.2 3.8l-1 1M20.2 10.2l-1-1M13.8 3.8l1 1"/>',
  moon: '<path d="M19.5 14.5A8 8 0 019.5 4.5a8 8 0 1010 10z"/>',
  lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V8a4 4 0 018 0v2.5"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8v.4"/>',
  restore: '<path d="M4 12a8 8 0 102.3-5.6"/><path d="M4 4v4.5h4.5"/>',
  tape: '<path d="M3.5 9.5l15-5 2 6-15 5z"/><path d="M7 8.3l2 6M11 7l2 6M15 5.7l2 6" opacity=".55"/>',
  table: '<rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 4.5v15M15 4.5v15"/>',
  formula: '<path d="M17 6V4.5H6.5l6 7.5-6 7.5H17V18"/>',
  bksp: '<path d="M9 5.5h10a2 2 0 012 2v9a2 2 0 01-2 2H9L3 12z"/><path d="M11.5 9.5l5 5M16.5 9.5l-5 5"/>',
  left: '<path d="M14.5 6l-6 6 6 6"/>', right: '<path d="M9.5 6l6 6-6 6"/>',
  shift: '<path d="M12 4.5l7 8h-3.8v6.5H8.8v-6.5H5z"/>',
  newline: '<path d="M19 6v5a3 3 0 01-3 3H5.5M9.5 10l-4 4 4 4"/>',
  mindmap: '<rect x="8.5" y="9.5" width="7" height="5" rx="2"/><circle cx="4.5" cy="5.5" r="1.8"/><circle cx="4.5" cy="18.5" r="1.8"/><circle cx="19.5" cy="5.5" r="1.8"/><circle cx="19.5" cy="18.5" r="1.8"/><path d="M6 6.8l3 2.7M6 17.2l3-2.7M18 6.8l-3 2.7M18 17.2l-3-2.7"/>',
  child: '<rect x="3" y="4" width="8" height="5.5" rx="1.5"/><path d="M7 9.5v6a2 2 0 002 2h2.5"/><path d="M17 14v7M13.5 17.5h7"/>',
  sibling: '<rect x="4" y="4" width="16" height="5.5" rx="1.5"/><path d="M12 13v7M8.5 16.5h7"/>',
  fold: '<rect x="3" y="8.5" width="9" height="7" rx="2"/><path d="M12 12h2.5"/><circle cx="18" cy="12" r="3.5"/><path d="M16.5 12h3"/>',
  fit: '<path d="M4 9V4.5h4.5M20 9V4.5h-4.5M4 15v4.5h4.5M20 15v4.5h-4.5"/>',
  cards: '<rect x="3.5" y="6" width="13" height="13" rx="1.5"/><path d="M8 3.5h11a1.5 1.5 0 011.5 1.5v11"/>',
};

export const icon = (name, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${P[name] || ''}</svg>`;

export const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

// ---------- Meldungen ----------
let toastTimer;
export function toast(text, ms = 2600) {
  let el = $('#toast');
  if (!el) { el = h('<div id="toast" role="status" aria-live="polite"></div>'); document.body.append(el); }
  const host = document.fullscreenElement || document.body; // im Vollbild sieht man nur, was darin liegt
  if (el.parentNode !== host) host.append(el);
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

// ---------- Dialoge ----------
// fields: [{id, label, type:'text'|'select'|'colors'|'papers', value, options}]
export function dialog({ title, text = '', fields = [], ok = 'OK', cancel = 'Abbrechen', danger = false, extra = '', onOpen = null, validate = null }) {
  return new Promise(resolve => {
    const el = h(`<div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <form class="sheet">
        <h2>${esc(title)}</h2>
        ${text ? `<p class="muted">${esc(text)}</p>` : ''}
        ${fields.map(fieldHTML).join('')}
        ${extra}
        <p class="form-error" role="alert" hidden></p>
        <div class="row end">
          ${cancel ? `<button type="button" class="btn ghost" data-x>${esc(cancel)}</button>` : ''}
          <button type="submit" class="btn ${danger ? 'danger' : 'primary'}">${esc(ok)}</button>
        </div>
      </form></div>`);
    document.body.append(el);
    const form = $('form', el);
    for (const sw of $$('[data-pick]', el)) sw.addEventListener('click', () => {
      const group = sw.closest('[data-group]');
      $$('[data-pick]', group).forEach(b => b.setAttribute('aria-pressed', String(b === sw)));
      group.dataset.value = sw.dataset.pick;
    });
    const close = v => { el.remove(); resolve(v); };
    form.addEventListener('submit', e => {
      e.preventDefault();
      const out = {};
      for (const f of fields) {
        const g = $(`[data-field="${f.id}"]`, el);
        out[f.id] = g.dataset.group !== undefined ? g.dataset.value : g.value;
      }
      const err = validate?.(out);
      if (err) { const p = $('.form-error', el); p.textContent = err; p.hidden = false; return; }
      close(out);
    });
    $('[data-x]', el)?.addEventListener('click', () => close(null));
    el.addEventListener('pointerdown', e => { if (e.target === el) close(null); });
    el.addEventListener('keydown', e => { if (e.key === 'Escape') close(null); });
    const first = $('input, textarea', el);
    if (first) { first.focus(); first.select?.(); } else $('button[type=submit]', el).focus({ preventScroll: true });
    onOpen?.(el);
  });
}

function fieldHTML(f) {
  if (f.type === 'select') {
    return `<label class="field"><span>${esc(f.label)}</span><select data-field="${f.id}">${f.options.map(o => `<option value="${esc(o.value)}" ${o.value === f.value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select></label>`;
  }
  if (f.type === 'choice') {
    return `<div class="field"><span>${esc(f.label)}</span><div class="choices" data-group data-field="${f.id}" data-value="${esc(f.value)}">${f.options.map(o => `<button type="button" class="choice" data-pick="${esc(o.value)}" aria-pressed="${o.value === f.value}">${o.html ?? esc(o.label)}</button>`).join('')}</div></div>`;
  }
  if (f.type === 'textarea') {
    return `<label class="field"><span>${esc(f.label)}</span><textarea data-field="${f.id}" rows="${f.rows || 3}" ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''}>${esc(f.value ?? '')}</textarea></label>`;
  }
  return `<label class="field"><span>${esc(f.label)}</span><input data-field="${f.id}" type="text" value="${esc(f.value ?? '')}" autocomplete="off" ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''}></label>`;
}

export const confirmDialog = (title, text, ok = 'Löschen') => dialog({ title, text, ok, danger: true }).then(v => !!v);

// ---------- Aufklappmenü ----------
// items: [{label, icon, run, danger}] oder '-'
export function menu(anchor, items) {
  closeMenus();
  const el = h(`<div class="popmenu" role="menu">${items.map((it, i) => it === '-' ? '<hr>' :
    `<button role="menuitem" data-i="${i}" class="${it.danger ? 'danger' : ''}">${it.icon ? icon(it.icon) : ''}<span>${esc(it.label)}</span></button>`).join('')}</div>`);
  document.body.append(el);
  placeNear(el, anchor);
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-i]');
    if (!b) return;
    closeMenus();
    items[+b.dataset.i].run();
  });
  setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
  function outside(e) { if (!el.contains(e.target)) { closeMenus(); } }
  el._off = () => document.removeEventListener('pointerdown', outside, true);
  $('button', el)?.focus({ preventScroll: true });
  return el;
}

export function popover(anchor, content, cls = '') {
  closeMenus();
  const el = h(`<div class="popmenu pop ${cls}"></div>`);
  el.append(content);
  document.body.append(el);
  placeNear(el, anchor);
  setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
  function outside(e) { if (!el.contains(e.target) && !anchor.contains(e.target)) closeMenus(); }
  el._off = () => document.removeEventListener('pointerdown', outside, true);
  return el;
}

export function closeMenus() { for (const m of $$('.popmenu')) { m._off?.(); m.remove(); } }

function placeNear(el, anchor) {
  const r = anchor.getBoundingClientRect();
  const W = innerWidth, H = innerHeight;
  const m = el.getBoundingClientRect();
  let x = Math.min(Math.max(8, r.left + r.width / 2 - m.width / 2), W - m.width - 8);
  let y = r.bottom + 8;
  if (y + m.height > H - 8) y = Math.max(8, r.top - m.height - 8);
  el.style.left = x + 'px';
  el.style.top = y + 'px';
}

// ---------- Datei auswählen / teilen ----------
export function pickFiles(accept, multiple = false) {
  return new Promise(resolve => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = accept;
    inp.multiple = multiple;
    inp.style.display = 'none';
    document.body.append(inp);
    inp.addEventListener('change', () => { resolve([...inp.files]); inp.remove(); });
    inp.addEventListener('cancel', () => { resolve([]); inp.remove(); });
    inp.click();
  });
}

// Auf dem iPad öffnet das das Teilen-Menü (AirDrop, Dateien sichern, Nachrichten …), sonst Download.
export async function shareFile(file, retry = true) {
  try {
    if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ files: [file] });
      return;
    }
  } catch (e) {
    if (e.name === 'AbortError') return;
    // Safari erlaubt Teilen nur direkt nach einem Tippen. War das Erstellen zu lang, noch einmal fragen.
    if (e.name === 'NotAllowedError' && retry) {
      const ok = await dialog({ title: 'Datei ist fertig', text: file.name, ok: 'Teilen', cancel: 'Abbrechen' });
      if (ok) return shareFile(file, false);
      return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = file.name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  toast('„' + file.name + '“ wird gespeichert.');
}

export function busy(text) {
  const el = h(`<div class="modal busy"><div class="sheet small"><div class="spinner"></div><p>${esc(text)}</p></div></div>`);
  document.body.append(el);
  return { set: t => { $('p', el).textContent = t; }, done: () => el.remove() };
}
