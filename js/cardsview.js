// Lernkarten in der Bibliothek: Stapel-Übersicht, Karten bearbeiten, Lernen.
import { decks, newCard, dueCount, count, newAvailable, Session, RATINGS, parseCards, exportCards } from './cards.js';
import { lib, safeName } from './store.js';
import { icon, esc, h, $, $$, toast, dialog, confirmDialog, menu, pickFiles, shareFile } from './ui.js';

// ---------- Übersicht ----------
export function deckGrid(folder) {
  const list = decks.list.filter(d => !folder || d.folder === folder);
  if (!list.length) {
    return `<div class="empty">${icon('cards')}<p>Noch keine Lernkarten. Lege einen Stapel an, tippe Karten ein oder füge eine Vokabelliste ein. Im Heft kannst du mit dem Lasso etwas umkreisen und „Lernkarte“ wählen.</p>
      <div class="row"><button class="btn primary" data-a="new-deck">${icon('plus')}Neuer Stapel</button></div></div>`;
  }
  return list.map(d => {
    const due = dueCount(d), neu = newAvailable(d), lern = count(d, 'lernen'), fae = count(d, 'faellig');
    const f = lib.folders.find(x => x.id === d.folder);
    return `<div class="deck" data-deck="${d.id}">
      <button class="deck-main" data-study="${d.id}" aria-label="${esc(d.title)} lernen">
        <span class="deck-stack"><i></i><i></i><b>${d.cards.length}</b></span>
        <strong>${esc(d.title)}</strong>
        <small>${d.cards.length === 1 ? '1 Karte' : d.cards.length + ' Karten'}${f ? ' · ' + esc(f.name) : ''}</small>
        <span class="due-row">${due ? `<em class="c-neu">${neu} neu</em><em class="c-lern">${lern} lernen</em><em class="c-fae">${fae} fällig</em>` : '<em class="c-ok">Für heute fertig</em>'}</span>
      </button>
      <div class="deck-actions">
        <button class="btn ${due ? 'primary' : 'ghost'} small" data-study="${d.id}">${due ? 'Lernen' : 'Alle üben'}</button>
        <button class="mini" data-deck-edit="${d.id}" aria-label="Karten von ${esc(d.title)} bearbeiten">${icon('text')}</button>
        <button class="mini" data-deck-menu="${d.id}" aria-label="Aktionen für ${esc(d.title)}">${icon('more')}</button>
      </div>
    </div>`;
  }).join('');
}

export async function newDeckDialog(folder) {
  const r = await dialog({
    title: 'Neuer Stapel',
    fields: [
      { id: 'title', label: 'Name', value: '', placeholder: 'z. B. Englisch Unit 3' },
      { id: 'folder', label: 'Fach', type: 'select', value: folder || '', options: [{ value: '', label: 'Kein Fach' }, ...lib.folders.map(f => ({ value: f.id, label: f.name }))] },
    ],
    ok: 'Anlegen',
  });
  if (!r || !r.title.trim()) return null;
  return decks.create(r.title.trim(), r.folder || null);
}

export function deckMenu(anchor, d) {
  menu(anchor, [
    { label: 'Lernen', icon: 'cards', run: () => study(d, false) },
    { label: 'Alle Karten üben (ohne Lernplan)', icon: 'restore', run: () => study(d, true) },
    { label: 'Karten bearbeiten', icon: 'text', run: () => editDeck(d) },
    { label: 'Vokabelliste einfügen', icon: 'plus', run: () => pasteCards(d) },
    { label: 'Umbenennen und Fach', icon: 'folder', run: () => renameDeck(d) },
    '-',
    { label: 'Als Textdatei teilen (Quizlet, Anki)', icon: 'share', run: () => shareFile(new File([exportCards(d.cards)], safeName(d.title) + '.txt', { type: 'text/plain' })) },
    '-',
    { label: 'Stapel löschen', icon: 'trash', danger: true, run: async () => { if (await confirmDialog(`Stapel „${d.title}“ löschen?`, `${d.cards.length} Karten werden von diesem Gerät gelöscht. Das lässt sich nicht rückgängig machen.`)) decks.remove(d); } },
  ]);
}

async function renameDeck(d) {
  const r = await dialog({
    title: 'Stapel',
    fields: [
      { id: 't', label: 'Name', value: d.title },
      { id: 'folder', label: 'Fach', type: 'select', value: d.folder || '', options: [{ value: '', label: 'Kein Fach' }, ...lib.folders.map(f => ({ value: f.id, label: f.name }))] },
      { id: 'n', label: 'Neue Karten pro Tag', type: 'select', value: String(d.newPerDay), options: [5, 10, 15, 20, 30, 50, 100, 9999].map(n => ({ value: String(n), label: n === 9999 ? 'Alle' : String(n) })) },
    ],
    ok: 'Übernehmen',
  });
  if (!r) return;
  decks.update(d, x => { if (r.t.trim()) x.title = r.t.trim(); x.folder = r.folder || null; x.newPerDay = +r.n; });
}

export async function pasteCards(d) {
  const r = await dialog({
    title: 'Vokabelliste einfügen',
    text: 'Eine Karte pro Zeile. Vorder- und Rückseite durch Tab, Semikolon, „ - “ oder „ = “ trennen. Listen aus Quizlet oder Anki gehen auch.',
    fields: [{ id: 'x', label: 'Liste', type: 'textarea', value: '', placeholder: 'house - Haus\ntree - Baum\nMitose: Kernteilung' }],
    ok: 'Karten anlegen',
    extra: `<button type="button" class="btn ghost small" data-file>${icon('file')}Textdatei wählen</button>`,
    onOpen: el => $('[data-file]', el).addEventListener('click', async () => {
      const [f] = await pickFiles('.txt,.csv,.tsv,text/plain,text/csv');
      if (f) $('textarea', el).value = await f.text();
    }),
  });
  if (!r) return;
  const pairs = parseCards(r.x.replace(/^([^\t;=\n]+?): /gm, '$1 :: '));
  if (!pairs.length) { toast('Keine Karten erkannt. Trenne Vorder- und Rückseite z. B. mit „ - “.', 4500); return; }
  await decks.update(d, x => { x.cards.push(...pairs.map(([f, b]) => newCard(f, b))); });
  toast(pairs.length === 1 ? '1 Karte angelegt.' : `${pairs.length} Karten angelegt.`);
}

// ---------- Karten bearbeiten ----------
export function editDeck(d) {
  const el = h(`<div class="modal deck-edit" role="dialog" aria-modal="true" aria-label="Karten bearbeiten"><div class="sheet wide">
    <div class="sheet-top"><h2></h2><button class="icon-btn" data-x aria-label="Schließen">${icon('close')}</button></div>
    <div class="row"><button class="btn primary small" data-add>${icon('plus')}Karte</button><button class="btn ghost small" data-paste>${icon('text')}Liste einfügen</button>
      <label class="search small">${icon('search')}<input type="search" placeholder="Karten durchsuchen" aria-label="Karten durchsuchen"></label></div>
    <div class="card-list"></div></div></div>`);
  document.body.append(el);
  const q = $('input', el);
  const render = () => {
    $('h2', el).textContent = d.title;
    const s = q.value.trim().toLocaleLowerCase('de');
    const list = d.cards.filter(c => !s || (c.front + ' ' + c.back).toLocaleLowerCase('de').includes(s));
    $('.card-list', el).innerHTML = list.length ? list.map(c => `<div class="cl-item" data-card="${c.id}">
        <button class="cl-main" data-edit="${c.id}"><span>${c.frontImage ? icon('image', 'inline') + ' ' : ''}${esc(c.front) || '<i class="muted">(Bild)</i>'}</span><span class="muted">${c.backImage ? icon('image', 'inline') + ' ' : ''}${esc(c.back) || (c.backImage ? '' : '–')}</span></button>
        <button class="mini" data-del="${c.id}" aria-label="Karte löschen">${icon('trash')}</button></div>`).join('')
      : `<p class="muted pad">${d.cards.length ? 'Keine Karte passt zur Suche.' : 'Noch keine Karten. Tippe auf „Karte“.'}</p>`;
  };
  const close = () => { off(); el.remove(); };
  const off = decks.onChange(render);
  q.addEventListener('input', render);
  el.addEventListener('pointerdown', e => { if (e.target === el) close(); });
  el.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('.modal:not(.deck-edit)')) close(); });
  el.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.x !== undefined) close();
    else if (b.dataset.add !== undefined) { await cardDialog(d); render(); }
    else if (b.dataset.paste !== undefined) { await pasteCards(d); render(); }
    else if (b.dataset.edit) { await cardDialog(d, d.cards.find(c => c.id === b.dataset.edit)); render(); }
    else if (b.dataset.del) {
      const c = d.cards.find(x => x.id === b.dataset.del);
      if (c && await confirmDialog('Karte löschen?', c.front || 'Diese Karte wird gelöscht.')) { await decks.update(d, x => { x.cards = x.cards.filter(y => y !== c); }); render(); }
    }
  });
  render();
}

// Eine Karte anlegen oder ändern. draft: { front, back, image (Blob), imageSide, source }
export async function cardDialog(d, card = null, draft = null) {
  const pick = !d;
  const imgURL = draft?.image ? URL.createObjectURL(draft.image) : null;
  const deckOpts = [...decks.list.map(x => ({ value: x.id, label: x.title })), { value: '+', label: 'Neuer Stapel …' }];
  const lastDeck = localStorage.getItem('inkleaf.letzter-stapel');
  const r = await dialog({
    title: card ? 'Karte bearbeiten' : 'Neue Lernkarte',
    fields: [
      ...(pick ? [{ id: 'deck', label: 'Stapel', type: 'select', value: decks.get(lastDeck) ? lastDeck : decks.list[0]?.id || '+', options: deckOpts }] : []),
      ...(pick ? [{ id: 'newdeck', label: 'Name des neuen Stapels', value: draft?.deckName || '', placeholder: 'z. B. Bio – Zelle' }] : []),
      { id: 'front', label: 'Vorderseite (Frage)', type: 'textarea', value: card?.front ?? draft?.front ?? '', placeholder: 'z. B. Was passiert bei der Mitose?' },
      { id: 'back', label: 'Rückseite (Antwort)', type: 'textarea', value: card?.back ?? draft?.back ?? '', placeholder: draft?.image ? 'Optional, der Ausschnitt ist schon dabei' : 'z. B. Der Zellkern teilt sich.' },
      ...(imgURL ? [{ id: 'side', label: 'Ausschnitt aus dem Heft', type: 'choice', value: draft.imageSide || 'hinten', options: [{ value: 'vorne', label: 'Vorderseite' }, { value: 'hinten', label: 'Rückseite' }, { value: 'keine', label: 'Weglassen' }] }] : []),
    ],
    extra: imgURL ? `<img class="card-snap" src="${imgURL}" alt="Ausschnitt">` : '',
    ok: card ? 'Sichern' : 'Karte anlegen',
    onOpen: el => {
      const sel = $('[data-field=deck]', el), nd = $('[data-field=newdeck]', el)?.closest('.field');
      const sync = () => { if (nd) nd.hidden = sel.value !== '+'; };
      sel?.addEventListener('change', sync); sync();
      $('[data-field=front]', el).focus();
    },
    validate: v => {
      const side = v.side || 'keine';
      if (pick && v.deck === '+' && !v.newdeck.trim()) return 'Gib dem neuen Stapel einen Namen.';
      if (!v.front.trim() && side !== 'vorne') return 'Die Vorderseite ist noch leer.';
      if (!v.back.trim() && side !== 'hinten' && !card?.backImage) return 'Die Rückseite ist noch leer.';
      return null;
    },
  });
  if (imgURL) setTimeout(() => URL.revokeObjectURL(imgURL), 1000);
  if (!r) return null;
  if (pick) {
    d = r.deck === '+' ? await decks.create(r.newdeck.trim(), draft?.folder || null) : decks.get(r.deck);
    if (!d) return null;
    localStorage.setItem('inkleaf.letzter-stapel', d.id);
  }
  if (card) {
    await decks.update(d, () => { card.front = r.front.trim(); card.back = r.back.trim(); });
    return card;
  }
  const c = newCard(r.front.trim(), r.back.trim(), { source: draft?.source || null });
  if (draft?.image && r.side !== 'keine') {
    const name = await decks.storeImage(d.id, draft.image);
    if (r.side === 'vorne') c.frontImage = name; else c.backImage = name;
  }
  await decks.update(d, x => { x.cards.push(c); });
  toast(`Karte in „${d.title}“ angelegt.`);
  return c;
}

// ---------- Lernen ----------
export function study(d, cram = false) {
  if (!d.cards.length) { toast('Dieser Stapel hat noch keine Karten.'); editDeck(d); return; }
  if (!cram && !dueCount(d)) cram = true;
  const s = new Session(d, cram);
  const el = h(`<div class="study" role="dialog" aria-modal="true" aria-label="Lernen: ${esc(d.title)}">
    <header class="st-top">
      <button class="icon-btn" data-x aria-label="Beenden">${icon('close')}</button>
      <div class="st-title"><strong>${esc(d.title)}</strong><small>${cram ? 'Üben ohne Lernplan' : 'Lernen'}</small></div>
      <div class="st-counts"></div>
    </header>
    <div class="st-stage"></div>
    <footer class="st-foot"></footer>
  </div>`);
  document.body.append(el);
  let shown = false;
  const close = () => { removeEventListener('keydown', key); el.remove(); decks.flush(); };
  const face = async (txt, img) => {
    const url = img ? await decks.imageURL(d.id, img) : null;
    return `${url ? `<img src="${url}" alt="">` : ''}${txt ? `<div class="st-text">${esc(txt)}</div>` : ''}`;
  };
  const render = async () => {
    const c = s.current;
    const n = s.counts;
    $('.st-counts', el).innerHTML = cram ? `<em class="c-fae">${n.faellig} übrig</em>` : `<em class="c-neu" title="neu">${n.neu}</em><em class="c-lern" title="lernen">${n.lernen}</em><em class="c-fae" title="fällig">${n.faellig}</em>`;
    if (!c) {
      $('.st-stage', el).innerHTML = `<div class="st-done">${icon('check')}<h2>Geschafft!</h2><p>${s.done === 1 ? '1 Karte' : s.done + ' Karten'} gelernt${s.done ? `, ${Math.round(s.correct / s.done * 100)} % gewusst` : ''}.</p><p class="muted">${cram ? '' : 'Inkleaf zeigt dir jede Karte genau dann wieder, wenn du sie fast vergessen hättest.'}</p></div>`;
      $('.st-foot', el).innerHTML = `<button class="btn primary" data-x>Fertig</button>${dueCount(d) ? '' : `<button class="btn ghost" data-cram>Alle noch mal üben</button>`}`;
      return;
    }
    const front = await face(c.front, c.frontImage);
    const back = shown ? await face(c.back, c.backImage) : '';
    const src = c.source && lib.get(c.source.notebook) && !lib.get(c.source.notebook).trashed ? `<button class="chip st-src" data-src>${icon('pages')}Im Heft zeigen</button>` : '';
    $('.st-stage', el).innerHTML = `<button class="st-card ${shown ? 'open' : ''}" data-flip aria-label="${shown ? 'Karte' : 'Antwort zeigen'}">
      <div class="st-face">${front}</div>${shown ? `<hr><div class="st-face back">${back}</div>` : ''}</button>${shown ? src : ''}`;
    $('.st-foot', el).innerHTML = shown
      ? RATINGS.map(r => `<button class="rate ${r.cls}" data-rate="${r.r}"><strong>${r.name}</strong><small>${s.preview(r.r) || '&nbsp;'}</small></button>`).join('')
      : `<button class="btn primary big" data-flip>Antwort zeigen</button>`;
  };
  const answer = r => { s.answer(r); shown = false; render(); };
  el.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.x !== undefined) close();
    else if (b.dataset.flip !== undefined && !shown) { shown = true; render(); }
    else if (b.dataset.rate) answer(+b.dataset.rate);
    else if (b.dataset.cram !== undefined) { close(); study(d, true); }
    else if (b.dataset.src !== undefined) { const c = s.current; close(); location.hash = `heft-${c.source.notebook}-s${c.source.page + 1}`; }
  });
  const key = e => {
    if (e.target.closest?.('input, textarea')) return;
    if (e.key === 'Escape') close();
    else if ((e.key === ' ' || e.key === 'Enter') && !shown && s.current) { e.preventDefault(); shown = true; render(); }
    else if (shown && /^[1-4]$/.test(e.key)) answer(+e.key);
    else if (shown && e.key === ' ') { e.preventDefault(); answer(3); }
  };
  addEventListener('keydown', key);
  render();
}
