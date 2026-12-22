// Offline-Modus: alle Dateien der App liegen nach dem ersten Besuch auf dem Gerät.
// Nach jeder Änderung an der App ./neue-version.sh ausführen, damit Geräte die neue Fassung laden.
const VERSION = 'inkleaf-fe963520ba';
const CORE = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/main.js', 'js/db.js', 'js/model.js', 'js/render.js', 'js/pdfdocs.js', 'js/pdfexport.js',
  'js/store.js', 'js/ui.js', 'js/shapes.js', 'js/editor.js', 'js/library.js', 'js/cards.js', 'js/cardsview.js',
  'js/richtext.js', 'js/papers.js', 'js/outline.js', 'js/ruler.js', 'js/stickers.js', 'js/present.js', 'js/docx.js', 'js/mapcore.js', 'js/mindmap.js', 'js/mathcore.js', 'js/formula.js',
  'vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/maskable-512.png',
];

self.addEventListener('install', e => {
  // Bei wackeligem Netz nicht gleich aufgeben: erst alles auf einmal, sonst Datei für Datei mit zweitem Versuch.
  // „reload“ holt jede Datei frisch vom Server. Sonst könnten alte Dateien aus dem Browser-Zwischenspeicher in die neue Fassung geraten.
  const fresh = url => new Request(url, { cache: 'reload' });
  e.waitUntil(caches.open(VERSION).then(async c => {
    try { await c.addAll(CORE.map(fresh)); }
    catch {
      for (const url of CORE) {
        if (await c.match(url)) continue;
        try { await c.add(fresh(url)); } catch { await new Promise(r => setTimeout(r, 1500)); await c.add(fresh(url)); }
      }
    }
  }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' && await cache.match('index.html'));
    if (hit) return hit;
    try {
      const res = await fetch(req);
      // Schriften und Zeichentabellen für PDFs erst bei Bedarf laden und dann behalten
      if (res.ok) cache.put(req, res.clone());
      return res;
    } catch (err) {
      if (req.mode === 'navigate') return cache.match('index.html');
      throw err;
    }
  })());
});
