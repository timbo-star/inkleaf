// Formatierter Text in Textfeldern. Ein Textfeld hat immer den reinen Text (item.text, für Suche und Mac-App).
// Nur wenn etwas formatiert ist, gibt es zusätzlich item.rich: eine Liste von Absätzen
//   { a: 'c'|'r' (Ausrichtung), l: 'ul'|'ol' (Liste), h: 1|2 (Titel/Überschrift), r: [{ t, b, i, u, s, c }] }
// b/i/u/s = fett/kursiv/unterstrichen/durchgestrichen, c = eigene Farbe als #rrggbb.

export const HSIZE = { 0: 1, 1: 1.6, 2: 1.3 };
export const LIST = { ul: { pad: 1.3, mark: 0.95 }, ol: { pad: 1.9, mark: 1.55 } }; // Einzug und rechte Kante der Zeichen, in em

const esc = s => s.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const KEYS = ['b', 'i', 'u', 's', 'c'];
const same = (x, y) => KEYS.every(k => (x[k] || null) === (y[k] || null));

export const parasOf = it => it.rich || String(it.text || '').split('\n').map(t => ({ r: t ? [{ t }] : [] }));
export const paraText = p => p.r.map(x => x.t).join('');
export const plainOf = paras => paras.map(paraText).join('\n');
const isPlain = paras => paras.every(p => !p.a && !p.l && !p.h && p.r.every(x => KEYS.every(k => !x[k])));

// Prüft und säubert Absätze (auch aus fremden Dateien): nur bekannte Angaben bleiben übrig.
export function cleanRich(paras) {
  if (!Array.isArray(paras)) return undefined;
  const out = [];
  for (const p of paras) {
    if (!p || !Array.isArray(p.r)) continue;
    const q = { r: [] };
    if (p.a === 'c' || p.a === 'r') q.a = p.a;
    if (p.l === 'ul' || p.l === 'ol') q.l = p.l;
    if (p.h === 1 || p.h === 2) q.h = p.h;
    for (const x of p.r) {
      if (typeof x?.t !== 'string' || !x.t) continue;
      const y = { t: x.t.replace(/\n/g, ' ') };
      for (const k of 'bius') if (x[k]) y[k] = true;
      if (/^#[0-9a-f]{6}$/i.test(x.c || '')) y.c = x.c.toLowerCase();
      const last = q.r[q.r.length - 1];
      if (last && same(last, y)) last.t += y.t; else q.r.push(y);
    }
    out.push(q);
  }
  return out.length && !isPlain(out) ? out : undefined;
}

// Übernimmt Absätze in ein Textfeld (rich entfällt, wenn nichts formatiert ist).
export function setParas(it, paras) {
  it.text = plainOf(paras);
  const r = cleanRich(paras);
  if (r) it.rich = r; else delete it.rich;
}

export function paraAttrs(p) {
  return `${p.l ? ` data-l="${p.l}"` : ''}${p.h ? ` data-h="${p.h}"` : ''}${p.a ? ` data-al="${p.a}"` : ''}`;
}
export function toHTML(it) {
  return parasOf(it).map(p => `<div${paraAttrs(p)}>${p.r.map(x => {
    let s = esc(x.t);
    if (x.c) s = `<font color="${x.c}">${s}</font>`;
    if (x.s) s = `<s>${s}</s>`;
    if (x.u) s = `<u>${s}</u>`;
    if (x.i) s = `<i>${s}</i>`;
    if (x.b) s = `<b>${s}</b>`;
    return s;
  }).join('') || '<br>'}</div>`).join('');
}

// ---------- Vom Bildschirm zurück lesen ----------
const BLOCK = /^(DIV|P|LI|UL|OL|H[1-6]|BLOCKQUOTE|PRE)$/;
const hexOf = v => {
  if (!v) return null;
  if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase();
  const m = /^rgba?\((\d+)[, ]+(\d+)[, ]+(\d+)/.exec(v);
  return m ? '#' + m.slice(1, 4).map(n => Math.min(255, +n).toString(16).padStart(2, '0')).join('') : null;
};

export function fromDOM(root) {
  const paras = [];
  let cur = null, soft = false; // soft: Absatz entstand nur durch ein Zeilenende im Text
  const open = at => { cur = { ...at, r: [] }; };
  const flush = () => { if (cur) paras.push(cur); cur = null; soft = false; };
  const walk = (node, st, at) => {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) {
        const parts = n.data.replace(/\u200b/g, '').replace(/\u00a0/g, ' ').replace(/\r/g, '').split('\n');
        parts.forEach((t, i) => {
          if (i) { if (!cur) open(at); flush(); open(at); soft = true; }
          if (t) { if (!cur) open(at); cur.r.push({ t, ...st }); soft = false; }
        });
        continue;
      }
      if (n.nodeType !== 1) continue;
      if (n.tagName === 'BR') { if (!cur) open(at); flush(); continue; }
      if (BLOCK.test(n.tagName)) {
        if (cur) flush();
        const d = n.dataset, q = { ...at };
        if (d.l) q.l = d.l; else if (n.parentNode === root) delete q.l;
        if (d.h) q.h = +d.h;
        if (d.al) q.a = d.al;
        walk(n, st, q);
        if (cur) { if (soft && !cur.r.length) { cur = null; soft = false; } else flush(); }
        continue;
      }
      const s = { ...st }, y = n.style, T = n.tagName;
      if (T === 'B' || T === 'STRONG') s.b = true;
      if (T === 'I' || T === 'EM') s.i = true;
      if (T === 'U') s.u = true;
      if (T === 'S' || T === 'STRIKE' || T === 'DEL') s.s = true;
      if (y.fontWeight) s.b = y.fontWeight === 'bold' || +y.fontWeight >= 600;
      if (y.fontStyle) s.i = y.fontStyle === 'italic';
      const deco = y.textDecorationLine || y.textDecoration || '';
      if (/underline/.test(deco)) s.u = true;
      if (/line-through/.test(deco)) s.s = true;
      const c = hexOf(T === 'FONT' ? n.getAttribute('color') : y.color);
      if (c) s.c = c;
      walk(n, s, at);
    }
  };
  walk(root, {}, {});
  if (cur && !(soft && !cur.r.length)) flush();
  if (!paras.length) paras.push({ r: [] });
  for (const p of paras) if (p.h) for (const x of p.r) delete x.b; // Titel sind immer fett
  return paras;
}

// Absätze (direkte Kinder), die in der Markierung liegen. Lose Texte werden vorher in Absätze gepackt.
export function selectedBlocks(root) {
  const sel = getSelection();
  if (!sel.rangeCount || !root.contains(sel.anchorNode)) return [];
  if ([...root.childNodes].some(n => n.nodeType !== 1 || !BLOCK.test(n.tagName)) || !root.firstChild) {
    const back = saveSel(root);
    const tmp = {};
    setParas(tmp, fromDOM(root));
    root.innerHTML = toHTML(tmp);
    restoreSel(root, back);
  }
  const r = getSelection().getRangeAt(0);
  const hit = [...root.children].filter(d => r.intersectsNode(d));
  // Endet die Markierung genau am Anfang des nächsten Absatzes, gehört er nicht dazu.
  if (hit.length > 1) {
    const last = hit[hit.length - 1], t = document.createRange();
    t.setStart(last, 0);
    if (r.compareBoundaryPoints(Range.END_TO_START, t) !== 0) { try { t.setEnd(r.endContainer, r.endOffset); if (!t.toString() && r.endContainer !== last.lastChild) hit.pop(); } catch { /* egal */ } }
  }
  return hit;
}

// Markierung als Textposition merken (Absätze zählen als ein Zeichen).
export function saveSel(root) {
  const s = getSelection();
  if (!s.rangeCount || !root.contains(s.anchorNode)) return null;
  const at = (node, off) => {
    const r = document.createRange();
    r.setStart(root, 0); r.setEnd(node, off);
    const d = document.createElement('div');
    d.append(r.cloneContents());
    const p = fromDOM(d);
    return { para: p.length - 1, off: paraText(p[p.length - 1]).length };
  };
  const r = s.getRangeAt(0);
  return [at(r.startContainer, r.startOffset), at(r.endContainer, r.endOffset)];
}
export function restoreSel(root, pos) {
  if (!pos) return;
  const find = ({ para, off }) => {
    const b = root.children[Math.min(para, root.children.length - 1)];
    const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) { if (off <= n.length) return [n, off]; off -= n.length; }
    return [b, 0];
  };
  const r = document.createRange();
  r.setStart(...find(pos[0])); r.setEnd(...find(pos[1]));
  const s = getSelection();
  s.removeAllRanges(); s.addRange(r);
}
