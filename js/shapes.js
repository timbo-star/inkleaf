// Formen: aus einem gehaltenen Strich eine saubere Linie, ein Dreieck, Rechteck oder eine Ellipse machen.

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function pathLength(p) { let L = 0; for (let i = 1; i < p.length; i++) L += dist(p[i - 1], p[i]); return L; }

function bbox(p) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of p) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = dx * dx + dy * dy;
  if (!len) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function rdp(p, eps) {
  if (p.length < 3) return p.slice();
  let idx = 0, max = 0;
  for (let i = 1; i < p.length - 1; i++) { const d = segDist(p[i], p[0], p[p.length - 1]); if (d > max) { max = d; idx = i; } }
  if (max <= eps) return [p[0], p[p.length - 1]];
  const a = rdp(p.slice(0, idx + 1), eps), b = rdp(p.slice(idx), eps);
  return a.slice(0, -1).concat(b);
}

// Waagerecht/senkrecht/45° einrasten, wenn es fast so gemeint war.
export function snapLine(a, b) {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const step = Math.PI / 4;
  const near = Math.round(ang / step) * step;
  if (Math.abs(ang - near) < 0.07) {
    const len = dist(a, b);
    return [a, [a[0] + Math.cos(near) * len, a[1] + Math.sin(near) * len]];
  }
  return [a, b];
}

export function ellipsePoints(cx, cy, rx, ry, rot = 0) {
  return Array.from({ length: 73 }, (_, i) => {
    const t = i / 72 * 2 * Math.PI, x = rx * Math.cos(t), y = ry * Math.sin(t);
    return [cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)];
  });
}

// Gibt {type, points} zurück oder null, wenn nichts Eindeutiges erkannt wurde.
export function recognize(p, { lineOnly = false } = {}) {
  if (p.length < 4) return null;
  const L = pathLength(p);
  if (L < 12) return null;
  const a = p[0], b = p[p.length - 1];
  // Linie: alle Punkte liegen nah an der Verbindung von Anfang und Ende.
  let maxOff = 0;
  for (const q of p) maxOff = Math.max(maxOff, segDist(q, a, b));
  if (maxOff < Math.max(3, 0.07 * L) && dist(a, b) > 0.8 * L) return { type: 'linie', points: snapLine(a, b) };
  if (lineOnly) return null;

  const bb = bbox(p), diag = Math.hypot(bb.w, bb.h);
  if (dist(a, b) > Math.max(18, 0.22 * diag)) return null; // offene Form: lieber nichts verändern
  if (Math.min(bb.w, bb.h) < 6) return null;

  const closed = p.concat([a]);
  const simp = rdp(closed, 0.075 * diag);
  let corners = simp.slice(0, -1);
  // nahe beieinanderliegende Ecken zusammenfassen
  corners = corners.filter((c, i) => i === 0 || dist(c, corners[i - 1]) > 0.12 * diag);
  if (corners.length > 1 && dist(corners[0], corners[corners.length - 1]) < 0.12 * diag) corners.pop();

  // Ellipse prüfen: Abstand zum Mittelpunkt im Verhältnis zu den Halbachsen.
  const cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2, rx = bb.w / 2, ry = bb.h / 2;
  let err = 0;
  for (const q of p) err += Math.abs(Math.hypot((q[0] - cx) / rx, (q[1] - cy) / ry) - 1);
  err /= p.length;

  if (corners.length === 3 && err > 0.08) return { type: 'dreieck', points: [...corners, corners[0]] };
  if (corners.length === 4 && err > 0.07) {
    // fast achsenparallel → sauberes Rechteck, sonst das gezeichnete Viereck begradigen
    const e = Math.atan2(corners[1][1] - corners[0][1], corners[1][0] - corners[0][0]);
    const off = Math.abs(((e % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2));
    if (Math.min(off, Math.PI / 2 - off) < 0.2) {
      return { type: 'rechteck', points: [[bb.x0, bb.y0], [bb.x1, bb.y0], [bb.x1, bb.y1], [bb.x0, bb.y1], [bb.x0, bb.y0]] };
    }
    return { type: 'viereck', points: [...corners, corners[0]] };
  }
  if (err < 0.2) {
    if (Math.abs(rx - ry) / Math.max(rx, ry) < 0.12) { const r = (rx + ry) / 2; return { type: 'kreis', points: ellipsePoints(cx, cy, r, r) }; }
    return { type: 'ellipse', points: ellipsePoints(cx, cy, rx, ry) };
  }
  return null;
}

// Formen-Werkzeug (wie am Mac): von a nach b aufziehen.
export function shapePoints(form, a, b) {
  if (form === 'linie') return snapLine(a, b);
  if (form === 'pfeil') {
    [a, b] = snapLine(a, b);
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const len = Math.min(18, Math.max(8, dist(a, b) * 0.3));
    const h1 = [b[0] - len * Math.cos(ang - Math.PI / 7), b[1] - len * Math.sin(ang - Math.PI / 7)];
    const h2 = [b[0] - len * Math.cos(ang + Math.PI / 7), b[1] - len * Math.sin(ang + Math.PI / 7)];
    return [a, b, h1, b, h2];
  }
  if (form === 'rechteck') return [a, [b[0], a[1]], b, [a[0], b[1]], a];
  if (form === 'dreieck') return [[(a[0] + b[0]) / 2, a[1]], [b[0], b[1]], [a[0], b[1]], [(a[0] + b[0]) / 2, a[1]]];
  // ellipse
  return ellipsePoints((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2, Math.abs(b[1] - a[1]) / 2);
}
