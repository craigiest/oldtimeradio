// Storage on this device only (IndexedDB).
//   progress: one record per episode, key "<identifier>/<file>":
//             { key, show, pos, dur, played, t }
//   state:    small settings, e.g. lastShow, favorites, last:<showId>

const DB_NAME = 'oldtimeradio';
const DB_VERSION = 1;
let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('progress')) {
        const s = db.createObjectStore('progress', { keyPath: 'key' });
        s.createIndex('show', 'show');
      }
      if (!db.objectStoreNames.contains('state')) db.createObjectStore('state');
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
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

export function episodeKey(ep) {
  return `${ep.identifier}/${ep.file}`;
}

/** All progress records for one show, as a Map keyed by episode key. */
export async function progressForShow(showId) {
  const s = await store('progress', 'readonly');
  const list = await req(s.index('show').getAll(showId));
  return new Map(list.map((r) => [r.key, r]));
}

export async function putProgress(rec) {
  const s = await store('progress', 'readwrite');
  return req(s.put(rec));
}

export async function deleteProgressForShow(showId) {
  const s = await store('progress', 'readwrite');
  const keys = await req(s.index('show').getAllKeys(showId));
  await Promise.all(keys.map((k) => req(s.delete(k))));
}

export async function getState(key, fallback = null) {
  const s = await store('state', 'readonly');
  const v = await req(s.get(key));
  return v === undefined ? fallback : v;
}

export async function setState(key, value) {
  const s = await store('state', 'readwrite');
  return req(s.put(value, key));
}

/** Ask the browser not to clear our data under storage pressure. */
export async function persist() {
  try {
    if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
  } catch (e) { /* not available */ }
  return false;
}
