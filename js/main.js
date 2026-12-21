// Start: Bibliothek laden, Heft öffnen, Offline-Modus einschalten.
import { lib } from './store.js';
import { decks } from './cards.js';
import { persist } from './db.js';
import { Library, help } from './library.js';
import { Editor } from './editor.js';
import { INK, MARKER, COVERS, textItem, strokeItem } from './model.js';
import { toast } from './ui.js';

const app = document.getElementById('app');
let view = null;

async function start() {
  try {
    await lib.load();
    await decks.load();
  } catch (e) {
    console.error(e);
    app.innerHTML = '<div class="fatal"><h1>Inkleaf kann hier nichts speichern</h1><p>Dieser Browser erlaubt keinen Speicher (z. B. im privaten Modus). Öffne Inkleaf in einem normalen Safari-Fenster.</p></div>';
    return;
  }
  if (!lib.notebooks.length && !localStorage.getItem('inkleaf.begruesst')) {
    await welcome();
    localStorage.setItem('inkleaf.begruesst', '1');
  }
  persist();
  route();
  addEventListener('hashchange', route);
}

let routing = Promise.resolve();
function route() { routing = routing.then(doRoute, doRoute); }
async function doRoute() {
  const m = /^#heft-([0-9A-Fa-f-]+)(?:-s(\d+))?$/.exec(location.hash);
  const nb = m && lib.get(m[1].toUpperCase());
  if (view instanceof Editor) {
    if (view.nb === nb) return;
    const ed = view;
    view = null;
    ed.onClose = null;
    await ed.close();
  }
  if (nb) showEditor(nb, m[2] ? +m[2] - 1 : 0);
  else if (!(view instanceof Library)) showLibrary();
}

function showLibrary() {
  view?.destroy?.();
  view = new Library(app, {
    open: (nb, page) => { location.hash = `heft-${nb.id}${page ? '-s' + (page + 1) : ''}`; },
  });
  document.title = 'Inkleaf';
}

function showEditor(nb, page) {
  view?.destroy?.();
  const ed = new Editor(nb, app, {
    page,
    onClose: () => { view = null; if (location.hash) history.replaceState(null, '', location.pathname + location.search); showLibrary(); },
  });
  view = ed;
  document.title = nb.title + ' – Inkleaf';
}

async function welcome() {
  const nb = await lib.create({ title: 'Willkommen bei Inkleaf', paper: 'liniert', cover: COVERS[2] });
  const p = nb.pages[0];
  const wave = [];
  for (let x = 0; x <= 150; x += 3) wave.push([80 + x, 196 + Math.sin(x / 9) * 4]);
  p.items = [
    strokeItem({ points: [[78, 72], [330, 72]], color: MARKER[0], width: 16, kind: 'marker', straight: true }),
    textItem({ x: 80, y: 52, w: 440, h: 35 }, 'Willkommen bei Inkleaf', { size: 28, color: INK[0] }),
    textItem({ x: 80, y: 99, w: 450, h: 80 }, 'Schreib mit dem Apple Pencil einfach los. Mit dem Finger scrollst du, mit zwei Fingern zoomst du.\nOben findest du Stift, Textmarker, Radierer, Lasso, Formen und Text.', { size: 15, color: INK[0] }),
    strokeItem({ points: wave, color: INK[1], width: 2.2, kind: 'stift' }),
    textItem({ x: 80, y: 226, w: 450, h: 100 }, 'Tipp: Zeichne einen Kreis und halte den Stift am Ende kurz still, dann wird er rund.\nAlles wird automatisch auf diesem iPad gespeichert. Über „Alles sichern“ in der Bibliothek machst du eine Sicherungsdatei.', { size: 15, color: INK[3] }),
  ];
  await lib.update(nb, () => {});
  await lib.makeThumb(nb);
}

// Unerwartete Fehler: nichts verlieren, kurz Bescheid geben, weiterarbeiten.
let lastOops = 0;
function oops(err) {
  console.error(err);
  const name = err?.name || '', msg = String(err?.message || err || '');
  if (/AbortError|RenderingCancelled/.test(name) || /ResizeObserver|Rendering cancelled|aborted/i.test(msg)) return;
  lib.flush().catch(() => {});
  if (Date.now() - lastOops < 15000) return;
  lastOops = Date.now();
  toast('Da hat gerade etwas nicht geklappt. Deine Hefte sind gespeichert, du kannst einfach weitermachen.', 4500);
}
addEventListener('error', e => oops(e.error || e.message));
addEventListener('unhandledrejection', e => oops(e.reason));
window.inkleafHelp = help;

start();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').then(reg => {
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) toast('Neue Version von Inkleaf geladen. Beim nächsten Öffnen ist sie aktiv.', 4000);
      });
    });
  }).catch(e => console.warn('Offline-Modus nicht verfügbar', e));
}
