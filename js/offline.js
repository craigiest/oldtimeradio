// Saving programs for listening without the internet (SPEC section 5).
//
// - What to keep comes from the radio (plan()): for each show on the
//   radio, most recently used first, the next N episodes not yet started
//   (N from Settings; 0 saves none) and the episode in progress. Up to
//   500 MB in all.
// - Whole files, one at a time, only while the radio is open.
// - Kept in Cache Storage under saved/<episode key>; sw.js plays them back.
// - A copy is deleted once finished, or when its show is taken off the
//   radio, or to make room (500 MB) for one wanted more. Otherwise it is
//   kept, so moving around while offline never loses what is saved. The
//   program loaded in the player is never deleted.
// - Nothing is saved or deleted while Settings (the back) is showing,
//   except by Delete saved programs: changes made there (the number to
//   save, shows added or removed) take effect once the radio is turned to
//   its front. A download already under way is left to finish.
// - Any failure (no internet, storage full) stops quietly; streaming still
//   works, and the next try comes when something changes.

import { audioUrl } from './programs.js';
import { episodeKey } from './db.js';

export const AUDIO_CACHE = 'radio-audio';
export const MAX_BYTES = 500 * 1024 * 1024;
const START_DELAY_MS = 3000;

/**
 * opts:
 *   plan()          Promise of [{ ep, showId }], most wanted first
 *   enabled()       true when saving is on (the number is not 0)
 *   keepKey()       the episode loaded in the player (never deleted)
 *   done(key, show) true when a saved copy is no longer needed at all
 *                   (finished, or its show is off the radio)
 *   onChange()      the saved set changed (redraw marks)
 *   hold()          true while nothing may be saved or deleted (Settings showing)
 */
export function createOffline(opts) {
  const saved = new Map(); // episode key -> { size, show }
  let running = false;
  let again = false;
  let timer = 0;
  let current = null; // { key, controller } while downloading
  let trimNext = false; // the plan was made smaller: let go of what is outside it

  const usable = () => 'caches' in self && !!(navigator.serviceWorker && navigator.serviceWorker.controller);
  const urlFor = (key) => new URL(`saved/${encodeURIComponent(key)}`, document.baseURI).href;

  /** Read what is already saved. */
  async function init() {
    if (!('caches' in self)) return;
    try {
      const cache = await caches.open(AUDIO_CACHE);
      for (const req of await cache.keys()) {
        const res = await cache.match(req);
        const key = decodeURIComponent(new URL(req.url).pathname.split('/saved/')[1] || '');
        if (!key || !res) continue;
        saved.set(key, { size: Number(res.headers.get('X-Radio-Size')) || 0, show: res.headers.get('X-Radio-Show') || '' });
      }
    } catch (e) { /* storage unavailable: nothing saved */ }
    opts.onChange();
  }

  /** The player's address for a saved copy, or null to stream. */
  function sourceFor(ep) {
    const key = episodeKey(ep);
    return saved.has(key) && usable() ? urlFor(key) : null;
  }

  const isSaved = (ep) => saved.has(episodeKey(ep));

  function usedBytes() {
    let n = 0;
    for (const v of saved.values()) n += v.size;
    return n;
  }

  /** Fewer programs wanted now: delete the ones outside the plan at the next look. */
  function trim() {
    trimNext = true;
    schedule(500);
  }

  /** Something changed: look again in a few seconds. */
  function schedule(delay = START_DELAY_MS) {
    clearTimeout(timer);
    timer = setTimeout(run, delay);
  }

  async function remove(key) {
    try {
      const cache = await caches.open(AUDIO_CACHE);
      await cache.delete(urlFor(key));
    } catch (e) { /* ignore */ }
    saved.delete(key);
  }

  async function run() {
    if (running) { again = true; return; }
    running = true;
    try {
      do {
        again = false;
        await pass();
      } while (again);
    } finally {
      running = false;
    }
  }

  /** One look: delete what is not wanted, then save the most wanted missing file. */
  async function pass() {
    if (!usable()) return;
    if (!opts.enabled()) return;
    if (opts.hold && opts.hold()) return; // looked at again when the radio turns to its front
    let plan;
    try { plan = await opts.plan(); } catch (e) { return; }

    // Wanted: in plan order, until 500 MB.
    const wanted = [];
    let total = 0;
    for (const item of plan) {
      const size = item.ep.size || 0;
      if (total + size > MAX_BYTES) break;
      total += size;
      wanted.push(item);
    }
    const wantedKeys = new Set(wanted.map((w) => episodeKey(w.ep)));
    const keep = opts.keepKey();
    let changed = false;
    for (const [key, v] of [...saved]) {
      if (key !== keep && !wantedKeys.has(key) && (trimNext || opts.done(key, v.show))) { await remove(key); changed = true; }
    }
    trimNext = false;
    if (changed) opts.onChange();

    for (const item of wanted) {
      if (!opts.enabled()) return;
      const key = episodeKey(item.ep);
      if (saved.has(key)) continue;
      if (!navigator.onLine) return;
      // Make room: let go of copies no longer in the plan, oldest first.
      const size = item.ep.size || 0;
      for (const k of [...saved.keys()]) {
        if (usedBytes() + size <= MAX_BYTES) break;
        if (k !== keep && !wantedKeys.has(k)) { await remove(k); opts.onChange(); }
      }
      if (usedBytes() + size > MAX_BYTES) return;
      const pending = download(item.ep, item.showId);
      opts.onChange(); // "saving now"
      const ok = await pending;
      if (!ok) return; // try again when something changes
      opts.onChange();
      again = true; // the plan may have moved on meanwhile
      return;
    }
  }

  async function download(ep, showId) {
    const key = episodeKey(ep);
    const controller = new AbortController();
    current = { key, controller };
    try {
      const r = await fetch(audioUrl(ep), { mode: 'cors', signal: controller.signal });
      if (!r.ok) return false;
      const blob = await r.blob();
      if (ep.size && Math.abs(blob.size - ep.size) > 1024) return false; // cut short
      const cache = await caches.open(AUDIO_CACHE);
      await cache.put(urlFor(key), new Response(blob, {
        headers: {
          'Content-Type': 'audio/mpeg',
          'Content-Length': String(blob.size),
          'X-Radio-Size': String(blob.size),
          'X-Radio-Show': showId,
        },
      }));
      saved.set(key, { size: blob.size, show: showId });
      return true;
    } catch (e) {
      return false; // offline, aborted, or storage full: keep streaming
    } finally {
      current = null;
    }
  }

  /** Delete every saved copy (Settings). */
  async function deleteAll() {
    if (current) current.controller.abort();
    try { await caches.delete(AUDIO_CACHE); } catch (e) { /* ignore */ }
    saved.clear();
    opts.onChange();
  }

  /** Saving was switched off: stop the download in progress. */
  function stop() {
    clearTimeout(timer);
    if (current) current.controller.abort();
  }

  window.addEventListener('online', () => schedule(1000));

  return {
    init, schedule, trim, stop, deleteAll, sourceFor, isSaved,
    get count() { return saved.size; },
    get bytes() { return usedBytes(); },
    get busy() { return !!current; },
  };
}

