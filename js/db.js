// Storage on this device only (IndexedDB).
//   progress: one record per episode, key "<identifier>/<file>":
//             { key, show, pos, dur, played, t }
//   state:    small settings, e.g. lastShow, favorites, last:<showId>

const DB_NAME = 'oldtimeradio';
const DB_VERSION = 1;
let dbPromise = null;

const OPEN_TIMEOUT_MS = 4000;
export let lastDbError = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    // Safari can leave an open request unanswered; give up rather than hang.
    const timer = setTimeout(() => reject(new Error('database did not open')), OPEN_TIMEOUT_MS);
    let r;
    try {
      r = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (e) {
      clearTimeout(timer);
      reject(e);
      return;
    }
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('progress')) {
        const s = db.createObjectStore('progress', { keyPath: 'key' });
        s.createIndex('show', 'show');
      }
      if (!db.objectStoreNames.contains('state')) db.createObjectStore('state');
    };
    r.onsuccess = () => { clearTimeout(timer); resolve(r.result); };
    r.onerror = () => { clearTimeout(timer); reject(r.error); };
    r.onblocked = () => { clearTimeout(timer); reject(new Error('database blocked')); };
  }).catch((e) => {
    lastDbError = e;
    throw e; // stays rejected: no saving this session, but no more waiting

  });
  return dbPromise;
}

function req(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function store(name, mode) {
  const db = await open();
  return db.transaction(name, mode).objectStore(name);
}

/** Resolves when storage works; rejects with the reason when it does not. */
export function checkStorage() {
  return open();
}

export function episodeKey(ep) {
  return `${ep.identifier}/${ep.file}`;
}

/** All progress records for one show, as a Map keyed by episode key. */
export async function progressForShow(showId) {
  try {
    const s = await store('progress', 'readonly');
    const list = await req(s.index('show').getAll(showId));
    return new Map(list.map((r) => [r.key, r]));
  } catch (e) {
    lastDbError = e;
    return new Map();
  }
}

export async function putProgress(rec) {
  try {
    const s = await store('progress', 'readwrite');
    return await req(s.put(rec));
  } catch (e) {
    lastDbError = e;
    if (window.__showDebug) window.__showDebug(`Save failed: ${e.message || e.name || e}`);
    return undefined;
  }
}

export async function deleteProgressForShow(showId) {
  const s = await store('progress', 'readwrite');
  const keys = await req(s.index('show').getAllKeys(showId));
  await Promise.all(keys.map((k) => req(s.delete(k))));
}

export async function getState(key, fallback = null) {
  try {
    const s = await store('state', 'readonly');
    const v = await req(s.get(key));
    return v === undefined ? fallback : v;
  } catch (e) {
    lastDbError = e;
    return fallback;
  }
}

export async function setState(key, value) {
  try {
    const s = await store('state', 'readwrite');
    return await req(s.put(value, key));
  } catch (e) {
    lastDbError = e;
    if (window.__showDebug) window.__showDebug(`Save failed: ${e.message || e.name || e}`);
    return undefined;
  }
}

/** Ask the browser not to clear our data under storage pressure. */
export async function persist() {
  try {
    if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
  } catch (e) { /* not available */ }
  return false;
}

// ---- backups (Settings: move to a new phone) ----

/** Every progress record and every state value, for a backup file. */
export async function readEverything() {
  const db = await open();
  const tx = db.transaction(['progress', 'state'], 'readonly');
  const progress = await req(tx.objectStore('progress').getAll());
  const st = tx.objectStore('state');
  const [keys, values] = await Promise.all([req(st.getAllKeys()), req(st.getAll())]);
  const state = {};
  keys.forEach((k, i) => { state[k] = values[i]; });
  return { progress, state };
}

/** Replace all progress and state in one transaction: all or nothing. */
export async function replaceEverything({ progress, state }) {
  const db = await open();
  const tx = db.transaction(['progress', 'state'], 'readwrite');
  const ps = tx.objectStore('progress');
  const ss = tx.objectStore('state');
  ps.clear();
  ss.clear();
  for (const r of progress) ps.put(r);
  for (const [k, v] of Object.entries(state)) ss.put(v, k);
  await new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('import aborted'));
  });
}
