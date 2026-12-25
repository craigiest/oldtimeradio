// Old Time Radio: one radio face (tuning scale, show/year/episode dials, keys);
// Settings on its back.

import { createDial } from './dial.js';
import { loadShows, loadEpisodes, groupEpisodes, formatDate, formatShortDate, formatTime } from './programs.js';
import { episodeKey, progressForShow, deleteProgressForShow, getState, setState, persist, checkStorage } from './db.js';
import { createSettings } from './settings.js';
import { createPlayer } from './player.js';
import { createUpdater } from './update.js';
import { createOffline } from './offline.js';

(window.__stages = window.__stages || []).push('code loaded');
const $ = (id) => document.getElementById(id);
const REPEAT_TAP_MS = 600;
const RETURN_NEEDLE_S = 20; // seconds of playback the "return" needle stays

// ------------------------------------------------------------------ state

const app = {
  catalog: null, // shows.json
  byId: new Map(), // show id -> show
  favorites: [], // show objects in dial order
  showIndex: 0,
  allEpisodes: [], // of the selected show
  episodes: [], // the ones on the episode dial (finished ones left out when hidden)
  keepFinished: 1, // finished episodes left on the episode dial per show (0: all shown)
  autoplay: 0, // programs played by themselves after one ends (0: stop)
  moving: true, // the needle drags and the ±30 keys show
  largeText: false, // the dial windows' text a quarter larger
  dates: true, // air dates on the episode dial
  savePerShow: 1, // episodes not yet started saved for each show (0: none)
  keepKey: null, // the loaded episode stays on the dial when it finishes, until the dial moves on
  groups: [], // year (or number range) groups of the selected show
  progress: new Map(), // showId -> Map(episodeKey -> record)
  lastEpisode: {}, // showId -> episodeKey
  token: 0, // guards against out-of-order show loads
};

const currentShow = () => app.favorites[app.showIndex];
const showProgress = (id) => {
  if (!app.progress.has(id)) app.progress.set(id, new Map());
  return app.progress.get(id);
};
const recOf = (ep, showId = currentShow().id) => showProgress(showId).get(episodeKey(ep)) || null;
const isPlayed = (ep) => { const r = recOf(ep); return !!(r && r.played); };

// ------------------------------------------------------------------ player

const KEEP_CHOICES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 0]; // Finished episodes (Settings); 0: All
const hiding = () => app.keepFinished > 0;
const AUTOPLAY_CHOICES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]; // Keep playing (Settings)

let lastStatus = 'idle';
const player = createPlayer({
  audio: $('audio'),
  onState: (st) => {
    const ended = st.status === 'finished' && lastStatus !== 'finished';
    const pausedAtEnd = st.status === 'paused' && lastStatus !== 'paused' && player.inFinishWindow();
    if (st.status === 'paused' && !autoStarting) autoLeft = app.autoplay; // the listener took over
    if (st.status === 'playing' || st.status === 'error') autoStarting = false;
    if (ended && autoLeft > 0) autoContinue();
    else if (ended || pausedAtEnd) scheduleAdvance();
    lastStatus = st.status;
    render();
  },
  sourceFor: (ep) => offline.sourceFor(ep),
  canSeek: () => app.moving,
  onProgress: (rec, important) => {
    showProgress(rec.show).set(rec.key, rec);
    if (rec.played) offline.schedule(); // a finished copy can go, the next one come
    if (currentShow() && rec.show === currentShow().id) {
      // Every save (each 5 seconds while playing): the fill behind the
      // title grows. Years change only when an episode becomes played.
      epDial.refresh();
      if (important || rec.played) yearDial.refresh();
      render();
    }
  },
});

// ------------------------------------------------------------------ dials

const showDial = createDial($('dial-show'), $('wheel-show'), {
  onBlocked: () => showBlocked(),
  onChange: (i) => selectShow(i, true),
});

const yearDial = createDial($('dial-year'), $('wheel-year'), {
  render: (n, g) => {
    if (groupDone(g)) {
      n.classList.add('done');
      n.appendChild(checkMark());
      n.setAttribute('aria-label', `${g.title}, all played`);
    }
    const t = document.createElement('div');
    t.className = 'dial-title';
    t.textContent = g.title;
    n.appendChild(t);
  },
  isSkipped: (i) => !hiding() && groupDone(app.groups[i]),
  onBlocked: () => showBlocked(),
  onChange: (i) => {
    const g = app.groups[i];
    epDial.set(resumeIndexIn(g.start, g.end), true);
    render();
  },
});

// With finished episodes hidden and all of a show's episodes finished, the
// episode dial ends in this note, below the episode finished last.
const ALL_DONE = { note: 'Every episode is finished. Settings can show them.' };

const epDial = createDial($('dial-ep'), $('wheel-ep'), {
  render: (n, ep) => {
    if (ep === ALL_DONE) {
      n.classList.add('dial-note');
      n.textContent = ep.note;
      return;
    }
    const r = recOf(ep);
    const t = document.createElement('div');
    t.className = 'dial-title';
    t.textContent = ep.title;
    const s = document.createElement('div');
    s.className = 'dial-date';
    if (app.dates) s.textContent = formatShortDate(ep.date);
    const saved = offline.isSaved(ep);
    const when = app.dates ? `, ${formatDate(ep.date)}` : '';
    if (saved) {
      const m = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      m.setAttribute('class', 'saved-mark');
      m.setAttribute('viewBox', '0 0 24 24');
      m.setAttribute('aria-hidden', 'true');
      const u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
      u.setAttribute('href', '#i-saved');
      m.appendChild(u);
      s.prepend(m);
    }
    if (r && r.played) {
      n.classList.add('played');
      n.appendChild(checkMark());
      n.setAttribute('aria-label', `${ep.title}${when}, played${saved ? ', saved' : ''}`);
    } else {
      n.setAttribute('aria-label', `${ep.title}${when}${saved ? ', saved' : ''}`);
    }
    n.appendChild(t);
    if (r && !r.played && r.pos > 5) {
      const d = r.dur || ep.duration || 0;
      const pct = d ? Math.min(100, Math.round((100 * r.pos) / d)) : 0;
      n.classList.add('partial');
      n.style.setProperty('--heard-pct', `${pct}%`);
    }
    if (app.dates || saved) n.appendChild(s);
  },
  onChange: (i) => {
    yearDial.set(groupIndexOf(i), true);
    render();
  },
  onSelect: () => playPressed(),
  onBlocked: () => showBlocked(),
});

function checkMark() {
  const c = document.createElement('span');
  c.className = 'check';
  c.textContent = '✓';
  c.setAttribute('aria-hidden', 'true');
  return c;
}

function groupDone(g) {
  if (!g) return false;
  for (let i = g.start; i <= g.end; i++) if (!isPlayed(app.episodes[i])) return false;
  return true;
}

function groupIndexOf(epIndex) {
  if (epIndex >= app.episodes.length) return Math.max(0, app.groups.length - 1); // the note
  return Math.max(0, app.groups.findIndex((g) => epIndex >= g.start && epIndex <= g.end));
}

/** Episode in progress in start..end, else first unplayed, else start. */
function resumeIndexIn(start, end) {
  let best = -1;
  let bestT = -1;
  for (let i = start; i <= end; i++) {
    const r = recOf(app.episodes[i]);
    if (r && !r.played && r.pos > 5 && r.t > bestT) { best = i; bestT = r.t; }
  }
  if (best >= 0) return best;
  for (let i = start; i <= end; i++) if (!isPlayed(app.episodes[i])) return i;
  return start;
}

/** Where a show opens: its last episode if unfinished, else the next unplayed one. */
function resumeIndexForShow(showId) {
  const eps = app.allEpisodes;
  const lastKey = app.lastEpisode[showId];
  const last = lastKey ? eps.findIndex((e) => episodeKey(e) === lastKey) : -1;
  if (last >= 0) {
    if (!isPlayed(eps[last])) return indexOnDial(eps[last]);
    for (let i = last + 1; i < eps.length; i++) if (!isPlayed(eps[i])) return indexOnDial(eps[i]);
  }
  return resumeIndexIn(0, app.episodes.length - 1);
}

/** Where `ep` is on the episode dial; if it is not there, the next one that is. */
function indexOnDial(ep) {
  const k = episodeKey(ep);
  const i = app.episodes.findIndex((e) => episodeKey(e) === k);
  if (i >= 0) return i;
  const all = app.allEpisodes.findIndex((e) => episodeKey(e) === k);
  for (let j = all + 1; j < app.allEpisodes.length; j++) {
    const at = app.episodes.indexOf(app.allEpisodes[j]);
    if (at >= 0) return at;
  }
  return Math.max(0, app.episodes.length - 1);
}

/** The show's n most recently finished episodes (keys), by the time each record last changed. */
function lastFinishedKeys(n) {
  const done = [];
  for (const ep of app.allEpisodes) {
    const r = recOf(ep);
    if (r && r.played) done.push([r.t || 0, episodeKey(ep)]);
  }
  done.sort((a, b) => b[0] - a[0]);
  return new Set(done.slice(0, n).map((d) => d[1]));
}

/**
 * The episodes for the dial: all of them, or only unfinished ones plus the
 * loaded one and the show's most recently finished ones (as many as Settings
 * keeps; the oldest goes when another episode of the show is finished).
 */
function dialFilter() {
  if (!hiding()) return () => true;
  const last = lastFinishedKeys(app.keepFinished);
  return (ep) => !isPlayed(ep) || episodeKey(ep) === app.keepKey || last.has(episodeKey(ep));
}

/** Fill the year and episode dials again, keeping `centerEp` (or the next one) centered. */
function rebuildDials(centerEp) {
  app.episodes = app.allEpisodes.filter(dialFilter());
  app.groups = groupEpisodes(app.episodes, currentShow().groupBy);
  const allDone = hiding() && app.allEpisodes.length > 0 && app.allEpisodes.every(isPlayed);
  const at = allDone && !centerEp ? app.episodes.length
    : centerEp ? indexOnDial(centerEp) : resumeIndexForShow(currentShow().id);
  epDial.setItems(allDone ? [...app.episodes, ALL_DONE] : app.episodes, at);
  yearDial.setItems(app.groups, groupIndexOf(at));
}

async function selectShow(i, byUser) {
  app.showIndex = i;
  const show = currentShow();
  const token = ++app.token;
  if (byUser) setState('lastShow', show.id);
  app.allEpisodes = [];
  app.episodes = [];
  app.groups = [];
  epDial.setItems([]);
  yearDial.setItems([]);
  setDialMessage('dial-ep', 'Loading…');
  try {
    const [eps, prog] = await Promise.all([loadEpisodes(show.id), progressForShow(show.id)]);
    if (token !== app.token) return;
    // Keep records the player has in memory (newer than the database).
    const mem = showProgress(show.id);
    for (const [k, r] of prog) if (!mem.has(k) || mem.get(k).t < r.t) mem.set(k, r);
    app.allEpisodes = eps;
    setDialMessage('dial-ep', '');
    rebuildDials(null);
  } catch (e) {
    if (token !== app.token) return;
    setDialMessage('dial-ep', 'This show will not load. Check the internet.');
  }
  render();
}

function setDialMessage(id, text) {
  const el = $(id);
  let m = el.querySelector('.dial-empty');
  if (!text) { if (m) m.remove(); return; }
  if (!m) { m = document.createElement('div'); m.className = 'dial-empty'; el.appendChild(m); }
  m.textContent = text;
}

// ------------------------------------------------------------------ actions

function centeredEpisode() {
  return app.episodes[epDial.index] || null;
}

function isCurrent(ep) {
  return !!(ep && player.episode && episodeKey(ep) === episodeKey(player.episode));
}

/** Play key: play the centered episode, or pause/resume/retry it if it is the one loaded. */
function playPressed() {
  const ep = centeredEpisode();
  if (!ep) return;
  autoLeft = app.autoplay;
  if (isCurrent(ep)) {
    if (player.status === 'finished') { playNext(); return; }
    if (player.status === 'error') { player.play(player.episode, player.show, player.record); return; }
    player.toggle();
    return;
  }
  startEpisode(ep, currentShow());
}

function startEpisode(ep, show) {
  app.keepKey = episodeKey(ep);
  offline.schedule();
  player.play(ep, { id: show.id, name: show.name }, recOf(ep, show.id));
  app.lastEpisode[show.id] = episodeKey(ep);
  setState('lastEpisode', app.lastEpisode);
  setState('lastShow', show.id);
  clearReturnNeedle();
  render();
}

/** After an episode finishes: Play starts the next one, and the dials follow. */
function playNext() {
  const ep = player.episode;
  if (!ep || !currentShow()) return false;
  const show = app.favorites.find((s) => s.id === player.show.id) || currentShow();
  const i = app.episodes.findIndex((e) => episodeKey(e) === episodeKey(ep));
  const next = i >= 0 ? app.episodes[i + 1] : null;
  if (!next) return false;
  if (show.id === currentShow().id) {
    epDial.set(i + 1);
    yearDial.set(groupIndexOf(i + 1));
  }
  startEpisode(next, show);
  return true;
}

/**
 * An episode played to the end, or paused in its last 30 seconds:
 * "Finished" shows for two seconds (Play still resumes a paused one), then
 * the dials move on to the next episode (nothing starts playing). After
 * the last episode of a show they stay, showing "Finished".
 */
const ADVANCE_AFTER_MS = 2000;
let advanceTimer = 0;

function scheduleAdvance() {
  clearTimeout(advanceTimer);
  const ep = player.episode;
  advanceTimer = setTimeout(() => {
    const done = player.status === 'finished' || (player.status === 'paused' && player.inFinishWindow());
    if (!done || player.episode !== ep) return;
    const cur = centeredEpisode();
    if (!cur || episodeKey(cur) !== episodeKey(ep)) return; // the dials were moved meanwhile
    const all = app.allEpisodes;
    const i = all.findIndex((e) => episodeKey(e) === episodeKey(ep));
    let next = null;
    for (let j = i + 1; j < all.length && !next; j++) if (!hiding() || !isPlayed(all[j])) next = all[j];
    if (!next) return; // last episode: stay on it
    app.keepKey = null;
    if (hiding()) {
      rebuildDials(next);
    } else {
      const at = indexOnDial(next);
      epDial.set(at, true);
      yearDial.set(groupIndexOf(at), true);
    }
    render();
  }, ADVANCE_AFTER_MS);
}

/**
 * Keep playing (Settings, off by default): when a program plays to its end,
 * the next one starts by itself, up to `app.autoplay` programs after the
 * one the listener started; then the radio stops as usual. With the screen
 * on, "Finished" shows for two seconds first; with the screen off or the
 * app in the background, the next one starts at once.
 */
let autoLeft = 0;
let autoStarting = false;

function autoContinue() {
  clearTimeout(advanceTimer);
  const ep = player.episode;
  const go = () => {
    if (player.status !== 'finished' || player.episode !== ep) return;
    const cur = centeredEpisode();
    if (!document.hidden && (!cur || episodeKey(cur) !== episodeKey(ep))) return; // the dials were moved
    autoStarting = true;
    if (playNext()) autoLeft -= 1;
    else { autoStarting = false; scheduleAdvance(); } // the show's last episode: stop as usual
  };
  if (document.hidden) go();
  else advanceTimer = setTimeout(go, ADVANCE_AFTER_MS);
}

/** A finger on a locked dial: say why for two seconds, in red. */
const BLOCKED_MS = 2000;
let blockedUntil = 0;
let blockedTimer = 0;

function showBlocked() {
  blockedUntil = performance.now() + BLOCKED_MS;
  clearTimeout(blockedTimer);
  blockedTimer = setTimeout(render, BLOCKED_MS + 20);
  render();
}

// ------------------------------------------------------------------ the radio face

function setIcon(btn, icon, label) {
  btn.querySelector('use').setAttribute('href', `#i-${icon}`);
  btn.setAttribute('aria-label', label);
}

/**
 * The tuning scale and keys always refer to the episode centered in the
 * episode window. If that is the loaded one, they show it live; otherwise
 * they show its saved place.
 */
function subject() {
  const ep = centeredEpisode();
  if (!ep) return null;
  if (isCurrent(ep)) {
    return { ep, live: true, time: player.currentTime(), duration: player.duration() };
  }
  const r = recOf(ep);
  const duration = (r && r.dur) || ep.duration || 0;
  return { ep, live: false, rec: r, time: r && !r.played ? r.pos : 0, duration };
}

const ERRORS = {
  offline: 'No internet. Choose a program with the saved mark.',
  failed: 'This program will not load. Press Play to try again.',
};

let scaleKey = '';

/**
 * While a program plays (or is loading), the dials show it and cannot be
 * turned. If they were moved while it was paused, they come back to it.
 */
let dialsLocked = false;
let syncing = false;

async function showPlaying() {
  const ep = player.episode;
  if (!ep || !player.show || syncing) return;
  const si = app.favorites.findIndex((s) => s.id === player.show.id);
  if (si < 0) return; // its show was taken off the radio
  syncing = true;
  try {
    if (si !== app.showIndex) {
      showDial.set(si, true);
      await selectShow(si, false);
    }
    const i = app.episodes.findIndex((e) => episodeKey(e) === episodeKey(ep));
    if (i >= 0 && i !== epDial.index) {
      epDial.set(i, true);
      yearDial.set(groupIndexOf(i), true);
    }
  } finally {
    syncing = false;
  }
  render();
}

function lockDials() {
  const on = player.status === 'playing' || player.status === 'loading';
  if (on === dialsLocked) return;
  if (!on) blockedUntil = 0;
  dialsLocked = on;
  for (const d of [showDial, yearDial, epDial]) d.setLocked(on);
  if (on) showPlaying();
}

function render() {
  lockDials();
  const s = subject();
  const live = !!(s && s.live);
  const st = live ? player.status : 'idle';
  const playing = st === 'playing' || st === 'loading';
  setIcon($('k-play'), playing ? 'pause' : 'play', playing ? 'Pause' : 'Play');
  $('k-play').disabled = !s;
  $('k-back').disabled = !live;
  $('k-fwd').disabled = !live;
  $('keybed').classList.toggle('play-only', !app.moving);

  let status = '';
  if (live) {
    status = { loading: 'Loading…', playing: 'Playing', paused: 'Paused', finished: 'Finished' }[st] || '';
    if (st === 'paused' && player.inFinishWindow()) status = 'Finished';
  } else if (s && s.rec && s.rec.played) status = 'Played';
  const blocked = dialsLocked && performance.now() < blockedUntil;
  if (blocked) status = 'Pause to change';
  $('t-status').textContent = status;
  $('t-status').classList.toggle('warn', blocked);

  const msg = $('tuner-msg');
  msg.hidden = !(live && st === 'error');
  if (!msg.hidden) msg.textContent = ERRORS[player.error] || ERRORS.failed;

  const key = s ? `${episodeKey(s.ep)}|${Math.round(s.duration)}` : '';
  if (key !== scaleKey) { scaleKey = key; drawScale(); }
  if (live) trackReturnNeedle(st);
  else if (returnTo) clearReturnNeedle();
  if (!scrub) placeNeedle(s ? s.time : 0);
  const t = s ? s.time : 0;
  const d = s ? s.duration : 0;
  $('t-elapsed').textContent = s ? formatTime(t) : '';
  $('t-left').textContent = s && d ? `${formatTime(Math.max(0, d - t))} left` : '';
}

// ------------------------------------------------------------------ tuning scale

const tuner = $('tuner');
const scaleEl = $('scale');
const needle = $('needle');
const ghost = $('ghost');
const readout = $('readout');
const NEEDLE_GRAB_PX = 32;
let scrub = null;
let returnTo = null; // { time, playedSince }

const scaleDuration = () => { const s = subject(); return s ? s.duration : 0; };

function scaleBox() {
  const r = scaleEl.getBoundingClientRect();
  return { left: r.left, width: r.width, offset: r.left - tuner.getBoundingClientRect().left };
}

function drawScale() {
  const d = scaleDuration();
  scaleEl.textContent = '';
  if (!d) return;
  const mins = d / 60;
  // About 8 numbers at most; long broadcasts (ball games) count in hours.
  let labelEvery = mins <= 45 ? 5 : mins <= 90 ? 10 : mins <= 120 ? 15 : mins <= 240 ? 30 : 60;
  // Larger numbers need more room: space them out if they would crowd.
  if (app.largeText) {
    const steps = [5, 10, 15, 30, 60];
    const w = scaleEl.clientWidth || 300;
    while (labelEvery < 60 && (w * labelEvery) / mins < 40) labelEvery = steps[steps.indexOf(labelEvery) + 1];
  }
  const tickEvery = labelEvery > 10 ? 5 : 1;
  for (let m = 0; m <= mins; m += tickEvery) {
    const x = (100 * m * 60) / d;
    const t = document.createElement('div');
    t.className = m % labelEvery === 0 ? 'tick major' : 'tick';
    t.style.left = `${x}%`;
    scaleEl.appendChild(t);
    if (m % labelEvery === 0 && m > 0 && (mins - m) > 2) {
      const l = document.createElement('div');
      l.className = 'tick-label';
      l.style.left = `${x}%`;
      l.textContent = m < 60 ? String(m) : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
      scaleEl.appendChild(l);
    }
  }
}

function xForTime(t) {
  const d = scaleDuration();
  const b = scaleBox();
  return b.offset + (d ? (Math.max(0, Math.min(d, t)) / d) * b.width : 0);
}

function timeForClientX(x) {
  const d = scaleDuration();
  const b = scaleBox();
  return d ? Math.max(0, Math.min(1, (x - b.left) / b.width)) * d : 0;
}

function placeNeedle(t) {
  needle.style.left = `${xForTime(t)}px`;
  if (returnTo) ghost.style.left = `${xForTime(returnTo.time)}px`;
}

function clearReturnNeedle() {
  returnTo = null;
  ghost.hidden = true;
}

let lastTrackT = null;
function trackReturnNeedle(st) {
  const t = player.currentTime();
  if (returnTo && st === 'playing' && lastTrackT != null) {
    const dt = t - lastTrackT;
    if (dt > 0 && dt < 2) returnTo.playedSince += dt;
    if (returnTo.playedSince >= RETURN_NEEDLE_S) clearReturnNeedle();
  }
  lastTrackT = t;
}

// The needle can be dragged only for the episode that is loaded.
tuner.addEventListener('pointerdown', (ev) => {
  if (!app.moving) return; // moving within a program turned off in Settings
  const s = subject();
  if (!s || !s.live || !s.duration) return;
  const x = ev.clientX - tuner.getBoundingClientRect().left;
  const nearNeedle = Math.abs(x - xForTime(player.currentTime())) <= NEEDLE_GRAB_PX;
  const nearGhost = returnTo && Math.abs(x - xForTime(returnTo.time)) <= 28;
  if (!nearNeedle && !nearGhost) return;
  scrub = { id: ev.pointerId, startX: ev.clientX, moved: false, nearNeedle, nearGhost, from: player.currentTime() };
  tuner.setPointerCapture(ev.pointerId);
  ev.preventDefault();
});

tuner.addEventListener('pointermove', (ev) => {
  if (!scrub || ev.pointerId !== scrub.id) return;
  if (!scrub.moved && Math.abs(ev.clientX - scrub.startX) < 10) return;
  if (!scrub.nearNeedle) return; // only the live needle drags
  scrub.moved = true;
  const t = timeForClientX(ev.clientX);
  scrub.t = t;
  needle.style.left = `${xForTime(t)}px`;
  readout.hidden = false;
  readout.textContent = formatTime(t);
  readout.style.left = `${Math.max(70, Math.min(tuner.clientWidth - 70, xForTime(t)))}px`;
  ev.preventDefault();
});

function endScrub(ev, cancelled) {
  if (!scrub || ev.pointerId !== scrub.id) return;
  const s = scrub;
  scrub = null;
  readout.hidden = true;
  if (cancelled) { placeNeedle(player.currentTime()); return; }
  if (!s.moved) {
    if (s.nearGhost) {
      // Tap on the faint needle: go back to where the listener was.
      player.seekTo(returnTo.time);
      clearReturnNeedle();
      placeNeedle(player.currentTime());
    }
    return;
  }
  returnTo = { time: s.from, playedSince: 0 };
  ghost.hidden = false;
  player.seekTo(s.t);
  placeNeedle(s.t);
}
tuner.addEventListener('pointerup', (ev) => endScrub(ev, false));
tuner.addEventListener('pointercancel', (ev) => endScrub(ev, true));
tuner.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

// ------------------------------------------------------------------ keys

/** Click handler that ignores repeat taps on the same control within 600 ms. */
function onKey(el, fn) {
  let last = -Infinity;
  el.addEventListener('click', (e) => {
    const now = performance.now();
    if (now - last < REPEAT_TAP_MS) return;
    last = now;
    fn(e);
  });
}

onKey($('k-play'), playPressed);
onKey($('k-back'), () => player.seekBy(-30));
onKey($('k-fwd'), () => player.seekBy(30));

// ------------------------------------------------------------------ turning the radio around

// A deliberate swipe across the speaker grille turns the radio around, in the
// direction of the swipe, to Settings on its back. A swipe anywhere on the
// back turns it around again.
// The radio is turned by hand: a sideways drag on the speaker grille (or
// anywhere on the back) turns it with the finger, a full width being half a
// turn. Let go past edge-on, or with a quick flick, and it finishes turning;
// otherwise it falls back. It turns as a box with depth: each side of the box
// gets its own transform with the perspective built in, and only the sides
// facing the viewer are drawn (in a box, those never overlap), so nothing
// depends on a browser hiding the back of a face or sorting faces by depth.
const DRAG_START_PX = 12; // sideways movement before the radio starts to turn
const FLICK_PX_PER_MS = 0.5;
const FINISH_MS = 650; // a half turn finishing on its own
let back = false;
let turning = false; // being dragged or finishing a turn

const showingBack = () => back;
const stillOnly = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const boxSides = () => [
  { el: $('front'), turn: 0, deep: false },
  { el: $('back'), turn: 180, deep: false },
  { el: $('side-r'), turn: 90, deep: true },
  { el: $('side-l'), turn: -90, deep: true },
];

/** Draw the box turned to `angle` degrees (0 front, ±180 back). */
function pose(angle) {
  const W = $('flipper').clientWidth;
  const depth = Math.round(W * 0.3);
  const eye = Math.max(900, W * 2.4); // perspective distance
  const away = depth / 2 + W * 0.55 * Math.abs(Math.sin(angle * Math.PI / 180)); // drawn back mid-turn
  $('flipper').style.setProperty('--depth', `${depth}px`);
  for (const s of boxSides()) {
    const a = angle + s.turn;
    const half = s.deep ? W / 2 : depth / 2;
    const cos = Math.cos(a * Math.PI / 180);
    // Facing the viewer when the eye is in front of this side's plane.
    const seen = cos > half / (eye + away);
    s.el.style.visibility = seen ? 'visible' : 'hidden';
    if (!seen) continue;
    s.el.style.transform =
      `perspective(${eye}px) translateZ(${-away}px) rotateY(${a}deg) translateZ(${half}px)`;
    s.el.style.setProperty('--shade', ((1 - cos) * 0.45).toFixed(3));
  }
}

/** Settle with the back showing or not, flat and unturned. */
function rest(toBack) {
  const was = back;
  back = toBack;
  for (const s of boxSides()) {
    s.el.style.transform = '';
    s.el.style.visibility = '';
    s.el.style.removeProperty('--shade');
  }
  $('front').inert = back;
  $('back').inert = !back;
  $('front').setAttribute('aria-hidden', back ? 'true' : 'false');
  $('back').setAttribute('aria-hidden', back ? 'false' : 'true');
  $('flipper').classList.toggle('flipped', back);
  if (!back) settings.close();
  else if (!was) $('back-scroll').scrollTop = 0;
  if (was && !back) offline.schedule(); // saving was held while Settings showed
  turning = false;
  backTouched();
}

// The back turns to the front by itself after a minute without a touch, and
// the radio reopens on its front after being away (another app, or the
// screen off) for half a minute or more. A shorter absence, such as choosing
// a backup file to import, leaves the back as it was.
const BACK_IDLE_MS = 60000;
const AWAY_MS = 30000;
let lastBackTouch = 0;
let idleTimer = 0;
let hiddenAt = 0;

function backTouched() {
  lastBackTouch = Date.now();
  clearTimeout(idleTimer);
  if (back) idleTimer = setTimeout(backIdle, BACK_IDLE_MS);
}

function backIdle() {
  if (!back) return;
  const left = BACK_IDLE_MS - (Date.now() - lastBackTouch);
  if (turning || left > 0) { idleTimer = setTimeout(backIdle, Math.max(1000, left)); return; }
  if (document.hidden) return; // turned when the radio is seen again
  finishTurn(180, 360, 180);
}

for (const type of ['pointerdown', 'keydown', 'scroll']) {
  $('back').addEventListener(type, () => { if (back) backTouched(); }, { capture: true, passive: true });
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  if (!back || turning) return;
  const away = hiddenAt && Date.now() - hiddenAt >= AWAY_MS;
  if (away) rest(false); // straight to the front, no turning
  else if (Date.now() - lastBackTouch >= BACK_IDLE_MS) finishTurn(180, 360, 180);
});

/** Before the back can be seen: draw Settings while still hidden. */
function prepareBack() {
  if (back) return;
  $('back-scroll').scrollTop = 0;
  settings.open();
}

/** Turn from `from` degrees to `to`, then rest. */
function finishTurn(from, to, start) {
  const toBack = Math.abs(Math.round((to - start) / 180)) % 2 === 1 ? !back : back;
  if (stillOnly() || from === to) { rest(toBack); return; }
  turning = true;
  const ms = Math.max(160, FINISH_MS * Math.abs(to - from) / 180);
  const t0 = performance.now();
  const frame = (now) => {
    const p = Math.min(1, (now - t0) / ms);
    const e = 1 - Math.pow(1 - p, 3); // eases to a stop
    pose(from + (to - from) * e);
    if (p < 1) requestAnimationFrame(frame);
    else rest(toBack);
  };
  requestAnimationFrame(frame);
}

function turnArea(el, enabled, blockScroll) {
  let s = null; // the finger, from down to up
  let justTurned = false;
  el.addEventListener('pointerdown', (e) => {
    if (turning || !enabled() || (e.button !== undefined && e.button !== 0)) return;
    s = { id: e.pointerId, x: e.clientX, y: e.clientY, w: $('flipper').clientWidth,
      start: back ? 180 : 0, angle: null, last: [] };
  });
  el.addEventListener('pointermove', (e) => {
    if (!s || e.pointerId !== s.id) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (s.angle === null) {
      if (Math.abs(dx) < DRAG_START_PX || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      // Sideways: the radio is in hand. Keep the finger even off the area.
      s.angle = s.start;
      turning = true;
      try { el.setPointerCapture(e.pointerId); } catch {}
      prepareBack();
      s.x = e.clientX - Math.sign(dx) * DRAG_START_PX; // no jump as it starts
    }
    const d = Math.max(-180, Math.min(180, (e.clientX - s.x) / s.w * 180));
    s.angle = s.start + d;
    s.last.push({ x: e.clientX, t: e.timeStamp });
    if (s.last.length > 5) s.last.shift();
    if (!stillOnly()) pose(s.angle); // right drag turns it to the right
  });
  const end = (e, cancelled) => {
    if (!s || e.pointerId !== s.id) return;
    const f = s;
    s = null;
    if (f.angle === null) return; // a tap or a scroll, not a turn
    justTurned = true;
    setTimeout(() => { justTurned = false; }, 400);
    const d = f.angle - f.start;
    const first = f.last[0];
    const last = f.last[f.last.length - 1];
    const v = first && last.t > first.t ? (last.x - first.x) / (last.t - first.t) : 0;
    let to = f.start;
    if (!cancelled) {
      if (Math.abs(d) >= 90) to = f.start + Math.sign(d) * 180;
      else if (Math.abs(v) >= FLICK_PX_PER_MS && Math.sign(v) === Math.sign(d)) to = f.start + Math.sign(d) * 180;
    }
    finishTurn(f.angle, to, f.start);
  };
  el.addEventListener('pointerup', (e) => end(e, false));
  el.addEventListener('pointercancel', (e) => end(e, true));
  // A turn that started on one of the back's buttons does not press it.
  el.addEventListener('click', (e) => { if (justTurned) { e.preventDefault(); e.stopPropagation(); } }, true);
  if (blockScroll) el.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
}
turnArea($('grille-front'), () => !showingBack(), true);
turnArea($('backboard'), () => showingBack(), false);
$('back').inert = true;

// ------------------------------------------------------------------ settings

const updater = createUpdater();

// ------------------------------------------------------------------ offline

/**
 * What to keep for listening without the internet: for each show on the
 * radio, most recently used first, the next `savePerShow` episodes not yet
 * started, plus the episode in progress (which does not count). 0 saves none.
 */
const SAVE_CHOICES = [0, 1, 2, 3, 4];
const SAVE_DEFAULT = 1;

async function offlinePlan() {
  if (!app.savePerShow) return [];
  const shows = [];
  for (const show of app.favorites) {
    const prog = await progressForShow(show.id);
    const mem = showProgress(show.id);
    for (const [k, r] of prog) if (!mem.has(k) || mem.get(k).t < r.t) mem.set(k, r);
    let used = 0;
    for (const r of mem.values()) used = Math.max(used, r.t || 0);
    shows.push({ show, used });
  }
  // Most recently used first; shows never played keep their dial order.
  shows.sort((a, b) => b.used - a.used);
  const loaded = player.episode ? episodeKey(player.episode) : null;
  const plan = [];
  for (const { show } of shows) {
    let eps;
    try { eps = await loadEpisodes(show.id); } catch (e) { continue; }
    const mem = showProgress(show.id);
    const played = (ep) => { const r = mem.get(episodeKey(ep)); return !!(r && r.played); };
    const started = (ep) => {
      if (episodeKey(ep) === loaded) return true;
      const r = mem.get(episodeKey(ep));
      return !!(r && !r.played && r.pos > 5);
    };
    let start = -1;
    const lastKey = app.lastEpisode[show.id];
    const last = lastKey ? eps.findIndex((e) => episodeKey(e) === lastKey) : -1;
    if (last >= 0) {
      for (let i = last; i < eps.length && start < 0; i++) if (!played(eps[i])) start = i;
    }
    if (start < 0) {
      let bestT = -1;
      eps.forEach((e, i) => { const r = mem.get(episodeKey(e)); if (r && !r.played && r.pos > 5 && r.t > bestT) { bestT = r.t; start = i; } });
    }
    if (start < 0) start = eps.findIndex((e) => !played(e));
    if (start < 0) continue; // every episode finished
    const ahead = [];
    for (let i = start; i < eps.length && ahead.length < app.savePerShow; i++) {
      if (!played(eps[i]) && !started(eps[i])) ahead.push({ ep: eps[i], showId: show.id });
    }
    const inProgress = started(eps[start]) ? { ep: eps[start], showId: show.id } : null;
    // The one in progress comes first, unless it is playing now (it streams).
    if (inProgress && episodeKey(inProgress.ep) !== loaded) plan.push(inProgress);
    plan.push(...ahead);
    if (inProgress && episodeKey(inProgress.ep) === loaded) plan.push(inProgress);
  }
  return plan;
}

/** The saved number, or one made from the old On/Off and "after it" settings. */
async function loadSavePerShow() {
  const n = await getState('savePerShow', null);
  if (SAVE_CHOICES.includes(n)) return n;
  if ((await getState('offlineOn', true)) === false) return 0;
  const old = await getState('saveAhead', null);
  return SAVE_CHOICES.includes(old) ? Math.max(1, old) : SAVE_DEFAULT;
}

const offline = createOffline({
  plan: offlinePlan,
  enabled: () => app.savePerShow > 0,
  hold: () => back || turning,
  keepKey: () => (player.episode ? episodeKey(player.episode) : null),
  done: (key, showId) => {
    if (!app.favorites.some((s) => s.id === showId)) return true;
    const r = showProgress(showId).get(key);
    return !!(r && r.played);
  },
  onChange: () => {
    epDial.refresh();
    settings.refreshOffline();
  },
});

function setSavePerShow(n) {
  if (n === app.savePerShow || !SAVE_CHOICES.includes(n)) return null;
  const fewer = n < app.savePerShow;
  app.savePerShow = n;
  if (!n) offline.stop(); // copies already saved stay until deleted
  else if (fewer) offline.trim();
  else offline.schedule(500);
  return setState('savePerShow', n);
}

const settings = createSettings({
  shows: () => (app.catalog ? app.catalog.shows : []),
  favorites: () => app.favorites.map((s) => s.id),
  setFavorites,
  startOver,
  keepFinished: () => app.keepFinished,
  keepChoices: KEEP_CHOICES,
  setKeepFinished,
  autoplay: () => app.autoplay,
  autoplayChoices: AUTOPLAY_CHOICES,
  setAutoplay,
  moving: () => app.moving,
  setMoving,
  largeText: () => app.largeText,
  setLargeText,
  dates: () => app.dates,
  setDates,
  version: new URL(import.meta.url).searchParams.get('v') || '?',
  updater,
  // Never change releases mid-program: pause first (pausing saves the place).
  savePerShow: () => app.savePerShow,
  saveChoices: SAVE_CHOICES,
  setSavePerShow,
  offlineInfo: () => ({ count: offline.count, bytes: offline.bytes, busy: offline.busy }),
  deleteSaved: () => offline.deleteAll().then(() => { if (app.savePerShow) offline.schedule(); }),
  beforeUpdate: () => { if (player.status === 'playing' || player.status === 'loading') player.pause(); },
});

function setKeepFinished(n) {
  if (n === app.keepFinished || !KEEP_CHOICES.includes(n)) return null;
  app.keepFinished = n;
  if (currentShow() && app.allEpisodes.length) rebuildDials(centeredEpisode());
  render();
  return Promise.all([setState('keepFinished', n), setState('hideFinished', n > 0)]);
}

function setAutoplay(n) {
  if (n === app.autoplay || !AUTOPLAY_CHOICES.includes(n)) return null;
  app.autoplay = n;
  autoLeft = n;
  return setState('autoplay', n);
}

function setMoving(on) {
  if (on === app.moving) return null;
  app.moving = on;
  if (!on) clearReturnNeedle();
  player.refreshControls();
  render();
  return setState('moving', on);
}

/** Show the text-size and date choices on the radio's front. */
function applyText() {
  document.documentElement.classList.toggle('large-text', app.largeText);
}

function setLargeText(on) {
  if (on === app.largeText) return null;
  app.largeText = on;
  applyText();
  drawScale();
  // The windows change height: the dials measure their items again.
  if (currentShow() && app.allEpisodes.length) rebuildDials(centeredEpisode());
  render();
  return setState('largeText', on);
}

function setDates(on) {
  if (on === app.dates) return null;
  app.dates = on;
  // Titles get the date's room, so they may wrap differently.
  if (currentShow() && app.allEpisodes.length) rebuildDials(centeredEpisode());
  render();
  return setState('dates', on);
}

/** New favorites (ids, in dial order): save them and rebuild the show dial. */
function setFavorites(ids) {
  const before = currentShow();
  app.favorites = ids.map((id) => app.byId.get(id)).filter(Boolean);
  const saved = setState('favorites', app.favorites.map((s) => s.id));
  const keep = before ? app.favorites.findIndex((s) => s.id === before.id) : -1;
  const at = Math.max(0, keep);
  showDial.setItems(app.favorites.map((s) => ({ title: s.name })), at);
  if (keep < 0) selectShow(at, false); // the shown show was removed
  else app.showIndex = keep;
  offline.schedule();
  return saved;
}

/** Erase one show's progress: every episode unplayed, nothing in progress. */
async function startOver(id) {
  if (player.show && player.show.id === id) player.stop();
  await deleteProgressForShow(id);
  app.progress.delete(id);
  delete app.lastEpisode[id];
  setState('lastEpisode', app.lastEpisode);
  if (currentShow() && currentShow().id === id) await selectShow(app.showIndex, false);
  else render();
  offline.schedule();
}

window.addEventListener('resize', () => { scaleKey = ''; render(); });

// ------------------------------------------------------------------ start

// Temporary while testing on phones: show startup problems on screen
// (the box and its handler are in index.html).
function reportError(where, e) {
  const msg = `${where}: ${(e && (e.message || e.name)) || e}`;
  console.error(msg, e);
  if (window.__showDebug) window.__showDebug(msg);
}

const stage = (name) => { (window.__stages = window.__stages || []).push(name); };

async function start() {
  stage('start');
  persist();
  updater.register();
  try {
    app.catalog = await loadShows();
    stage(`shows ${app.catalog.shows.length}`);
  } catch (e) {
    setDialMessage('dial-show', 'The program list will not load. Check the internet.');
    return;
  }
  try {
    await checkStorage();
    stage('storage ok');
  } catch (e) {
    // Do not look normal when progress cannot be saved.
    setDialMessage('dial-show', 'The radio cannot save your place. Close it and open it again.');
    reportError('Storage', e);
    $('k-play').disabled = true;
    return;
  }
  app.byId = new Map(app.catalog.shows.map((s) => [s.id, s]));
  const favIds = await getState('favorites', app.catalog.defaultFavorites);
  app.favorites = favIds.map((id) => app.byId.get(id)).filter(Boolean);
  if (!app.favorites.length) app.favorites = app.catalog.defaultFavorites.map((id) => app.byId.get(id)).filter(Boolean);
  app.lastEpisode = await getState('lastEpisode', {});
  const keep = await getState('keepFinished', null);
  app.keepFinished = KEEP_CHOICES.includes(keep) ? keep
    : (await getState('hideFinished', true)) !== false ? 1 : 0; // older versions: Hide or Show
  const auto = await getState('autoplay', 0);
  app.autoplay = AUTOPLAY_CHOICES.includes(auto) ? auto : 0;
  autoLeft = app.autoplay;
  app.moving = (await getState('moving', true)) !== false;
  app.largeText = (await getState('largeText', false)) === true;
  app.dates = (await getState('dates', true)) !== false;
  applyText();
  app.savePerShow = await loadSavePerShow();
  const lastShow = await getState('lastShow', null);
  const at = Math.max(0, app.favorites.findIndex((s) => s.id === lastShow));
  stage(`favorites ${app.favorites.length}`);
  showDial.setItems(app.favorites.map((s) => ({ title: s.name })), at);
  stage('show dial set');
  await selectShow(at, false);
  stage(`episodes ${app.episodes.length}, groups ${app.groups.length}`);
  // Saved programs: show their marks, then keep the set up to date.
  await offline.init();
  offline.schedule();
  // First visit: saving starts once sw.js has taken charge of the page.
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('controllerchange', () => offline.schedule());
}

start().catch((e) => reportError('Start', e));
