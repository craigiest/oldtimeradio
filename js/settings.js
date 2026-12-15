// Settings, on the back of the radio: favorite shows (drag to reorder,
// reset, remove), more shows to add, and moving to a new phone
// (export and import).
// No pop-ups: confirmations appear in place, with one sentence and buttons.

import { readEverything, replaceEverything } from './db.js';
import { makeBackup, backupFile, backupFileName, checkBackup } from './backup.js';
import { createDial } from './dial.js';
import { createGuardArt } from './guard.js';

const REPEAT_TAP_MS = 600;

/**
 * opts:
 *   shows()            all shows in the program list, in catalog order
 *   favorites()        ids on the radio, in dial order
 *   setFavorites(ids)  change them (the radio updates its show dial)
 *   startOver(id)      erase one show's progress
 *   hideFinished()     true when finished episodes are left off the episode dial
 *   setHideFinished(b) change that
 *   autoplay()         programs that play by themselves after one ends (0: stop)
 *   autoplayChoices    the numbers offered
 *   setAutoplay(n)     change that
 *   moving()           true when the needle drags and the ±30 keys show
 *   setMoving(b)       change that
 *   largeText()        true when the radio's windows use larger text
 *   setLargeText(b)    change that
 *   dates()            true when the episode dial shows air dates
 *   setDates(b)        change that
 *   savePerShow()      episodes not yet started saved for each show (0: none)
 *   saveChoices        the numbers offered
 *   setSavePerShow(n)  change that
 *   offlineInfo()      { count, bytes, busy } of saved programs
 *   deleteSaved()      delete every saved program
 *   version            this release's number
 *   updater            check() / ready() / applyNow() (js/update.js)
 *   beforeUpdate()     pause the program before the radio starts again
 */
export function createSettings(opts) {
  const $ = (id) => document.getElementById(id);
  const favList = $('fav-list');
  const moreList = $('more-list');
  const scroller = $('back-scroll');
  const msg = $('move-msg');
  const fileInput = $('import-file');

  let confirmingReset = null; // show id awaiting confirmation
  let confirmingDelete = false; // delete all saved programs?
  let pendingImport = null; // checked backup awaiting confirmation
  let exportFile = null; // prepared when the back is shown (sharing needs it at once on tap)

  const nameOf = (id) => (opts.shows().find((s) => s.id === id) || { name: id }).name;

  // ---- building rows ----

  function key(label, action, id, { icon, aria, disabled } = {}) {
    const b = document.createElement('button');
    b.className = 'pkey small';
    b.dataset.action = action;
    if (id) b.dataset.id = id;
    if (icon) {
      b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${icon}"/></svg>`;
      b.setAttribute('aria-label', aria);
    } else {
      b.textContent = label;
      if (aria) b.setAttribute('aria-label', aria);
    }
    b.disabled = !!disabled;
    return b;
  }

  function row(name, keys, note) {
    const li = document.createElement('li');
    li.className = 'row';
    const n = document.createElement('div');
    n.className = 'row-name';
    n.textContent = name;
    li.appendChild(n);
    if (note) {
      const p = document.createElement('p');
      p.className = 'row-note';
      p.textContent = note;
      li.appendChild(p);
    }
    const k = document.createElement('div');
    k.className = 'row-keys';
    keys.forEach((x) => k.appendChild(x));
    li.appendChild(k);
    return li;
  }

  function renderFavorites() {
    const favs = opts.favorites();
    favList.textContent = '';
    favs.forEach((id) => {
      const name = nameOf(id);
      const li = document.createElement('li');
      li.className = 'row fav';
      li.dataset.id = id;
      const grip = document.createElement('button');
      grip.className = 'grip';
      grip.dataset.id = id;
      grip.setAttribute('aria-label', `Move ${name}. Drag up or down, or use the arrow keys.`);
      grip.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-grip"/></svg>';
      li.appendChild(grip);
      const body = document.createElement('div');
      body.className = 'row-body';
      const n = document.createElement('div');
      n.className = 'row-name';
      n.textContent = name;
      body.appendChild(n);
      let keys;
      if (confirmingReset === id) {
        const p = document.createElement('p');
        p.className = 'row-note';
        p.textContent = `Mark every ${name} episode as not played?`;
        body.appendChild(p);
        keys = [
          key('Reset', 'reset-yes', id, { aria: `Yes, reset ${name}` }),
          key('Keep', 'reset-no', id),
        ];
      } else {
        keys = [
          key('Reset', 'reset', id, { aria: `Reset ${name}` }),
          key('Remove', 'remove', id, { aria: `Remove ${name}`, disabled: favs.length === 1 }),
        ];
      }
      const k = document.createElement('div');
      k.className = 'row-keys';
      keys.forEach((x) => k.appendChild(x));
      body.appendChild(k);
      li.appendChild(body);
      favList.appendChild(li);
    });
  }

  function renderMore() {
    const favs = new Set(opts.favorites());
    const rest = opts.shows().filter((s) => !favs.has(s.id));
    moreList.textContent = '';
    if (!rest.length) {
      const p = document.createElement('p');
      p.textContent = 'Every show is on the radio.';
      moreList.appendChild(p);
      return;
    }
    const genres = [];
    for (const s of rest) if (!genres.includes(s.genre)) genres.push(s.genre);
    for (const g of genres) {
      const h = document.createElement('h3');
      h.className = 'genre';
      h.textContent = g;
      moreList.appendChild(h);
      const ul = document.createElement('ul');
      ul.className = 'rows';
      for (const s of rest.filter((x) => x.genre === g)) {
        const r = row(s.name, [key('Add', 'add', s.id, { aria: `Add ${s.name}` })]);
        r.classList.add('more');
        ul.appendChild(r);
      }
      moreList.appendChild(ul);
    }
  }

  function renderFinished() {
    const hide = opts.hideFinished();
    $('finished-help').textContent = hide
      ? 'Hidden: the episode dial leaves them out, except the one finished last in each show.'
      : 'Shown on the episode dial, with a check mark.';
    const box = $('finished-keys');
    box.textContent = '';
    for (const [label, action, on] of [['Hide', 'finished-hide', hide], ['Show', 'finished-show', !hide]]) {
      const b = key(label, action, null, { aria: `${label} finished episodes` });
      b.classList.toggle('pressed', on);
      b.setAttribute('aria-pressed', String(on));
      box.appendChild(b);
    }
  }

  // ---- number dials (Keep playing, Saved programs) ----
  // A choice takes effect once the dial has rested a moment, so stepping
  // down and back up does not delete a saved program and fetch it again.
  const DIAL_SETTLE_MS = 900;
  function numberDial(name, choices, get, set) {
    const pending = { value: null, timer: 0 };
    const dial = createDial($(`dial-${name}`), $(`wheel-${name}`), {
      onChange: (i) => {
        pending.value = choices[i];
        clearTimeout(pending.timer);
        renderAll();
        pending.timer = setTimeout(() => {
          const v = pending.value;
          pending.value = null;
          Promise.resolve(set(v)).then(prepareExport);
          renderAll();
        }, DIAL_SETTLE_MS);
      },
    });
    dial.setItems(choices.map((c) => ({ title: c ? String(c) : 'Off' })), Math.max(0, choices.indexOf(get())));
    return {
      /** The chosen number, including one not yet applied. */
      value: () => (pending.value !== null ? pending.value : get()),
      /** Show the stored choice (unless the dial was just turned). */
      sync() {
        if (pending.value !== null) return;
        const i = choices.indexOf(get());
        if (i >= 0 && i !== dial.index) dial.set(i);
      },
    };
  }
  const autoplayDial = numberDial('autoplay', opts.autoplayChoices, opts.autoplay, opts.setAutoplay);
  const saveDial = numberDial('save', opts.saveChoices, opts.savePerShow, opts.setSavePerShow);

  function renderAutoplay() {
    autoplayDial.sync();
    const n = autoplayDial.value();
    $('autoplay-help').textContent = !n
      ? 'Off: the radio stops when a program ends. Play starts the next one.'
      : `When a program ends, the next one starts by itself, ${n === 1 ? 'once' : `up to ${n} times`}; then the radio stops. ` +
        'Pressing Play or Pause starts the count again.';
  }

  function renderMoving() {
    const on = opts.moving();
    $('moving-help').textContent = on
      ? 'On: the needle can be dragged to another place in the program, and the keys beside Play go back or ahead 30 seconds.'
      : 'Off: the needle only shows the place in the program, and Play is the only key. The lock screen offers only play and pause.';
    const box = $('moving-keys');
    box.textContent = '';
    for (const [label, action, sel] of [['On', 'moving-on', on], ['Off', 'moving-off', !on]]) {
      const b = key(label, action, null, { aria: `Moving within a program ${label.toLowerCase()}` });
      b.classList.toggle('pressed', sel);
      b.setAttribute('aria-pressed', String(sel));
      box.appendChild(b);
    }
  }

  function choiceKeys(box, choices) {
    box.textContent = '';
    for (const [label, action, sel, aria] of choices) {
      const b = key(label, action, null, { aria });
      b.classList.toggle('pressed', sel);
      b.setAttribute('aria-pressed', String(sel));
      box.appendChild(b);
    }
  }

  function renderText() {
    const large = opts.largeText();
    $('text-size-help').textContent = large
      ? 'Larger: the shows, years, episodes and times are a quarter larger, in taller windows.'
      : 'Standard size.';
    choiceKeys($('text-size-keys'), [
      ['Standard', 'text-standard', !large, 'Standard text'],
      ['Larger', 'text-larger', large, 'Larger text'],
    ]);
    const dates = opts.dates();
    $('dates-help').textContent = dates
      ? 'Shown: each episode shows the day it was first broadcast, like 04/22/50.'
      : 'Hidden: episodes show only their titles.';
    choiceKeys($('dates-keys'), [
      ['Show', 'dates-show', dates, 'Show dates'],
      ['Hide', 'dates-hide', !dates, 'Hide dates'],
    ]);
  }

  function renderOffline() {
    saveDial.sync();
    const n = saveDial.value();
    const on = n > 0;
    const { count, bytes, busy } = opts.offlineInfo();
    $('save-help').textContent = !on
      ? (count ? 'Nothing new is saved. Programs already saved still play until you delete them.'
        : 'Nothing is saved: programs play only with the internet.')
      : (n === 1 ? 'The next program you have not started.' : `The next ${n} programs you have not started.`) +
        ' A program you have started is saved too, and does not count.';
    const mb = Math.round(bytes / (1024 * 1024));
    let text = count === 1 ? `1 program saved, ${mb} MB.` : `${count} programs saved, ${mb} MB.`;
    if (on && busy) text += ' Saving another now.';
    $('offline-status').textContent = text;
    const msgBox = $('offline-msg');
    msgBox.textContent = '';
    if (confirmingDelete && count) {
      const p = document.createElement('p');
      p.textContent = `Delete the ${count === 1 ? 'saved program' : `${count} saved programs`}?` +
        (on ? ' The radio will save them again while it is open.' : '');
      msgBox.appendChild(p);
      const k = document.createElement('div');
      k.className = 'row-keys';
      k.appendChild(key('Delete', 'offline-delete-yes'));
      k.appendChild(key('Keep', 'offline-delete-no'));
      msgBox.appendChild(k);
    } else {
      confirmingDelete = false;
      const k = document.createElement('div');
      k.className = 'row-keys';
      k.appendChild(key('Delete saved programs', 'offline-delete', null, { disabled: !count }));
      msgBox.appendChild(k);
    }
  }

  function renderAll() {
    renderFavorites();
    renderMore();
    renderText();
    renderFinished();
    renderAutoplay();
    renderMoving();
    renderOffline();
  }

  // ---- updates ----

  const UPDATE_TEXT = {
    ready: 'A new version is ready.',
    current: 'This is the newest version.',
    offline: 'No internet. Try again later.',
    failed: 'The update did not finish. Try again in a few minutes.',
    unavailable: 'Updates are not available in this browser.',
  };

  function sayUpdate(text, keys = []) {
    const box = $('update-msg');
    box.textContent = '';
    if (!text) return;
    const p = document.createElement('p');
    p.textContent = text;
    box.appendChild(p);
    if (keys.length) {
      const k = document.createElement('div');
      k.className = 'row-keys';
      keys.forEach((x) => k.appendChild(x));
      box.appendChild(k);
    }
  }

  function showUpdateResult(result) {
    if (result === 'ready') sayUpdate(UPDATE_TEXT.ready, [key('Update now', 'update-now')]);
    else sayUpdate(UPDATE_TEXT[result] || '');
  }

  let checking = false;
  async function checkUpdate() {
    if (checking) return;
    checking = true;
    $('k-check-update').disabled = true;
    sayUpdate('Checking…');
    try {
      showUpdateResult(await opts.updater.check());
    } finally {
      checking = false;
      $('k-check-update').disabled = false;
    }
  }

  function updateNow() {
    sayUpdate('Updating. The radio is starting again.');
    Promise.resolve(opts.beforeUpdate()).finally(() => opts.updater.applyNow());
  }

  // ---- messages for moving to a new phone ----

  function say(text, keys = []) {
    msg.textContent = '';
    if (!text) return;
    const p = document.createElement('p');
    p.textContent = text;
    msg.appendChild(p);
    if (keys.length) {
      const k = document.createElement('div');
      k.className = 'row-keys';
      keys.forEach((x) => k.appendChild(x));
      msg.appendChild(k);
    }
  }

  // ---- export ----

  async function prepareExport() {
    exportFile = null;
    try {
      exportFile = backupFile(makeBackup(await readEverything()));
    } catch (e) {
      exportFile = null;
    }
  }

  function download(file) {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function exportNow() {
    if (!exportFile) {
      say('The backup is not ready. Try again in a moment.');
      prepareExport();
      return;
    }
    const file = exportFile;
    say('');
    // The share sheet must open straight from the tap, so the file was made in advance.
    if (navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: file.name }).catch((e) => {
        if (e && e.name === 'AbortError') return; // closed the share sheet
        download(file);
      });
    } else {
      download(file);
    }
  }

  // ---- import ----

  async function fileChosen() {
    const f = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (!f) return;
    pendingImport = null;
    let data;
    try {
      data = JSON.parse(await f.text());
    } catch (e) {
      say('This file is not a radio backup.');
      return;
    }
    try {
      pendingImport = checkBackup(data, opts.shows().map((s) => s.id));
    } catch (e) {
      say(e.message);
      return;
    }
    const { episodes, played } = pendingImport.summary;
    say(`This will replace the programs and progress on this phone. The backup has ${episodes} episodes started, ${played} played.`, [
      key('Replace', 'import-yes', null, { aria: 'Replace with the backup' }),
      key('Cancel', 'import-no'),
    ]);
  }

  async function importNow() {
    const backup = pendingImport;
    pendingImport = null;
    if (!backup) return;
    try {
      await replaceEverything(backup);
    } catch (e) {
      say('The backup could not be saved. Nothing was changed.');
      return;
    }
    say('Done. The radio is starting again.');
    setTimeout(() => location.reload(), 1200);
  }

  // ---- taps ----

  const lastTap = new WeakMap();
  document.getElementById('back').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const now = performance.now();
    if (now - (lastTap.get(b) || -Infinity) < REPEAT_TAP_MS) return;
    lastTap.set(b, now);
    const { action, id } = b.dataset;
    const favs = opts.favorites().slice();
    const i = favs.indexOf(id);
    let saved = null; // the save of a favorites change
    switch (b.id || action) {
      case 'k-export': exportNow(); return;
      case 'k-import': say(''); fileInput.click(); return;
      case 'k-check-update': checkUpdate(); return;
      default: break;
    }
    switch (action) {
      case 'remove':
        if (favs.length > 1) saved = opts.setFavorites(favs.filter((x) => x !== id));
        break;
      case 'add':
        if (i < 0) saved = opts.setFavorites([...favs, id]);
        break;
      case 'reset': confirmingReset = id; break;
      case 'reset-no': confirmingReset = null; break;
      case 'reset-yes':
        confirmingReset = null;
        Promise.resolve(opts.startOver(id)).then(prepareExport);
        break;
      case 'finished-hide':
      case 'finished-show':
        saved = opts.setHideFinished(action === 'finished-hide');
        break;
      case 'text-standard':
      case 'text-larger':
        saved = opts.setLargeText(action === 'text-larger');
        break;
      case 'dates-show':
      case 'dates-hide':
        saved = opts.setDates(action === 'dates-show');
        break;
      case 'moving-on':
      case 'moving-off':
        saved = opts.setMoving(action === 'moving-on');
        break;
      case 'update-now': updateNow(); return;
      case 'offline-delete': confirmingDelete = true; break;
      case 'offline-delete-no': confirmingDelete = false; break;
      case 'offline-delete-yes':
        confirmingDelete = false;
        opts.deleteSaved();
        break;
      case 'import-yes': importNow(); return;
      case 'import-no': pendingImport = null; say(''); return;
      default: return;
    }
    renderAll();
    if (saved) Promise.resolve(saved).then(prepareExport); // keep the backup current
  });
  fileInput.addEventListener('change', fileChosen);

  // ---- dragging a show to a new place ----

  /** Move the show at index `from` to index `to`, save, and redraw. */
  function moveShow(from, to) {
    const favs = opts.favorites().slice();
    if (to === from || from < 0 || to < 0 || to >= favs.length) return null;
    const [id] = favs.splice(from, 1);
    favs.splice(to, 0, id);
    const saved = opts.setFavorites(favs);
    renderAll();
    Promise.resolve(saved).then(prepareExport);
    return id;
  }

  const EDGE = 56; // px from the list's top or bottom where it scrolls by itself
  let drag = null;

  favList.addEventListener('pointerdown', (e) => {
    const grip = e.target.closest('.grip');
    if (!grip || drag || (e.button !== undefined && e.button !== 0)) return;
    e.preventDefault();
    const rows = [...favList.children];
    const li = grip.closest('li');
    const from = rows.indexOf(li);
    const boxes = rows.map((r) => { const b = r.getBoundingClientRect(); return { top: b.top, h: b.height }; });
    drag = { id: e.pointerId, grip, li, rows, from, to: from, boxes, startY: e.clientY, y: e.clientY,
      startScroll: scroller.scrollTop, raf: 0 };
    confirmingReset = null;
    grip.setPointerCapture(e.pointerId);
    li.classList.add('dragging');
    autoScroll();
  });

  function layout() {
    const d = drag;
    const dy = d.y - d.startY + (scroller.scrollTop - d.startScroll);
    const first = d.boxes[0];
    const last = d.boxes[d.boxes.length - 1];
    const me = d.boxes[d.from];
    // Keep the lifted show within the list.
    const minDy = first.top - me.top;
    const maxDy = last.top + last.h - (me.top + me.h);
    const cdy = Math.max(minDy, Math.min(maxDy, dy));
    d.li.style.transform = `translateY(${cdy}px)`;
    const center = me.top + me.h / 2 + cdy;
    let to = d.from;
    d.boxes.forEach((b, j) => {
      if (j > d.from && center >= b.top + b.h / 2) to = j;
      if (j < d.from && center <= b.top + b.h / 2 && to === d.from) to = j;
    });
    // Held against either end of the list: that end.
    if (cdy >= maxDy - 1 && maxDy > 0) to = d.boxes.length - 1;
    if (cdy <= minDy + 1 && minDy < 0) to = 0;
    d.boxes.forEach((b, j) => {
      if (j === d.from) return;
      let shift = 0;
      if (d.from < to && j > d.from && j <= to) shift = -me.h;
      if (to < d.from && j >= to && j < d.from) shift = me.h;
      d.rows[j].style.transform = shift ? `translateY(${shift}px)` : '';
    });
    d.to = to;
  }

  // Near the top or bottom of the visible list, scroll so a show can be
  // carried past what is on screen.
  function autoScroll() {
    if (!drag) return;
    const r = scroller.getBoundingClientRect();
    let v = 0;
    if (drag.y < r.top + EDGE) v = -Math.ceil((r.top + EDGE - drag.y) / 6);
    else if (drag.y > r.bottom - EDGE) v = Math.ceil((drag.y - (r.bottom - EDGE)) / 6);
    if (v) scroller.scrollTop += v;
    layout();
    drag.raf = requestAnimationFrame(autoScroll);
  }

  favList.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.y = e.clientY;
    e.preventDefault();
  });

  function endDrag(e, cancelled) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    cancelAnimationFrame(d.raf);
    d.li.classList.remove('dragging');
    d.rows.forEach((r) => { r.style.transform = ''; });
    if (cancelled || d.to === d.from) { renderAll(); return; }
    const id = moveShow(d.from, d.to);
    const g = id && favList.querySelector(`.grip[data-id="${CSS.escape(id)}"]`);
    if (g) g.focus({ preventScroll: true });
  }
  favList.addEventListener('pointerup', (e) => endDrag(e, false));
  favList.addEventListener('pointercancel', (e) => endDrag(e, true));
  favList.addEventListener('touchmove', (e) => { if (drag) e.preventDefault(); }, { passive: false });

  // Without dragging (keyboard, VoiceOver): arrow keys on the handle.
  favList.addEventListener('keydown', (e) => {
    const grip = e.target.closest('.grip');
    if (!grip || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const from = opts.favorites().indexOf(grip.dataset.id);
    const id = moveShow(from, from + (e.key === 'ArrowUp' ? -1 : 1));
    const g = id && favList.querySelector(`.grip[data-id="${CSS.escape(id)}"]`);
    if (g) g.focus({ preventScroll: true });
  });

  // ---- the guard: a red cover over a switch ----
  // Everything on the back stays locked until the cover is lifted and the
  // switch flicked up (an upward flick on each; Enter or Space for keys).
  // Turning the radio to its front locks it again.
  const FLICK_PX = 18;
  const guard = { open: false, on: false };
  const lockables = () => document.querySelectorAll('#back-scroll > .label-card');

  const art = createGuardArt($('guard-art'));

  function renderGuard(jump = false) {
    art.set(guard.open, guard.on, jump);
    $('guard').classList.toggle('cover-open', guard.open);
    $('guard').classList.toggle('switch-on', guard.on);
    for (const el of lockables()) el.inert = !guard.on;
    $('back-scroll').classList.toggle('locked', !guard.on);
    $('guard-cover').setAttribute('aria-label', guard.open ? 'Red cover, lifted' : 'Red cover, closed');
    $('guard-switch').setAttribute('aria-label', guard.on ? 'Settings switch, on' : 'Settings switch, off');
    $('guard-switch').disabled = !guard.open;
    $('guard-text').textContent = guard.on ? 'Settings enabled' : 'Settings disabled';
  }

  function guardMove(what, up) {
    if (what === 'cover') {
      if (up) guard.open = true;
      else { guard.open = false; guard.on = false; } // closing the cover pushes the switch down
    } else if (guard.open) {
      guard.on = up;
    }
    renderGuard();
  }

  function lockGuard() {
    guard.open = false;
    guard.on = false;
    renderGuard(true); // the radio has turned away: no need to watch it close
  }

  for (const what of ['cover', 'switch']) {
    const el = $(`guard-${what}`);
    let start = null;
    el.addEventListener('pointerdown', (e) => {
      start = { id: e.pointerId, y: e.clientY };
      try { el.setPointerCapture(e.pointerId); } catch {} // the flick may leave the switch
    });
    el.addEventListener('pointerup', (e) => {
      if (!start || start.id !== e.pointerId) return;
      const dy = e.clientY - start.y;
      start = null;
      if (dy <= -FLICK_PX) guardMove(what, true);
      else if (dy >= FLICK_PX) guardMove(what, false);
      // A tap does nothing: the switch is only for someone who knows it.
    });
    el.addEventListener('pointercancel', () => { start = null; });
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      guardMove(what, what === 'cover' ? !guard.open : !guard.on);
    });
  }
  lockGuard();

  return {
    /** The back has turned toward the listener. */
    open() {
      lockGuard();
      confirmingReset = null;
      pendingImport = null;
      say('');
      $('move-help').textContent = `Export saves your shows and places in a file named ${backupFileName()}. ` +
        'On the new phone, install the radio, then tap Import and choose that file.';
      $('update-help').textContent = `Version ${opts.version}. The radio is kept on this phone, so it opens without the internet.`;
      if (!checking) showUpdateResult(opts.updater.ready() ? 'ready' : '');
      renderAll();
      prepareExport();
    },
    /** The back has turned away. */
    close() {
      lockGuard();
      confirmingReset = null;
      confirmingDelete = false;
      pendingImport = null;
    },
    /** Saved programs changed. */
    refreshOffline() { if ($('dial-save')) renderOffline(); },
    /** Progress changed elsewhere: make the next export current. */
    refreshExport: prepareExport,
  };
}
