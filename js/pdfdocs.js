// PDFs lesen und darstellen mit pdf.js (liegt in vendor/pdfjs, läuft offline).
import { db } from './db.js';

let lib = null;
async function pdfjs() {
  if (!lib) {
    lib = await import('../vendor/pdfjs/pdf.min.mjs');
    lib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  }
  return lib;
}

const base = new URL('../vendor/pdfjs/', import.meta.url).href;
const docs = new Map(); // "<heft>/<datei>" → Promise<PDFDocumentProxy>

async function openData(data) {
  const p = await pdfjs();
  return p.getDocument({
    data, cMapUrl: base + 'cmaps/', cMapPacked: true, standardFontDataUrl: base + 'standard_fonts/',
    isEvalSupported: false,
  }).promise;
}

export function getDoc(nbId, file) {
  const key = nbId + '/' + file;
  if (!docs.has(key)) {
    docs.set(key, (async () => {
      const blob = await db.get('files', key);
      if (!blob) throw new Error('PDF fehlt: ' + file);
      return openData(new Uint8Array(await blob.arrayBuffer()));
    })().catch(e => { docs.delete(key); throw e; }));
  }
  return docs.get(key);
}

export function forgetDocs(nbId) {
  for (const k of [...docs.keys()]) if (k.startsWith(nbId + '/')) { docs.get(k).then(d => d.destroy()).catch(() => {}); docs.delete(k); }
}

// Zeichnet PDF-Seite index in ein Canvas der Größe pageSize*scale.
export async function renderPDFPage(nbId, ref, canvas, scale) {
  const doc = await getDoc(nbId, ref.file);
  const page = await doc.getPage(ref.index + 1);
  const vp1 = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale });
  canvas.width = Math.max(1, Math.round(vp.width));
  canvas.height = Math.max(1, Math.round(vp.height));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const task = page.render({ canvasContext: ctx, viewport: vp });
  canvas._task = task;
  await task.promise;
  return { w: vp1.width, h: vp1.height };
}

// Liest eine PDF-Datei ein: Seitengrößen und Text (für die Suche).
export async function readPDF(blob) {
  const doc = await openData(new Uint8Array(await blob.arrayBuffer()));
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const pg = await doc.getPage(i);
    const vp = pg.getViewport({ scale: 1 });
    let text = '';
    try { text = (await pg.getTextContent()).items.map(t => t.str + (t.hasEOL ? '\n' : '')).join(' ').replace(/ +/g, ' ').trim(); } catch { /* ohne Text */ }
    pages.push({ index: i - 1, w: vp.width, h: vp.height, text });
    pg.cleanup();
  }
  await doc.destroy();
  return pages;
}
