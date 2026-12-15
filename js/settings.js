// Settings, on the back of the radio: favorite shows and their order,
// starting a show over, and moving to a new phone (export and import).
// No pop-ups: confirmations appear in place, with one sentence and buttons.

import { readEverything, replaceEverything } from './db.js';
import { makeBackup, backupFile, checkBackup } from './backup.js';

const REPEAT_TAP_MS = 600;

/**
 * opts:
 *   shows()            all shows in the program list, in catalog order
 *   favorites()        ids on the radio, in dial order
 *   setFavorites(ids)  change them (the radio updates its show dial)
 *   startOver(id)      erase one show's progress
 */
export function createSettings(opts) {
  const $ = (id) => document.getElementById(id);
  const favList = $('fav-list');
  const moreList = $('more-list');
  const resetList = $('reset-list');
  const msg = $('move-msg');
  const fileInput = $('import-file');

  let confirmingReset = null; // show id awaiting confirmation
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
    favs.forEach((id, i) => {
      const name = nameOf(id);
      favList.appendChild(row(name, [
        key('', 'up', id, { icon: 'up', aria: `Move ${name} up`, disabled: i === 0 }),
        key('', 'down', id, { icon: 'down', aria: `Move ${name} down`, disabled: i === favs.length - 1 }),
        key('Remove', 'remove', id, { aria: `Remove ${name}`, disabled: favs.length === 1 }),
      ]));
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
      h.textContent = g;
      moreList.appendChild(h);
      const ul = document.createElement('ul');
      ul.className = 'rows';
      for (const s of rest.filter((x) => x.genre === g)) {
        ul.appendChild(row(s.name, [key('Add', 'add', s.id, { aria: `Add ${s.name}` })]));
      }
      moreList.appendChild(ul);
    }
  }

  function renderReset() {
    resetList.textContent = '';
    for (const id of opts.favorites()) {
      const name = nameOf(id);
      if (confirmingReset === id) {
        resetList.appendChild(row(name, [
          key('Start over', 'reset-yes', id, { aria: `Yes, start ${name} over` }),
          key('Keep', 'reset-no', id),
        ], `Mark every ${name} episode as not played?`));
      } else {
        resetList.appendChild(row(name, [key('Start over', 'reset', id, { aria: `Start ${name} over` })]));
      }
    }
  }

  function renderAll() {
    renderFavorites();
    renderMore();
    renderReset();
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
      default: break;
    }
    switch (action) {
      case 'up':
        if (i > 0) { [favs[i - 1], favs[i]] = [favs[i], favs[i - 1]]; saved = opts.setFavorites(favs); }
        break;
      case 'down':
        if (i >= 0 && i < favs.length - 1) { [favs[i + 1], favs[i]] = [favs[i], favs[i + 1]]; saved = opts.setFavorites(favs); }
        break;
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
      case 'import-yes': importNow(); return;
      case 'import-no': pendingImport = null; say(''); return;
      default: return;
    }
    renderAll();
    focusAfter(action, id);
    if (saved) Promise.resolve(saved).then(prepareExport); // keep the backup current
  });
  fileInput.addEventListener('change', fileChosen);

  // Keep VoiceOver (and the eye) on the show that just moved.
  function focusAfter(action, id) {
    if (action !== 'up' && action !== 'down') return;
    const b = favList.querySelector(`button[data-action="${action}"][data-id="${CSS.escape(id)}"]`);
    if (b && !b.disabled) b.focus({ preventScroll: true });
  }

  return {
    /** The back has turned toward the listener. */
    open() {
      confirmingReset = null;
      pendingImport = null;
      say('');
      renderAll();
      prepareExport();
    },
    /** The back has turned away. */
    close() {
      confirmingReset = null;
      pendingImport = null;
    },
    /** Progress changed elsewhere: make the next export current. */
    refreshExport: prepareExport,
  };
}
