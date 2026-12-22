// Präsentieren im Vollbild: weiterblättern mit Tippen, Wischen, Tasten oder Klicker. Der Pencil ist der Laserpointer.
import { lib } from './store.js';
import { renderPDFPage } from './pdfdocs.js';
import { renderPage } from './render.js';
import { css } from './model.js';
import { icon, h, $, $$, toast } from './ui.js';

export class Present {
  constructor(nb, page, onClose) {
    this.nb = nb;
    this.i = page;
    this.onClose = onClose;
    this.laser = false;
    this.open = new Set(); // aufgedeckte Abdeckbänder
    this.trail = [];
    this.t0 = Date.now();
    const el = h(`<div class="present" tabindex="-1" role="dialog" aria-modal="true" aria-label="Präsentation">
      <div class="pr-stage"><canvas></canvas><div class="pr-tapes"></div></div>
      <canvas class="pr-laser"></canvas>
      <div class="pr-notes" hidden></div>
      <div class="pr-bar">
        <button data-p="prev" aria-label="Zurück">${icon('back')}</button>
        <span class="pr-no"></span>
        <button data-p="next" aria-label="Weiter" class="flip">${icon('back')}</button>
        <i></i>
        <button data-p="laser" aria-pressed="false" title="Laserpointer (L)">${icon('laser')}<span>Laser</span></button>
        <button data-p="notes" aria-pressed="false" title="Notizen (N)">${icon('chat')}<span>Notizen</span></button>
        <button data-p="black" aria-pressed="false" title="Bildschirm schwarz (B)">${icon('moon')}<span>Schwarz</span></button>
        <span class="pr-time" aria-label="Zeit seit Beginn">0:00</span>
        <i></i>
        <button data-p="close">${icon('close')}<span>Beenden</span></button>
      </div>
    </div>`);
    document.body.append(el);
    this.el = el;
    this.stage = $('.pr-stage', el);
    this.cv = $('canvas', this.stage);
    this.lc = $('.pr-laser', el);
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-p]');
      if (b) { e.stopPropagation(); this.act(b.dataset.p); }
    });
    // „Zurück“-Wischgesten und Scrollen der Seite verhindern
    el.addEventListener('touchmove', e => { if (!e.target.closest('.pr-notes')) e.preventDefault(); }, { passive: false });
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', e => this.down(e));
    el.addEventListener('pointermove', e => this.move(e));
    el.addEventListener('pointerup', e => this.up(e));
    el.addEventListener('pointercancel', () => { this.g = null; });
    this.key = e => this.onKey(e);
    addEventListener('keydown', this.key, true);
    this.size = () => { clearTimeout(this.sizeT); this.sizeT = setTimeout(() => this.show(this.i), 120); };
    addEventListener('resize', this.size);
    // Am Computer beendet Esc das Vollbild; dann auch die Präsentation. Auf dem iPad bleibt sie offen (Wischen beendet dort nur das Vollbild).
    this.fs = () => { if (!document.fullscreenElement && this.wasFull && !matchMedia('(pointer: coarse)').matches) this.close(); };
    document.addEventListener('fullscreenchange', this.fs);
    this.enterFull();
    this.keepAwake();
    this.vis = () => { if (document.visibilityState === 'visible') this.keepAwake(); };
    document.addEventListener('visibilitychange', this.vis);
    this.clock = setInterval(() => {
      const s = Math.floor((Date.now() - this.t0) / 1000);
      $('.pr-time', el).textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    }, 1000);
    el.focus({ preventScroll: true });
    this.show(page);
    this.wake();
  }

  async enterFull() {
    try {
      const f = this.el.requestFullscreen || this.el.webkitRequestFullscreen;
      if (!f) return;
      await f.call(this.el);
      this.wasFull = true;
      if (this.closed) this.leaveFull();
    } catch { /* ohne Vollbild geht es auch */ }
  }
  leaveFull() { try { if (document.fullscreenElement) document.exitFullscreen()?.catch?.(() => {}); } catch { /* egal */ } }
  async keepAwake() {
    try {
      const w = await navigator.wakeLock?.request('screen');
      if (this.closed) w?.release(); else this.lock = w;
    } catch { /* nicht erlaubt, egal */ }
  }

  act(a) {
    if (a === 'prev') this.go(-1);
    else if (a === 'next') this.go(1);
    else if (a === 'close') { this.close(); return; }
    else if (a === 'laser') { this.laser = !this.laser; this.press('laser', this.laser); if (this.laser) toast('Laserpointer an. Der Pencil ist immer der Laserpointer.', 2200); }
    else if (a === 'notes') {
      const n = $('.pr-notes', this.el);
      n.hidden = !n.hidden;
      this.press('notes', !n.hidden);
      if (!n.hidden && !this.warned) { this.warned = true; toast('Achtung: Spiegelst du den Bildschirm, sehen alle die Notizen.', 3500); }
      this.show(this.i);
    } else if (a === 'black') { const on = this.el.classList.toggle('black'); this.press('black', on); }
    this.wake();
  }
  press(p, on) { $(`[data-p=${p}]`, this.el).setAttribute('aria-pressed', String(on)); }

  go(d) {
    if (this.el.classList.contains('black')) { this.act('black'); return; }
    const j = this.i + d;
    if (j < 0) return;
    if (j >= this.nb.pages.length) { toast('Das war die letzte Folie.', 1600); return; }
    this.show(j);
  }

  onKey(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    const map = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, ' ': 1, Enter: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1, Backspace: -1 };
    if ((k === ' ' || k === 'Enter') && e.target.closest?.('[data-p]')) return;
    e.stopPropagation();
    if (map[k]) { e.preventDefault(); this.go(map[k]); }
    else if (k === 'Home') this.show(0);
    else if (k === 'End') this.show(this.nb.pages.length - 1);
    else if (k === 'Escape') this.close();
    else if (/^[lnb.]$/i.test(k)) this.act({ l: 'laser', n: 'notes', b: 'black', '.': 'black' }[k.toLowerCase()]);
  }

  // Zeigt eine Seite. Erst fertig zeichnen, dann austauschen, damit nichts flackert.
  async show(i) {
    this.i = i;
    const token = this.token = (this.token || 0) + 1;
    const page = this.nb.pages[i];
    $('.pr-no', this.el).textContent = `${i + 1} / ${this.nb.pages.length}`;
    const notes = $('.pr-notes', this.el);
    notes.textContent = page.notes || 'Zu dieser Seite gibt es keine Notizen.';
    const W = this.el.clientWidth, H = this.el.clientHeight - (notes.hidden ? 0 : notes.offsetHeight);
    const z = Math.min(W / page.size.w, H / page.size.h);
    const w = page.size.w * z, ht = page.size.h * z;
    const r = Math.min(z * Math.min(devicePixelRatio || 1, 3), Math.sqrt(7e6 / (page.size.w * page.size.h)));
    let bg = null, images = {};
    const cv = document.createElement('canvas');
    try {
      if (page.pdf) { bg = document.createElement('canvas'); await renderPDFPage(this.nb.id, page.pdf, bg, r); }
      images = await lib.imagesOf(this.nb, [page]);
      if (token !== this.token || this.closed) return;
      cv.width = Math.round(page.size.w * r); cv.height = Math.round(page.size.h * r);
      renderPage(cv.getContext('2d'), page, r, { bg, images, tapes: false });
      this.cv.width = cv.width; this.cv.height = cv.height;
      this.cv.getContext('2d').drawImage(cv, 0, 0);
    } catch (e) { console.error(e); toast('Diese Seite ließ sich nicht anzeigen.'); }
    finally {
      cv.width = cv.height = 0;
      if (bg) bg.width = bg.height = 0;
      for (const b of Object.values(images)) b.close?.();
    }
    if (token !== this.token || this.closed) return;
    Object.assign(this.stage.style, { width: w + 'px', height: ht + 'px', left: (W - w) / 2 + 'px', top: (H - ht) / 2 + 'px' });
    const box = $('.pr-tapes', this.stage);
    box.innerHTML = '';
    for (const t of page.items) {
      if (t.type !== 'tape') continue;
      const d = document.createElement('div');
      d.dataset.id = t.id;
      d.classList.toggle('open', this.open.has(t.id));
      Object.assign(d.style, { left: t.frame.x * z + 'px', top: t.frame.y * z + 'px', width: t.frame.w * z + 'px', height: t.frame.h * z + 'px' });
      d.style.setProperty('--c', css(t.color));
      box.append(d);
    }
    this.shown = i;
  }

  // ---------- Finger, Stift, Maus ----------
  isLaser(e) { return e.pointerType === 'pen' || (this.laser && (e.pointerType === 'mouse' || e.pointerType === 'touch')); }
  down(e) {
    if (e.target.closest('.pr-bar, .pr-notes')) return;
    this.wake();
    if (e.pointerType === 'mouse' && e.button) return;
    const tape = e.target.closest('.pr-tapes div');
    this.g = { x: e.clientX, y: e.clientY, t: Date.now(), tape, laser: this.isLaser(e), multi: !!this.g && !e.isPrimary };
    if (this.g.laser) this.point(e);
  }
  move(e) {
    if (e.pointerType === 'mouse') this.wake();
    // Maus und schwebender Pencil zeigen auch ohne Drücken
    if (this.isLaser(e) && (e.pointerType !== 'touch' || this.g)) this.point(e);
  }
  up(e) {
    const g = this.g;
    this.g = null;
    if (!g || g.multi) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y, dist = Math.hypot(dx, dy);
    if (g.tape && dist < 10) {
      const id = g.tape.dataset.id;
      this.open.has(id) ? this.open.delete(id) : this.open.add(id);
      g.tape.classList.toggle('open', this.open.has(id));
      return;
    }
    if (g.laser) return;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) this.go(dx < 0 ? 1 : -1);
    else if (dist < 10 && Date.now() - g.t < 600) this.go(e.clientX < this.el.clientWidth * 0.3 ? -1 : 1);
  }

  // Roter Punkt mit kurzer Leuchtspur
  point(e) {
    const r = this.el.getBoundingClientRect();
    this.trail.push([e.clientX - r.left, e.clientY - r.top, performance.now()]);
    if (this.trail.length > 80) this.trail.shift();
    if (!this.raf) this.raf = requestAnimationFrame(() => this.glow());
  }
  glow() {
    this.raf = 0;
    if (this.closed) return;
    const W = this.el.clientWidth, H = this.el.clientHeight, c = this.lc.getContext('2d');
    if (this.lc.width !== W || this.lc.height !== H) { this.lc.width = W; this.lc.height = H; }
    c.clearRect(0, 0, W, H);
    const now = performance.now();
    this.trail = this.trail.filter((p, i, all) => now - p[2] < 450 || (i === all.length - 1 && now - p[2] < 900));
    const n = this.trail.length;
    if (!n) return;
    c.lineCap = 'round';
    for (let i = 1; i < n; i++) {
      const k = Math.min(1, Math.max(0, 1 - (now - this.trail[i][2]) / 450));
      c.strokeStyle = `rgba(255,40,40,${0.55 * k})`;
      c.lineWidth = 2 + 6 * k;
      c.beginPath(); c.moveTo(this.trail[i - 1][0], this.trail[i - 1][1]); c.lineTo(this.trail[i][0], this.trail[i][1]); c.stroke();
    }
    const [x, y, t] = this.trail[n - 1], a = Math.min(1, Math.max(0, (900 - (now - t)) / 300));
    const g = c.createRadialGradient(x, y, 0, x, y, 16);
    g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(0.25, `rgba(255,50,50,${a})`); g.addColorStop(1, 'rgba(255,30,30,0)');
    c.fillStyle = g;
    c.beginPath(); c.arc(x, y, 16, 0, 7); c.fill();
    this.raf = requestAnimationFrame(() => this.glow());
  }

  // Leiste kurz zeigen und dann ausblenden
  wake() {
    this.el.classList.remove('idle');
    clearTimeout(this.idleT);
    this.idleT = setTimeout(() => this.el.classList.add('idle'), 3200);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.clock); clearTimeout(this.idleT); clearTimeout(this.sizeT);
    cancelAnimationFrame(this.raf);
    removeEventListener('keydown', this.key, true);
    removeEventListener('resize', this.size);
    document.removeEventListener('fullscreenchange', this.fs);
    document.removeEventListener('visibilitychange', this.vis);
    this.lock?.release?.().catch?.(() => {});
    this.leaveFull();
    for (const c of $$('canvas', this.el)) c.width = c.height = 0;
    this.el.remove();
    this.onClose?.(this.i);
  }
}
