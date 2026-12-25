// Backup files for moving to a new phone: radio-backup-YYYY-MM-DD.json.
// Holds favorites, their order, the last show and episode, and every
// episode's position and played state. No audio.

export const BACKUP_SCHEMA = 1;
const APP = 'oldtimeradio';

/** The backup object for what is stored now. */
export function makeBackup({ progress, state }) {
  return {
    app: APP,
    schemaVersion: BACKUP_SCHEMA,
    exported: new Date().toISOString(),
    state,
    progress,
  };
}

export function backupFileName(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `radio-backup-${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}.json`;
}

/** A File (JSON) for the share sheet or a download. */
export function backupFile(backup) {
  const name = backupFileName();
  const blob = new Blob([JSON.stringify(backup, null, 1)], { type: 'application/json' });
  try {
    return new File([blob], name, { type: 'application/json' });
  } catch (e) {
    blob.name = name; // very old browsers have no File constructor
    return blob;
  }
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && isFinite(v) && v >= 0;

/**
 * Check a parsed backup. Returns { progress, state, summary } ready for
 * replaceEverything, or throws an Error whose message is one plain sentence.
 * knownShows: ids in the current program list.
 */
export function checkBackup(data, knownShows) {
  const bad = new Error('This file is not a radio backup.');
  if (!isObj(data) || data.app !== APP || !Number.isInteger(data.schemaVersion)) throw bad;
  if (data.schemaVersion > BACKUP_SCHEMA) throw new Error('This backup is from a newer version of the radio.');
  if (!isObj(data.state) || !Array.isArray(data.progress)) throw bad;

  const progress = [];
  for (const r of data.progress) {
    if (!isObj(r) || typeof r.key !== 'string' || !r.key.includes('/') || typeof r.show !== 'string') throw bad;
    if (!isNum(r.pos) || !isNum(r.dur) || typeof r.played !== 'boolean') throw bad;
    progress.push({ key: r.key, show: r.show, pos: r.pos, dur: r.dur, played: r.played, t: isNum(r.t) ? r.t : 0 });
  }

  const known = new Set(knownShows);
  const s = data.state;
  const state = {};
  if (s.favorites !== undefined) {
    if (!Array.isArray(s.favorites) || !s.favorites.every((x) => typeof x === 'string')) throw bad;
    const favs = s.favorites.filter((id) => known.has(id));
    if (!favs.length) throw new Error('This backup has none of the shows this radio knows.');
    state.favorites = favs;
  }
  if (typeof s.lastShow === 'string' && known.has(s.lastShow)) state.lastShow = s.lastShow;
  if (isObj(s.lastEpisode)) {
    state.lastEpisode = {};
    for (const [k, v] of Object.entries(s.lastEpisode)) if (typeof v === 'string') state.lastEpisode[k] = v;
  }

  const played = progress.filter((r) => r.played).length;
  if (typeof s.hideFinished === 'boolean') state.hideFinished = s.hideFinished;
  if (Number.isInteger(s.keepFinished) && s.keepFinished >= 0 && s.keepFinished <= 10) state.keepFinished = s.keepFinished;
  else if (typeof s.hideFinished === 'boolean') state.keepFinished = s.hideFinished ? 1 : 0; // older backups
  if (Number.isInteger(s.autoplay) && s.autoplay >= 0 && s.autoplay <= 10) state.autoplay = s.autoplay;
  if (typeof s.moving === 'boolean') state.moving = s.moving;
  if (typeof s.largeText === 'boolean') state.largeText = s.largeText;
  if (typeof s.dates === 'boolean') state.dates = s.dates;
  if ([0, 1, 2, 3, 4].includes(s.savePerShow)) state.savePerShow = s.savePerShow;
  else if (s.offlineOn === false) state.savePerShow = 0; // backup from an older version
  else if ([0, 1, 2, 3].includes(s.saveAhead)) state.savePerShow = Math.max(1, s.saveAhead);
  return { progress, state, summary: { episodes: progress.length, played } };
}
