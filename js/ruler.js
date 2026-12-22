// Lineal auf dem Bildschirm: mit dem Finger verschieben, mit zwei Fingern oder am Griff drehen.
// Striche, die nah an einer Kante beginnen, werden gerade und liegen genau an der Kante.
import { h } from './ui.js';

const L = 620, B = 76, NEAR = 30;

export class Ruler {
  constructor(host, onDraw) {
    this.host = host;
    const w = host.clientWidth, ht = host.clientHeight;
    this.x = w / 2; this.y = ht * 0.45; this.a = 0;
    let ticks = '';
    for (let i = 0; i <= 58; i++) ticks += `<path d="M${20 + i * 10} 0v${i % 10 ? i % 5 ? 7 : 11 : 16}"/>`;
    this.el = h(`<div class="ruler" style="width:${L}px;height:${B}px"><svg viewBox="0 0 ${L} ${B}" fill="none" stroke="currentColor" stroke-width="1">${ticks}</svg>
      <span class="deg">0°</span><i class="turn a" title="Drehen"></i><i class="turn b" title="Drehen"></i></div>`);
    host.append(this.el);
    this.pts = new Map();
    this.el.addEventListener('pointerdown', e => {
      const turn = e.target.closest('.turn');
      // Stift (oder Maus) nah an der Kante zeichnet, statt das Lineal zu bewegen.
      if (!turn && (e.pointerType === 'pen' || (e.pointerType === 'mouse' && this.snap(e, 0, 12))) && onDraw(e)) return;
      e.preventDefault(); e.stopPropagation();
      try { this.el.setPointerCapture(e.pointerId); } catch { /* egal */ }
      this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY, turn: !!turn });
    });
    this.el.addEventListener('pointermove', e => {
      const p = this.pts.get(e.pointerId);
      if (!p) return;
      e.preventDefault();
      const old = { ...p };
      p.x = e.clientX; p.y = e.clientY;
      const c = this.center();
      if (this.pts.size >= 2) {
        const o = [...this.pts.entries()].find(([id]) => id !== e.pointerId)[1];
        this.turnBy(Math.atan2(p.y - o.y, p.x - o.x) - Math.atan2(old.y - o.y, old.x - o.x));
        this.x += (p.x - old.x) / 2; this.y += (p.y - old.y) / 2;
      } else if (p.turn) this.turnBy(Math.atan2(p.y - c.y, p.x - c.x) - Math.atan2(old.y - c.y, old.x - c.x));
      else { this.x += p.x - old.x; this.y += p.y - old.y; }
      this.x = Math.max(20, Math.min(host.clientWidth - 20, this.x));
      this.y = Math.max(20, Math.min(host.clientHeight - 20, this.y));
      this.draw();
    });
    const end = e => { this.pts.delete(e.pointerId); if (!this.pts.size) this.a = this.shown(); this.draw(); };
    this.el.addEventListener('pointerup', end);
    this.el.addEventListener('pointercancel', end);
    this.draw();
  }
  center() { const r = this.host.getBoundingClientRect(); return { x: r.left + this.x, y: r.top + this.y }; }
  turnBy(d) { while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; this.a += d; }
  // Rastet bei 0°, 15°, 30° … leicht ein.
  shown() { const s = Math.PI / 12, n = Math.round(this.a / s) * s; return Math.abs(this.a - n) < 0.035 ? n : this.a; }
  draw() {
    this.el.style.transform = `translate(${this.x - L / 2}px, ${this.y - B / 2}px) rotate(${this.shown()}rad)`;
    let d = Math.round(-this.shown() * 180 / Math.PI) % 180;
    if (d < 0) d += 180;
    this.el.querySelector('.deg').textContent = d + '°';
  }
  // Kante in der Nähe? Liefert eine Funktion, die Bildschirmpunkte auf diese Kante legt.
  snap(e, half = 0, inside = B / 2) {
    const c = this.center(), a = this.shown(), ux = Math.cos(a), uy = Math.sin(a);
    const dx = e.clientX - c.x, dy = e.clientY - c.y;
    const along = dx * ux + dy * uy, across = -dx * uy + dy * ux;
    if (Math.abs(along) > L / 2 + 10 || Math.abs(across) > B / 2 + NEAR || Math.abs(across) < B / 2 - inside) return null;
    const off = (across < 0 ? -1 : 1) * (B / 2 + half);
    return q => {
      const t = (q.clientX - c.x) * ux + (q.clientY - c.y) * uy;
      return { clientX: c.x + t * ux - off * uy, clientY: c.y + t * uy + off * ux };
    };
  }
  remove() { this.el.remove(); }
}
