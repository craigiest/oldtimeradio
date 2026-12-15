// The static program lists in data/, built by tools/build-catalog.
// (Not named "catalog": some iPhone content blockers refuse such addresses.)

let showsPromise = null;
const episodeCache = new Map();

export function loadShows() {
  if (!showsPromise) {
    showsPromise = fetch('data/shows.json?v=30').then((r) => {
      if (!r.ok) throw new Error(`shows.json: HTTP ${r.status}`);
      return r.json();
    });
  }
  return showsPromise;
}

/** Episodes of one show, in broadcast order. Loaded once, when first needed. */
export function loadEpisodes(showId) {
  if (!episodeCache.has(showId)) {
    const p = fetch(`data/${encodeURIComponent(showId)}.json?v=30`)
      .then((r) => {
        if (!r.ok) throw new Error(`${showId}.json: HTTP ${r.status}`);
        return r.json();
      })
      .then((d) => d.episodes)
      .catch((e) => {
        episodeCache.delete(showId);
        throw e;
      });
    episodeCache.set(showId, p);
  }
  return episodeCache.get(showId);
}

export function audioUrl(ep) {
  return `https://archive.org/download/${encodeURIComponent(ep.identifier)}/${encodeURIComponent(ep.file)}`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

/** "1950-04-22" -> "April 22, 1950"; "1950-04" -> "April 1950"; "1939" -> "1939". */
export function formatDate(d) {
  if (!d) return '';
  const [y, m, day] = d.split('-');
  if (!m) return y;
  if (!day) return `${MONTHS[+m - 1]} ${y}`;
  return `${MONTHS[+m - 1]} ${+day}, ${y}`;
}

/** "1950-04-22" -> "04/22/50"; "1950-04" -> "04/50"; "1939" -> "1939" (a year alone stays whole). */
export function formatShortDate(d) {
  if (!d) return '';
  const [y, m, day] = d.split('-');
  if (!m) return y;
  if (!day) return `${m}/${y.slice(2)}`;
  return `${m}/${day}/${y.slice(2)}`;
}

/** Seconds -> "12:04" or "1:02:03". */
export function formatTime(s) {
  if (!isFinite(s) || s < 0) s = 0;
  s = Math.floor(s);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/**
 * Groups for the year dial: years for dated shows, ranges of 50 for numbered ones.
 * Returns [{ title, start, end }] where start..end index into episodes.
 */
export function groupEpisodes(episodes, groupBy) {
  const label = groupBy === 'number'
    ? (ep) => (ep.number == null ? 'Unnumbered' : rangeLabel(ep.number))
    : (ep) => (ep.date ? ep.date.slice(0, 4) : 'Undated');
  const groups = [];
  episodes.forEach((ep, i) => {
    const t = label(ep);
    const g = groups[groups.length - 1];
    if (g && g.title === t) g.end = i;
    else groups.push({ title: t, start: i, end: i });
  });
  return groups;
}

function rangeLabel(n) {
  const lo = Math.floor((Math.max(1, n) - 1) / 50) * 50 + 1;
  return `${lo}–${lo + 49}`;
}
