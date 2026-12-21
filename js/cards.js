// Lernkarten: Stapel, Karten und Lernplan. Gleicher Aufbau und gleicher Lernplan wie in der Mac-App
// (Blattwerk/Quellen/Lernkarten.swift). Zeiten intern in Millisekunden.
import { db } from './db.js';
import { uuid, blobToB64, b64ToBlob, mimeOf } from './model.js';

const MIN = 60e3, DAY = 864e5;

export function newCard(front, back, extra = {}) {
  return {
    id: uuid(), front, back, frontImage: null, backImage: null, created: Date.now(),
    due: null, interval: 0, ease: 2.5, reps: 0, lapses: 0, learning: true, step: 0,
    firstStudied: null, lastStudied: null, source: null, ...extra,
  };
}
export const newDeck = (title, folder = null) => ({ id: uuid(), title, folder, cards: [], created: Date.now(), modified: Date.now(), newPerDay: 20 });

export const endOfDay = t => { const d = new Date(t); d.setHours(23, 59, 59, 0); return d.getTime(); };
const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();

// neu | lernen | faellig | spaeter
export function status(c, now = Date.now()) {
  if (c.due == null) return 'neu';
  if (c.learning) return c.due <= now + 20 * MIN ? 'lernen' : 'spaeter';
  return c.due <= endOfDay(now) ? 'faellig' : 'spaeter';
}
export const count = (d, s, now = Date.now()) => d.cards.filter(c => status(c, now) === s).length;
export const newStudiedToday = (d, now = Date.now()) => d.cards.filter(c => c.firstStudied && sameDay(c.firstStudied, now)).length;
export const newAvailable = (d, now = Date.now()) => Math.min(count(d, 'neu', now), Math.max(0, d.newPerDay - newStudiedToday(d, now)));
export const dueCount = (d, now = Date.now()) => count(d, 'faellig', now) + count(d, 'lernen', now) + newAvailable(d, now);

// ---------- Lernplan (verteilte Wiederholung, Art SM-2) ----------
const STEPS = [1 * MIN, 10 * MIN], RELEARN = 10 * MIN, GRADUATE = 1, EASY_GRADUATE = 4, MIN_EASE = 1.3, MAX_INTERVAL = 3650;
export const RATINGS = [
  { r: 1, name: 'Nochmal', cls: 'r1', key: '1' },
  { r: 2, name: 'Schwer', cls: 'r2', key: '2' },
  { r: 3, name: 'Gut', cls: 'r3', key: '3' },
  { r: 4, name: 'Leicht', cls: 'r4', key: '4' },
];

export function rate(card, r, now = Date.now()) {
  const c = { ...card };
  if (c.firstStudied == null) c.firstStudied = now;
  c.lastStudied = now;
  c.reps++;
  const days = d => { c.interval = Math.min(MAX_INTERVAL, Math.max(1, d)); c.due = now + c.interval * DAY; c.learning = false; c.step = 0; };
  const later = ms => { c.due = now + ms; c.learning = true; };
  if (c.learning) {
    const relearning = c.interval > 0;
    if (r === 1) { c.step = 0; later(relearning ? RELEARN : STEPS[0]); }
    else if (r === 2) {
      const cur = relearning ? RELEARN : STEPS[Math.min(c.step, STEPS.length - 1)];
      const next = relearning ? RELEARN : STEPS[Math.min(c.step + 1, STEPS.length - 1)];
      later((cur + next) / 2);
    } else if (r === 3) {
      if (!relearning && c.step + 1 < STEPS.length) { c.step++; later(STEPS[c.step]); }
      else days(relearning ? c.interval : GRADUATE);
    } else { days(relearning ? c.interval * 1.5 : EASY_GRADUATE); if (!relearning) c.ease += 0.15; }
    return c;
  }
  if (r === 1) { c.lapses++; c.ease = Math.max(MIN_EASE, c.ease - 0.2); c.interval = Math.max(1, c.interval * 0.5); c.step = 0; later(RELEARN); }
  else if (r === 2) { c.ease = Math.max(MIN_EASE, c.ease - 0.15); days(Math.max(c.interval + 1, c.interval * 1.2)); }
  else if (r === 3) days(Math.max(c.interval + 1, c.interval * c.ease));
  else { days(Math.max(c.interval + 2, c.interval * c.ease * 1.3)); c.ease += 0.15; }
  return c;
}

// „10 Min.“, „1 Tag“, „3 Mon.“ – für die Bewertungsknöpfe.
export function label(c, now = Date.now()) {
  if (c.due == null) return '';
  const s = (c.due - now) / 1000;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} Min.`;
  if (s < 86400 * 0.9) return `${Math.round(s / 3600)} Std.`;
  const d = s / 86400;
  if (d < 30) { const n = Math.round(d); return n === 1 ? '1 Tag' : `${n} Tage`; }
  if (d < 365) return `${Math.round(d / 30)} Mon.`;
  return `${(d / 365).toFixed(1).replace('.0', '').replace('.', ',')} J.`;
}

// Eine Lernsitzung: erst fällige Lernschritte, dann Wiederholungen, dann neue Karten.
// cram = „Alle üben“: alle Karten gemischt, ohne den Lernplan zu ändern.
export class Session {
  constructor(deck, cram = false) {
    this.deck = deck;
    this.cram = cram;
    this.newLimit = newAvailable(deck);
    this.newShown = 0;
    this.done = 0;
    this.correct = 0;
    this.queue = cram ? shuffle(deck.cards.slice()) : null;
    this.current = null;
    this.next();
  }
  next() {
    if (this.cram) { this.current = this.queue.shift() || null; return; }
    const t = Date.now(), cs = this.deck.cards;
    const byDue = (a, b) => a.due - b.due;
    const learning = cs.filter(c => c.learning && c.due != null && c.due <= t).sort(byDue);
    const review = cs.filter(c => !c.learning && status(c, t) === 'faellig').sort(byDue);
    const fresh = this.newShown < this.newLimit ? cs.filter(c => c.due == null) : [];
    const ahead = cs.filter(c => c.learning && c.due != null && status(c, t) === 'lernen').sort(byDue);
    const all = [...learning, ...review, ...fresh, ...ahead];
    let pick = all[0] || null;
    // dieselbe Karte nicht zweimal direkt hintereinander, wenn es andere gibt
    if (pick && this.current && pick.id === this.current.id) pick = all.find(c => c.id !== pick.id) || pick;
    this.current = pick;
    if (pick && pick.due == null) this.newShown++;
  }
  get counts() {
    if (this.cram) return { neu: 0, lernen: 0, faellig: this.queue.length + (this.current ? 1 : 0) };
    const t = Date.now(), cs = this.deck.cards;
    return {
      neu: Math.max(0, this.newLimit - this.newShown) + (this.current?.due == null && this.current ? 1 : 0),
      lernen: cs.filter(c => c.learning && c.due != null && status(c, t) === 'lernen').length,
      faellig: count(this.deck, 'faellig', t),
    };
  }
  preview(r) { return this.cram || !this.current ? '' : label(rate(this.current, r)); }
  answer(r) {
    const c = this.current;
    if (!c) return;
    this.done++;
    if (r !== 1) this.correct++;
    if (this.cram) { if (r === 1) this.queue.splice(Math.min(this.queue.length, 3), 0, c); }
    else {
      const n = rate(c, r);
      const i = this.deck.cards.findIndex(x => x.id === c.id);
      if (i >= 0) this.deck.cards[i] = n;
      decks.touch(this.deck);
    }
    this.next();
  }
}
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---------- Text-Import/-Export (Quizlet, Anki) ----------
// Eine Karte pro Zeile; Vorder- und Rückseite durch Tab, „ :: “, „;“, „ – “, „ - “ oder „ = “ getrennt.
export function parseCards(text) {
  const out = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    let from = 0;
    if (line.startsWith('"')) {
      for (let i = 1; i < line.length; i++) {
        if (line[i] === '"') { if (line[i + 1] === '"') { i++; continue; } from = i + 1; break; }
      }
    }
    let parts = null;
    for (const sep of ['\t', ' :: ', '::', ';', ' – ', ' - ', ' = ']) {
      const k = line.indexOf(sep, from);
      if (k < 0) continue;
      parts = [line.slice(0, k), line.slice(k + sep.length)];
      break;
    }
    if (!parts) continue;
    const f = clean(parts[0]), b = clean(parts[1]);
    if (f && b) out.push([f, b]);
  }
  return out;
}
function clean(s) {
  let t = s.trim();
  if (t.length >= 2 && t.startsWith('"') && t.endsWith('"')) t = t.slice(1, -1).replace(/""/g, '"');
  return t.replace(/<br>/g, '\n').replace(/\\n/g, '\n');
}
export const exportCards = cards => cards.map(c => [c.front, c.back].map(x => x.replace(/\t/g, ' ').replace(/\n/g, '<br>')).join('\t')).join('\n') + '\n';

// „Mitose: Kernteilung“ → [Mitose, Kernteilung]; mehrere Zeilen → erste Zeile / Rest.
export function splitCardText(text) {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length === 1) {
    const pair = parseCards(lines[0].replace(': ', ' :: '))[0];
    return pair || [lines[0], ''];
  }
  if (!lines.length) return ['', ''];
  const first = lines[0];
  return [first.endsWith(':') ? first.slice(0, -1) : first, lines.slice(1).join('\n')];
}

// ---------- Austausch mit der Mac-App (Swift JSONEncoder) ----------
const REF = 978307200;
const sw = ms => ms / 1000 - REF, unsw = s => (s + REF) * 1000;
export function deckToMac(d) {
  const out = { id: d.id, title: d.title, cards: d.cards.map(cardToMac), created: sw(d.created), modified: sw(d.modified), newPerDay: d.newPerDay };
  if (d.folder) out.folder = d.folder;
  return out;
}
function cardToMac(c) {
  const o = { id: c.id, front: c.front, back: c.back, created: sw(c.created), interval: c.interval, ease: c.ease, reps: c.reps, lapses: c.lapses, learning: c.learning, step: c.step };
  if (c.frontImage) o.frontImage = c.frontImage;
  if (c.backImage) o.backImage = c.backImage;
  if (c.due != null) o.due = sw(c.due);
  if (c.firstStudied != null) o.firstStudied = sw(c.firstStudied);
  if (c.lastStudied != null) o.lastStudied = sw(c.lastStudied);
  if (c.source) o.source = { notebook: c.source.notebook, page: c.source.page };
  return o;
}
export function deckFromMac(m) {
  const t = v => typeof v === 'number' ? unsw(v) : null;
  return {
    id: (m.id || uuid()).toUpperCase(), title: m.title || 'Stapel', folder: m.folder ? m.folder.toUpperCase() : null,
    created: t(m.created) ?? Date.now(), modified: t(m.modified) ?? Date.now(), newPerDay: m.newPerDay ?? 20,
    cards: (m.cards || []).map(c => ({
      ...newCard(c.front || '', c.back || ''), id: (c.id || uuid()).toUpperCase(),
      frontImage: c.frontImage || null, backImage: c.backImage || null, created: t(c.created) ?? Date.now(),
      due: t(c.due), interval: c.interval ?? 0, ease: c.ease ?? 2.5, reps: c.reps ?? 0, lapses: c.lapses ?? 0,
      learning: c.learning ?? true, step: c.step ?? 0, firstStudied: t(c.firstStudied), lastStudied: t(c.lastStudied),
      source: c.source ? { notebook: String(c.source.notebook).toUpperCase(), page: c.source.page } : null,
    })),
  };
}

// ---------- Speicher ----------
export const decks = {
  list: [],
  listeners: new Set(),
  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
  emit() { for (const f of this.listeners) f(); },
  sort() { this.list.sort((a, b) => a.title.localeCompare(b.title, 'de', { numeric: true })); },
  async load() { this.list = await db.all('decks'); this.sort(); },
  get(id) { return this.list.find(d => d.id === id); },
  async create(title, folder = null) {
    const d = newDeck(title, folder);
    this.list.push(d); this.sort();
    await db.put('decks', d.id, d);
    this.emit();
    return d;
  },
  pending: new Map(),
  touch(d) {
    d.modified = Date.now();
    clearTimeout(this.pending.get(d.id));
    this.pending.set(d.id, setTimeout(() => this.write(d), 400));
  },
  async write(d) {
    clearTimeout(this.pending.get(d.id));
    this.pending.delete(d.id);
    try { await db.put('decks', d.id, d); }
    catch (e) { console.error(e); this.pending.set(d.id, setTimeout(() => this.write(d), 3000)); }
    this.emit();
  },
  async flush() { for (const id of [...this.pending.keys()]) { const d = this.get(id); if (d) await this.write(d); } },
  async update(d, fn) { fn(d); d.modified = Date.now(); this.sort(); await this.write(d); },
  async remove(d) {
    this.list = this.list.filter(x => x !== d);
    clearTimeout(this.pending.get(d.id)); this.pending.delete(d.id);
    await db.del('decks', d.id);
    await db.deleteFilesOf(d.id);
    this.emit();
  },
  totalDue() { return this.list.reduce((n, d) => n + dueCount(d), 0); },

  // Bilder einer Karte liegen wie die PDFs eines Hefts unter "<stapelId>/<datei>".
  async storeImage(deckId, blob) {
    const name = uuid() + (blob.type === 'image/jpeg' ? '.jpg' : '.png');
    await db.put('files', deckId + '/' + name, blob);
    return name;
  },
  urls: new Map(),
  imageURL(deckId, name) {
    if (!name) return Promise.resolve(null);
    const k = deckId + '/' + name;
    if (!this.urls.has(k)) this.urls.set(k, db.get('files', k).then(b => b ? URL.createObjectURL(b) : null));
    return this.urls.get(k);
  },

  async exportData() {
    await this.flush();
    const out = [];
    for (const d of this.list) {
      const files = {};
      for (const [n, b] of Object.entries(await db.filesOf(d.id))) files[n] = await blobToB64(b);
      out.push({ deck: deckToMac(d), files });
    }
    return out;
  },
  async importData(entries) {
    let n = 0;
    for (const e of entries || []) {
      const d = deckFromMac(e.deck);
      const old = this.get(d.id);
      if (old) {
        if (old.modified >= d.modified) { d.id = uuid(); d.title += ' (importiert)'; }
        else this.list = this.list.filter(x => x !== old);
      }
      for (const [name, b64] of Object.entries(e.files || {})) await db.put('files', d.id + '/' + name, b64ToBlob(b64, mimeOf(name)));
      this.list.push(d);
      await db.put('decks', d.id, d);
      n++;
    }
    this.sort();
    this.emit();
    return n;
  },
};

addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') decks.flush(); });
addEventListener('pagehide', () => decks.flush());
