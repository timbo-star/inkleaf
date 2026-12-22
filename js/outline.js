// Inhaltsverzeichnis: eigene Seitentitel und alle Titel/Überschriften aus Textfeldern.
import { parasOf, paraText } from './richtext.js';

export function outlineOf(nb) {
  const out = [];
  nb.pages.forEach((p, page) => {
    if (p.title) out.push({ page, title: p.title, level: 1 });
    const boxes = p.items.filter(i => i.type === 'text' && i.rich).sort((a, b) => a.frame.y - b.frame.y);
    for (const it of boxes) for (const q of parasOf(it)) {
      const t = q.h ? paraText(q).trim() : '';
      if (t && t !== p.title) out.push({ page, title: t.slice(0, 120), level: q.h });
    }
  });
  return out;
}
