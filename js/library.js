// Die Bibliothek: Fächer, Hefte, Suche, Import und Sicherung.
import { lib } from './store.js';
import { COVERS, PAPERS, css, rgbaToHex, searchText } from './model.js';
import { exportPDF } from './pdfexport.js';
import { icon, esc, h, $, $$, toast, dialog, confirmDialog, menu, pickFiles, shareFile, busy } from './ui.js';
import { settings, paperChip, formatChip, slideItems } from './editor.js';
import { FORMATS, DESIGNS } from './papers.js';
import { usage } from './db.js';
import { decks } from './cards.js';
import { deckGrid, newDeckDialog, deckMenu, editDeck, study } from './cardsview.js';

// Feedback-Formular (Google Formulare, ohne Anmeldung)
const FEEDBACK = 'https://docs.google.com/forms/d/e/1FAIpQLSfwG23HV8kfC-SNMwX3TP5dWUhV_0zBfGk4tDjUYoNaSX7hlA/viewform';

// Link zur App ohne Zusätze, die Instagram und andere anhängen.
const appLink = () => location.origin + location.pathname;

function whereAmI() {
  const ua = navigator.userAgent;
  const app = /Barcelona/i.test(ua) ? 'Threads' : /Instagram/i.test(ua) ? 'Instagram' : /FBAN|FBAV|FB_IAB/i.test(ua) ? 'Facebook' : /TikTok|musical_ly|BytedanceWebview/i.test(ua) ? 'TikTok' : /Snapchat/i.test(ua) ? 'Snapchat' : '';
  const android = /Android/i.test(ua);
  return {
    inApp: app, android,
    ios: /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
    phone: /iPhone|iPod/.test(ua) || (android && /Mobile/i.test(ua) && Math.min(screen.width, screen.height) < 600),
    standalone: matchMedia('(display-mode: standalone)').matches || !!navigator.standalone,
  };
}

async function copyLink(btn) {
  const url = appLink();
  let ok = false;
  try { await navigator.clipboard.writeText(url); ok = true; } catch { /* manche App-Browser erlauben das nicht */ }
  if (ok) { toast('Link kopiert. Schick ihn dir oder füge ihn in Safari oder Chrome ein.'); return; }
  // Dann den Link zum Markieren anzeigen
  const inp = h(`<input class="link-field" readonly aria-label="Link zu Inkleaf" value="${esc(url)}">`);
  btn.replaceWith(inp);
  inp.focus();
  inp.setSelectionRange(0, url.length);
  toast('Link gedrückt halten und „Kopieren“ wählen.');
}

export class Library {
  constructor(root, { open }) {
    this.root = root;
    this.open = open;
    this.section = sessionStorage.getItem('inkleaf.fach') || 'alle';
    this.query = '';
    this.sort = localStorage.getItem('inkleaf.sortierung') || 'zuletzt';
    this.build();
    const offA = lib.onChange(() => this.render()), offB = decks.onChange(() => this.render());
    this.off = () => { offA(); offB(); };
    this.render();
  }

  build() {
    this.root.innerHTML = '';
    this.el = h(`<section class="library">
      <aside class="side">
        <div class="brand"><img src="icons/icon-192.png" alt=""><span>Inkleaf</span></div>
        <nav class="sections" aria-label="Fächer"></nav>
        <div class="side-foot">
          <button class="side-link" data-a="backup">${icon('download')}Alles sichern</button>
          <button class="side-link" data-a="help">${icon('info')}So funktioniert’s</button>
          <a class="side-link" data-feedback href="${FEEDBACK}" target="_blank" rel="noopener">${icon('chat')}Feedback geben</a>
          <button class="side-link" data-a="privacy">${icon('lock')}Datenschutz</button>
          <p class="storage muted"></p>
        </div>
      </aside>
      <main class="shelf">
        <header class="shelf-top">
          <h1 class="shelf-title"></h1>
          <label class="search">${icon('search')}<input type="search" placeholder="Hefte, Text und PDFs durchsuchen" aria-label="Suchen" enterkeyhint="search"></label>
          <div class="shelf-actions">
            <button class="btn ghost" data-a="import-pdf">${icon('file')}<span>PDF importieren</span></button>
            <button class="btn ghost" data-a="open-file" title="Inkleaf-Datei öffnen (vom Mac oder einer Sicherung)">${icon('folder')}<span>Datei öffnen</span></button>
            <button class="btn primary" data-a="new">${icon('plus')}<span>Neues Heft</span></button>
          </div>
        </header>
        <div class="install-hint" hidden></div>
        <div class="install-hint backup-hint" hidden></div>
        <div class="shelf-bar"><span class="count muted"></span>
          <select class="sort" aria-label="Sortierung">
            <option value="zuletzt">Zuletzt bearbeitet</option><option value="name">Name</option><option value="erstellt">Erstellt</option>
          </select></div>
        <div class="grid" role="list"></div>
        <div class="results" hidden></div>
        <p class="feedback-foot muted">Klappt etwas nicht oder fehlt dir was? <a data-feedback href="${FEEDBACK}" target="_blank" rel="noopener">Feedback geben</a><br><button data-a="privacy">Datenschutz</button></p>
      </main>
    </section>`);
    this.root.append(this.el);
    $('.sort', this.el).value = this.sort;
    $('.sort', this.el).addEventListener('change', e => { this.sort = e.target.value; localStorage.setItem('inkleaf.sortierung', this.sort); this.render(); });
    const inp = $('.search input', this.el);
    inp.addEventListener('input', () => { this.query = inp.value.trim(); this.render(); });
    this.el.addEventListener('click', e => this.onClick(e));
    $$('[data-feedback]', this.el).forEach(a => a.addEventListener('click', e => {
      if (navigator.onLine === false) { e.preventDefault(); toast('Für das Feedback brauchst du kurz Internet.'); }
    }));
    this.el.addEventListener('dragover', e => { e.preventDefault(); });
    this.el.addEventListener('drop', e => { e.preventDefault(); this.importFiles([...e.dataTransfer.files]); });
    this.installHint();
    this.backupHint();
    this.storage();
  }

  // Erinnerung an eine Sicherung: Safari kann Website-Daten in seltenen Fällen löschen.
  backupHint() {
    const el = $('.backup-hint', this.el);
    const last = +localStorage.getItem('inkleaf.letzte-sicherung') || 0;
    const snooze = +localStorage.getItem('inkleaf.sicherung-spaeter') || 0;
    const real = lib.notebooks.filter(n => !n.trashed && n.title !== 'Willkommen bei Inkleaf');
    const oldest = Math.min(...real.map(n => n.created), Date.now());
    const due = real.length && Date.now() - Math.max(last, oldest) > 7 * 864e5 && Date.now() > snooze;
    el.hidden = !due;
    if (!due) return;
    const days = last ? Math.round((Date.now() - last) / 864e5) : 0;
    el.innerHTML = `${icon('download')}<div><strong>${last ? `Deine letzte Sicherung ist ${days} Tage her.` : 'Du hast noch keine Sicherung gemacht.'}</strong> Eine Sicherungsdatei in der Dateien-App oder in iCloud schützt deine Hefte, falls mit dem iPad etwas passiert.
      <div class="row" style="margin-top:8px"><button class="btn primary small" data-a="backup">Jetzt sichern</button><button class="btn ghost small" data-a="backup-later">Später</button></div></div>`;
  }

  async storage() {
    const u = await usage();
    if (!u) return;
    const mb = v => (v / 1048576).toFixed(v < 10485760 ? 1 : 0).replace('.', ',');
    $('.storage', this.el).textContent = `${mb(u.usage)} MB von ${(u.quota / 1073741824).toFixed(0)} GB belegt · alles nur auf diesem Gerät`;
  }

  // Hinweis oben in der Bibliothek, je nachdem, wo Inkleaf gerade läuft:
  // im Browser einer anderen App (Instagram usw.), auf dem Handy oder auf dem Tablet.
  installHint() {
    const el = $('.install-hint', this.el);
    const w = whereAmI();
    if (w.standalone) return;
    const row = `<div class="row" style="margin-top:10px"><button class="btn primary small" data-a="copy-link">Link kopieren</button>${navigator.share ? '<button class="btn ghost small" data-a="share-link">Link teilen</button>' : ''}</div>`;
    let ic = 'share', text;
    if (w.inApp) {
      if (sessionStorage.getItem('inkleaf.hinweis-zu')) return;
      ic = 'info';
      text = `<strong>Du bist im Browser von ${w.inApp}.</strong> Hefte, die du hier anlegst, findest du später in Safari oder Chrome nicht wieder. `
        + (w.phone ? 'Inkleaf ist für iPad und Tablet gemacht: Kopier den Link und öffne ihn dort in Safari oder Chrome.' : `Kopier den Link und öffne ihn in ${w.ios ? 'Safari' : 'Chrome'}. Dort kannst du Inkleaf auch wie eine App installieren.`) + row;
    } else if (w.phone) {
      if (sessionStorage.getItem('inkleaf.hinweis-zu')) return;
      ic = 'info';
      text = `<strong>Inkleaf ist für iPad und Tablet gemacht.</strong> Hier am Handy kannst du dich umschauen. Zum Schreiben schick dir den Link auf dein Tablet.${row}`;
    } else {
      if (localStorage.getItem('inkleaf.hinweis-weg')) return;
      if (w.ios) text = `<strong>Inkleaf wie eine App benutzen:</strong> In Safari oben auf ${icon('share', 'inline')} „Teilen“ tippen, dann „Zum Home-Bildschirm“. So bleiben deine Hefte sicher gespeichert und Inkleaf läuft auch ohne Internet.`;
      else if (w.android) text = '<strong>Inkleaf wie eine App benutzen:</strong> In Chrome oben rechts auf ⋮ tippen, dann „Zum Startbildschirm hinzufügen“ oder „App installieren“.';
      else return;
    }
    el.hidden = false;
    el.dataset.temp = w.inApp || w.phone ? '1' : '';
    el.innerHTML = `${icon(ic)}<div>${text}</div><button class="icon-btn" data-a="hint-x" aria-label="Hinweis schließen">${icon('close')}</button>`;
  }

  // ---------- Anzeige ----------
  visible() {
    let list = lib.notebooks;
    const s = this.section;
    if (s === 'papierkorb') list = list.filter(n => n.trashed);
    else {
      list = list.filter(n => !n.trashed);
      if (s === 'favoriten') list = list.filter(n => n.favorite);
      else if (s !== 'alle') list = list.filter(n => n.folder === s);
    }
    const by = { zuletzt: (a, b) => b.modified - a.modified, erstellt: (a, b) => b.created - a.created, name: (a, b) => a.title.localeCompare(b.title, 'de', { numeric: true }) }[this.sort];
    return list.slice().sort(by);
  }

  sectionName(s = this.section) {
    if (s === 'alle') return 'Alle Hefte';
    if (s === 'favoriten') return 'Favoriten';
    if (s === 'papierkorb') return 'Papierkorb';
    if (s === 'lernkarten') return 'Lernkarten';
    return lib.folders.find(f => f.id === s)?.name || 'Alle Hefte';
  }

  render() {
    if (!['alle', 'favoriten', 'papierkorb', 'lernkarten'].includes(this.section) && !lib.folders.some(f => f.id === this.section)) this.section = 'alle';
    sessionStorage.setItem('inkleaf.fach', this.section);
    const live = lib.notebooks.filter(n => !n.trashed);
    const count = s => s === 'lernkarten' ? (decks.totalDue() || '') : s === 'alle' ? live.length : s === 'favoriten' ? live.filter(n => n.favorite).length : s === 'papierkorb' ? lib.notebooks.length - live.length : live.filter(n => n.folder === s).length;
    const item = (id, name, ic, color) => `<button class="sec ${this.section === id ? 'on' : ''}" data-sec="${esc(id)}">${color ? `<i class="dot" style="--c:${css(color)}"></i>` : icon(ic)}<span>${esc(name)}</span><small>${count(id)}</small></button>`;
    $('.sections', this.el).innerHTML = `
      ${item('alle', 'Alle Hefte', 'pages')}
      ${item('favoriten', 'Favoriten', 'star')}
      ${item('lernkarten', 'Lernkarten', 'cards')}
      <div class="sec-head"><span>Fächer</span><button class="mini" data-a="new-folder" aria-label="Neues Fach">${icon('plus')}</button></div>
      ${lib.folders.map(f => item(f.id, f.name, 'folder', f.color)).join('') || '<p class="muted tiny">Noch keine Fächer. Lege z. B. „Mathe“ oder „Bio“ an.</p>'}
      <div class="sec-gap"></div>
      ${item('papierkorb', 'Papierkorb', 'trash')}`;

    const folder = lib.folders.find(f => f.id === this.section);
    $('.shelf-title', this.el).innerHTML = esc(this.sectionName()) + (folder ? ` <button class="mini" data-a="folder-menu" aria-label="Fach bearbeiten">${icon('more')}</button>` : '');

    const grid = $('.grid', this.el), results = $('.results', this.el);
    if (this.query) {
      grid.hidden = true; results.hidden = false;
      $('.shelf-bar', this.el).hidden = true;
      this.renderResults(results);
      return;
    }
    grid.hidden = false; results.hidden = true;
    $('.shelf-bar', this.el).hidden = false;
    if (this.section === 'lernkarten') {
      $('.shelf-bar', this.el).hidden = true;
      const due = decks.totalDue();
      grid.innerHTML = (decks.list.length ? `<div class="trash-bar"><span class="muted">${due ? `Heute ${due === 1 ? 'ist 1 Karte' : `sind ${due} Karten`} dran.` : 'Für heute ist alles gelernt.'}</span><button class="btn primary" data-a="new-deck">${icon('plus')}Neuer Stapel</button></div>` : '') + deckGrid();
      return;
    }
    const list = this.visible();
    $('.count', this.el).textContent = list.length === 1 ? '1 Heft' : `${list.length} Hefte`;
    if (!list.length) {
      grid.innerHTML = this.section === 'papierkorb'
        ? `<div class="empty">${icon('trash')}<p>Der Papierkorb ist leer.</p></div>`
        : `<div class="empty">${icon('pages')}<p>Hier ist noch nichts. Lege ein neues Heft an oder importiere ein Arbeitsblatt als PDF.</p>
           <div class="row"><button class="btn primary" data-a="new">${icon('plus')}Neues Heft</button><button class="btn ghost" data-a="import-pdf">${icon('file')}PDF importieren</button></div></div>`;
      return;
    }
    grid.innerHTML = list.map(nb => this.card(nb)).join('');
    if (folder && decks.list.some(d => d.folder === folder.id)) grid.insertAdjacentHTML('beforeend', `<h2 class="grid-head">Lernkarten in ${esc(folder.name)}</h2>${deckGrid(folder.id)}`);
    if (this.section === 'papierkorb') grid.insertAdjacentHTML('afterbegin', `<div class="trash-bar"><span class="muted">Hefte im Papierkorb kannst du wiederherstellen.</span><button class="btn ghost danger" data-a="empty-trash">${icon('trash')}Papierkorb leeren</button></div>`);
  }

  card(nb) {
    const t = lib.thumbs.get(nb.id);
    const folder = lib.folders.find(f => f.id === nb.folder);
    const d = new Date(nb.modified);
    const today = new Date().toDateString() === d.toDateString();
    const when = today ? 'heute, ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
    return `<div class="card" role="listitem" data-id="${nb.id}">
      <button class="cover" data-open="${nb.id}" style="--c:${css(nb.cover)}" aria-label="${esc(nb.title)} öffnen">
        <span class="spine"></span>
        ${t ? `<img src="${t}" alt="" loading="lazy">` : '<span class="blank"></span>'}
        ${nb.favorite ? `<span class="fav">${icon('star')}</span>` : ''}
      </button>
      <div class="meta">
        <div><strong>${esc(nb.title)}</strong>
        <small>${when} · ${nb.pages.length} S.${folder && this.section !== folder.id ? ' · ' + esc(folder.name) : ''}</small></div>
        <button class="mini" data-card="${nb.id}" aria-label="Aktionen für ${esc(nb.title)}">${icon('more')}</button>
      </div>
    </div>`;
  }

  renderResults(el) {
    const q = this.query.toLocaleLowerCase('de');
    const out = [];
    for (const nb of lib.notebooks) {
      if (nb.trashed) continue;
      if (nb.title.toLocaleLowerCase('de').includes(q)) out.push({ nb, page: 0, snip: null, title: true });
      searchText(nb).forEach((txt, i) => {
        const low = txt.toLocaleLowerCase('de');
        const k = low.indexOf(q);
        if (k < 0) return;
        const a = Math.max(0, k - 50), b = Math.min(txt.length, k + q.length + 70);
        out.push({ nb, page: i, snip: [(a ? '…' : '') + txt.slice(a, k), txt.slice(k, k + q.length), txt.slice(k + q.length, b) + (b < txt.length ? '…' : '')] });
      });
    }
    el.innerHTML = out.length
      ? `<p class="muted">${out.length} Treffer für „${esc(this.query)}“</p>` + out.slice(0, 200).map(r => `
        <button class="hit" data-open="${r.nb.id}" data-page="${r.page}">
          <i class="dot" style="--c:${css(r.nb.cover)}"></i>
          <span><strong>${esc(r.nb.title)}</strong>${r.title ? '<small>Titel</small>' : `<small>Seite ${r.page + 1}</small>`}
          ${r.snip ? `<em>${esc(r.snip[0])}<mark>${esc(r.snip[1])}</mark>${esc(r.snip[2])}</em>` : ''}</span>
        </button>`).join('')
      : `<div class="empty">${icon('search')}<p>Nichts gefunden für „${esc(this.query)}“. Gesucht wird in Titeln, getipptem Text und im Text von PDFs.</p></div>`;
  }

  // ---------- Aktionen ----------
  onClick(e) {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.sec) { this.section = b.dataset.sec; this.query = ''; $('.search input', this.el).value = ''; this.render(); return; }
    if (b.dataset.open) {
      const nb = lib.get(b.dataset.open);
      if (nb?.trashed) { this.cardMenu(b, nb); return; }
      if (nb) this.open(nb, +(b.dataset.page || 0));
      return;
    }
    if (b.dataset.card) { this.cardMenu(b, lib.get(b.dataset.card)); return; }
    if (b.dataset.study) { const d = decks.get(b.dataset.study); if (d) study(d); return; }
    if (b.dataset.deckEdit) { const d = decks.get(b.dataset.deckEdit); if (d) editDeck(d); return; }
    if (b.dataset.deckMenu) { const d = decks.get(b.dataset.deckMenu); if (d) deckMenu(b, d); return; }
    switch (b.dataset.a) {
      case 'new': this.newNotebook(); break;
      case 'import-pdf': pickFiles('application/pdf,.pdf', true).then(fs => this.importFiles(fs)); break;
      case 'open-file': pickFiles('.inkleaf,.blattwerk,.json,application/json,application/pdf', true).then(fs => this.importFiles(fs)); break;
      case 'new-folder': this.newFolder(); break;
      case 'folder-menu': this.folderMenu(b); break;
      case 'backup': this.backup(); break;
      case 'help': help(); break;
      case 'privacy': privacy(); break;
      case 'empty-trash': this.emptyTrash(); break;
      case 'new-deck': newDeckDialog(lib.folders.some(f => f.id === this.section) ? this.section : null).then(d => d && editDeck(d)); break;
      case 'backup-later': localStorage.setItem('inkleaf.sicherung-spaeter', String(Date.now() + 3 * 864e5)); this.backupHint(); break;
      case 'hint-x': {
        const el = $('.install-hint', this.el);
        if (el.dataset.temp) sessionStorage.setItem('inkleaf.hinweis-zu', '1'); else localStorage.setItem('inkleaf.hinweis-weg', '1');
        el.hidden = true;
        break;
      }
      case 'copy-link': copyLink(b); break;
      case 'share-link': navigator.share({ title: 'Inkleaf', url: appLink() }).catch(() => {}); break;
    }
  }

  async newNotebook() {
    const folder = lib.folders.some(f => f.id === this.section) ? this.section : '';
    const r = await dialog({
      title: 'Neues Heft',
      fields: [
        { id: 'title', label: 'Name', value: '', placeholder: 'z. B. Mathe – Funktionen' },
        { id: 'format', label: 'Format', type: 'choice', value: 'hoch', options: FORMATS.map(f => ({ value: f.id, html: formatChip(f) })) },
        { id: 'design', label: 'Folien-Design', type: 'choice', value: 'folie-hell', options: DESIGNS.map(p => ({ value: p.id, html: paperChip(p) })) },
        { id: 'paper', label: 'Papier', type: 'choice', value: localStorage.getItem('inkleaf.papier') || 'liniert', options: PAPERS.map(p => ({ value: p.id, html: paperChip(p) })) },
        { id: 'cover', label: 'Einband', type: 'choice', value: rgbaToHex(COVERS[lib.notebooks.length % COVERS.length]), options: COVERS.map(c => ({ value: rgbaToHex(c), html: `<i class="dot big" style="--c:${css(c)}"></i>` })) },
        { id: 'folder', label: 'Fach', type: 'select', value: folder, options: [{ value: '', label: 'Kein Fach' }, ...lib.folders.map(f => ({ value: f.id, label: f.name }))] },
      ],
      ok: 'Anlegen',
      // Bei Folien gibt es Designs statt Papier
      onOpen: el => {
        const box = id => $(`[data-field="${id}"]`, el);
        const sync = () => { const f = box('format').dataset.value === 'folie'; box('design').closest('.field').hidden = !f; box('paper').closest('.field').hidden = f; };
        box('format').addEventListener('click', sync);
        sync();
      },
    });
    if (!r) return;
    const f = FORMATS.find(x => x.id === r.format) || FORMATS[0], slides = f.id === 'folie';
    if (!slides) localStorage.setItem('inkleaf.papier', r.paper);
    const nb = await lib.create({ title: r.title.trim() || (slides ? 'Neue Präsentation' : 'Neues Heft'), size: { w: f.w, h: f.h }, paper: slides ? r.design : r.paper, cover: COVERS.find(c => rgbaToHex(c) === r.cover) || COVERS[0], folder: r.folder || null });
    if (slides) { await lib.update(nb, n => { n.pages[0].items = slideItems('titel', n.pages[0]); }); settings.tool = 'text'; }
    this.open(nb, 0);
  }

  async importFiles(files) {
    if (!files.length) return;
    const folder = lib.folders.some(f => f.id === this.section) ? this.section : null;
    const b = busy('Wird importiert …');
    let n = 0, last = null;
    const failed = [];
    for (const f of files) {
      b.set(`„${f.name}“ wird importiert …`);
      try {
        if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') { last = await lib.importPDF(f, folder); n++; }
        else { const got = await lib.importFile(f); n += got.length; last = got[0]; }
      } catch (e) { console.error(e); failed.push(f.name); }
    }
    b.done();
    if (failed.length) toast('Nicht importiert: ' + failed.join(', '), 5000);
    else if (n === 1 && last && files.length === 1 && /\.pdf$/i.test(files[0].name)) this.open(last, 0);
    else if (n) toast(n === 1 ? '1 Heft importiert.' : `${n} Hefte importiert.`);
  }

  cardMenu(anchor, nb) {
    if (!nb) return;
    if (nb.trashed) {
      menu(anchor, [
        { label: 'Wiederherstellen', icon: 'restore', run: () => lib.update(nb, n => { n.trashed = false; }) },
        { label: 'Endgültig löschen', icon: 'trash', danger: true, run: async () => { if (await confirmDialog(`„${nb.title}“ endgültig löschen?`, 'Das Heft und seine PDFs werden von diesem Gerät entfernt. Das lässt sich nicht rückgängig machen.')) lib.remove(nb); } },
      ]);
      return;
    }
    menu(anchor, [
      { label: 'Öffnen', icon: 'pages', run: () => this.open(nb, 0) },
      { label: nb.favorite ? 'Aus Favoriten entfernen' : 'Zu Favoriten', icon: 'star', run: () => lib.update(nb, n => { n.favorite = !n.favorite; }) },
      { label: 'Umbenennen', icon: 'text', run: () => this.rename(nb) },
      { label: 'Fach und Einband', icon: 'folder', run: () => this.moveTo(nb) },
      { label: 'Duplizieren', icon: 'copy', run: () => lib.duplicate(nb).then(() => toast('Kopie angelegt.')) },
      '-',
      { label: 'Als PDF teilen', icon: 'share', run: () => this.sharePDF(nb) },
      { label: 'Als Inkleaf-Datei sichern', icon: 'download', run: async () => shareFile(await lib.exportFile(nb)) },
      '-',
      { label: 'In den Papierkorb', icon: 'trash', danger: true, run: () => { lib.update(nb, n => { n.trashed = true; }); toast('Im Papierkorb. Dort kannst du es wiederherstellen.'); } },
    ]);
  }

  async rename(nb) {
    const r = await dialog({ title: 'Heft umbenennen', fields: [{ id: 't', label: 'Name', value: nb.title }], ok: 'Umbenennen' });
    if (r && r.t.trim()) lib.update(nb, n => { n.title = r.t.trim(); });
  }

  async moveTo(nb) {
    const r = await dialog({
      title: nb.title,
      fields: [
        { id: 'folder', label: 'Fach', type: 'select', value: nb.folder || '', options: [{ value: '', label: 'Kein Fach' }, ...lib.folders.map(f => ({ value: f.id, label: f.name }))] },
        { id: 'cover', label: 'Einband', type: 'choice', value: rgbaToHex(nb.cover), options: COVERS.map(c => ({ value: rgbaToHex(c), html: `<i class="dot big" style="--c:${css(c)}"></i>` })) },
      ],
      ok: 'Übernehmen',
    });
    if (!r) return;
    lib.update(nb, n => { n.folder = r.folder || null; n.cover = COVERS.find(c => rgbaToHex(c) === r.cover) || n.cover; });
  }

  async sharePDF(nb) {
    const b = busy('PDF wird erstellt …');
    try {
      const file = await exportPDF(nb, (i, n) => b.set(`PDF wird erstellt … Seite ${i} von ${n}`));
      b.done();
      await shareFile(file);
    } catch (e) { b.done(); console.error(e); toast('Das PDF konnte nicht erstellt werden.'); }
  }

  async newFolder() {
    const r = await dialog({
      title: 'Neues Fach',
      fields: [
        { id: 'name', label: 'Name', value: '', placeholder: 'z. B. Mathe' },
        { id: 'color', label: 'Farbe', type: 'choice', value: rgbaToHex(COVERS[lib.folders.length % COVERS.length]), options: COVERS.map(c => ({ value: rgbaToHex(c), html: `<i class="dot big" style="--c:${css(c)}"></i>` })) },
      ],
      ok: 'Anlegen',
    });
    if (!r || !r.name.trim()) return;
    const f = await lib.addFolder(r.name.trim(), COVERS.find(c => rgbaToHex(c) === r.color) || COVERS[0]);
    this.section = f.id;
    this.render();
  }

  folderMenu(anchor) {
    const f = lib.folders.find(x => x.id === this.section);
    if (!f) return;
    menu(anchor, [
      { label: 'Umbenennen', icon: 'text', run: async () => {
        const r = await dialog({ title: 'Fach umbenennen', fields: [{ id: 'n', label: 'Name', value: f.name }], ok: 'Umbenennen' });
        if (r && r.n.trim()) { f.name = r.n.trim(); lib.saveFolders(); }
      } },
      { label: 'Fach löschen', icon: 'trash', danger: true, run: async () => {
        if (await confirmDialog(`Fach „${f.name}“ löschen?`, 'Die Hefte darin bleiben erhalten und landen unter „Alle Hefte“.', 'Fach löschen')) { await lib.removeFolder(f); this.section = 'alle'; this.render(); }
      } },
    ]);
  }

  async emptyTrash() {
    const list = lib.notebooks.filter(n => n.trashed);
    if (!await confirmDialog('Papierkorb leeren?', `${list.length === 1 ? '1 Heft wird' : list.length + ' Hefte werden'} endgültig von diesem Gerät gelöscht.`, 'Leeren')) return;
    for (const nb of list) await lib.remove(nb);
  }

  async backup() {
    const b = busy('Sicherung wird erstellt …');
    try { const f = await lib.exportAll(); b.done(); await shareFile(f); localStorage.setItem('inkleaf.letzte-sicherung', String(Date.now())); this.backupHint(); }
    catch (e) { b.done(); console.error(e); toast('Die Sicherung ist fehlgeschlagen.'); }
  }

  destroy() { this.off(); }
}

export function privacy() {
  dialog({
    title: 'Datenschutz',
    cancel: null,
    ok: 'Alles klar',
    extra: `<div class="help">
      <p><b>Kurz gesagt: Deine Hefte bleiben auf deinem Gerät.</b> Inkleaf schickt sie nirgendwohin, und niemand außer dir kann sie über Inkleaf sehen.</p>
      <h3>Was auf deinem Gerät liegt</h3>
      <ul>
        <li>Hefte, PDFs, Bilder, Lernkarten und deine Einstellungen. Sie werden im Speicher dieses Browsers abgelegt.</li>
        <li>Es gibt kein Konto, keine Cookies, keine Werbung und kein Tracking.</li>
        <li>Teilst du ein Heft oder eine PDF, geht sie nur dorthin, wohin du sie schickst.</li>
      </ul>
      <h3>Wer trotzdem etwas mitbekommt</h3>
      <ul>
        <li><b>GitHub</b> stellt diese Seite bereit. Beim Laden sieht GitHub technische Daten wie deine IP-Adresse, aber nicht deine Hefte. <a href="https://docs.github.com/de/site-policy/privacy-policies/github-general-privacy-statement" target="_blank" rel="noopener noreferrer">Datenschutz bei GitHub</a></li>
        <li><b>Google</b> ist nur dabei, wenn du auf „Feedback geben“ tippst. Dann öffnet sich ein Google-Formular, und Google verarbeitet deine Antworten und technische Daten. Feedback ist freiwillig. Schreib bitte nichts Privates hinein. <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Datenschutz bei Google</a></li>
      </ul>
      <h3>Darauf solltest du achten</h3>
      <ul>
        <li>Inkleaf hat kein eigenes Passwort. Sperr dein Gerät mit einem Code.</li>
        <li>Sicherungsdateien sind nicht verschlüsselt. Wer so eine Datei hat, kann die Hefte darin lesen.</li>
      </ul>
      <h3>Alles löschen</h3>
      <p>Hefte löschst du in Inkleaf und leerst dann den Papierkorb. Willst du wirklich alles entfernen, lösch in den Einstellungen deines Browsers die Daten dieser Website. Das lässt sich nicht rückgängig machen.</p>
    </div>`,
  });
}

export function help() {
  dialog({
    title: 'So funktioniert Inkleaf',
    cancel: null,
    ok: 'Alles klar',
    extra: `<div class="help">
      <h3>Schreiben</h3>
      <ul>
        <li><b>Nur der Apple Pencil zeichnet.</b> Mit dem Finger scrollst du, mit zwei Fingern zoomst du. So kritzelt die Hand nichts aufs Blatt.</li>
        <li>Ohne Stift oder am Mac: oben auf ${icon('hand', 'inline')} tippen, dann zeichnet auch Finger oder Maus.</li>
        <li>Strich am Ende <b>kurz halten</b>: Linie, Kreis, Dreieck oder Rechteck werden gerade. Linien rasten waagerecht, senkrecht und bei 45° ein.</li>
        <li>Der <b>Textmarker</b> liegt immer unter der Schrift und bleibt beim Halten gerade.</li>
        <li><b>Radierer</b>: „Ganze Striche“ entfernt einen Strich auf einmal, „Genau“ radiert nur die Stelle. „Nur Textmarker“ lässt die Schrift stehen.</li>
        <li><b>Lasso</b>: Umkreisen, dann verschieben, an der Ecke größer ziehen, umfärben, kopieren, löschen, <b>als Lernkarte</b> oder mit dem Stern <b>als eigene Vorlage</b> speichern.</li>
        <li><b>Zwei Finger kurz tippen</b> = Rückgängig, <b>drei Finger</b> = Wiederholen.</li>
        <li><b>Abdeckband</b> ${icon('tape', 'inline')}: Über Vokabeln oder Formeln ziehen, um sie abzudecken. Antippen deckt auf und wieder zu, so lernst du direkt im Heft.</li>
        <li><b>Text</b>: Mit dem Text-Werkzeug auf die Seite tippen. Mit dem Pencil kannst du ins Textfeld schreiben, das iPad macht daraus Text. Oben gibt es Fett, Kursiv, Überschriften, Listen und Ausrichtung. „- “ oder „1. “ am Zeilenanfang wird von selbst zur Liste.</li>
        <li><b>Stifte</b>: Füller, Kuli, Pinsel und Schönschrift. Das <b>Lineal</b> ${icon('ruler', 'inline')} schiebst du mit dem Finger und drehst es am runden Griff. Striche an der Kante werden gerade.</li>
      </ul>
      <h3>Hefte</h3>
      <ul>
        <li>Arbeitsblätter als PDF importieren und direkt darauf schreiben. Fertig? „Als PDF teilen“ schickt es per AirDrop, Mail oder in die Dateien-App.</li>
        <li>Seitenübersicht ${icon('pages', 'inline')}: Seiten springen, duplizieren, Lesezeichen setzen. Ein Vorschaubild kurz halten und ziehen, um Seiten umzusortieren.</li>
        <li>Unter ${icon('insert', 'inline')} im Heft: Bild, Formel, Mindmap, Sticker, eigene Vorlagen, Tabelle, PDF-Seiten oder eine neue Folie einfügen.</li>
        <li>Formel ${icon('formula', 'inline')}: mit großen Tasten für Brüche, Wurzeln, Hochzahlen und mehr. Unter „Vorlagen“ stehen fertige Formeln für Mathe, Physik und Chemie. „H₂O“ schaltet auf Chemie um, dann rutschen Zahlen hinter Buchstaben von selbst nach unten.</li>
        <li>Mindmap ${icon('mindmap', 'inline')}: leer, aus einer Vorlage, aus einer Liste oder aus den Überschriften im Heft. Ein Thema antippen und unten „Unterthema“ wählen, zum Umhängen auf ein anderes Thema ziehen. Der grüne Knopf an der Mindmap öffnet sie wieder.</li>
        <li>Unter ⋯: Papier und Format ändern (auch Querformat, Noten, Vokabeln, Wochenplan), Notizen schreiben und den getippten Text als Word-Datei teilen.</li>
        <li>In der Seitenübersicht zeigt „Inhalt“ alle Überschriften als Inhaltsverzeichnis.</li>
        <li>Gelöschte Hefte liegen erst im Papierkorb.</li>
        <li>Die Suche findet Titel, getippten Text und Text in PDFs und springt direkt zur Seite.</li>
      </ul>
      <h3>Präsentieren</h3>
      <ul>
        <li>Neues Heft mit dem Format „Folie 16:9“ anlegen oder in jedem Heft über ${icon('insert', 'inline')} „Neue Folie“ wählen.</li>
        <li>⋯ „Präsentieren“ startet das Vollbild. Tippen oder nach links wischen blättert weiter, ganz links tippen geht zurück.</li>
        <li>Der <b>Apple Pencil ist der Laserpointer</b>. Abdeckband auf einer Folie deckst du beim Vorführen durch Antippen auf.</li>
        <li>Spiegelst du das iPad auf einen Fernseher, sehen alle auch deine eingeblendeten Notizen.</li>
      </ul>
      <h3>Lernkarten</h3>
      <ul>
        <li>Stapel anlegen und Karten eintippen oder eine Vokabelliste einfügen (z. B. „house - Haus“, eine Karte pro Zeile).</li>
        <li>Im Heft mit dem Lasso etwas umkreisen und ${icon('cards', 'inline')} antippen: Der Ausschnitt wird zur Karte.</li>
        <li>Beim Lernen bewertest du dich selbst. Was du gut weißt, kommt seltener wieder, was du vergessen hast, bald noch mal.</li>
      </ul>
      <h3>Wo sind meine Hefte?</h3>
      <p>Nur auf diesem Gerät, in diesem Browser. Kein Konto, kein Server. Füge Inkleaf zum Home-Bildschirm hinzu, dann bleibt alles sicher gespeichert. Mit „Alles sichern“ machst du ab und zu eine Sicherungsdatei. Eine Inkleaf-Datei öffnest du über „Datei öffnen“, auch auf einem anderen Gerät.</p>
    </div>`,
  });
}
