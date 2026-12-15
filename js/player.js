// Playback: one plain <audio> element (no Web Audio, which can go silent
// when the iPhone locks), saved positions, lock screen controls.

import { audioUrl } from './programs.js';
import { episodeKey, putProgress } from './db.js';

const SAVE_EVERY_S = 5;
const RESUME_BACK_S = 5;
// An episode counts as finished (played) when it plays to the end, or is
// paused in its last 30 seconds. Until then it shows its progress.
export const FINISH_WINDOW_S = 30;
const LOADING_TIMEOUT_MS = 15000;
const MAX_RETRIES = 3;

/**
 * status: 'idle' | 'loading' | 'playing' | 'paused' | 'finished' | 'error'
 * error:  'offline' | 'failed' | null
 */
export function createPlayer({ audio, onState, onProgress, sourceFor = () => null, canSeek = () => true }) {
  let ep = null;
  let show = null; // { id, name }
  let rec = null; // progress record of ep
  let status = 'idle';
  let error = null;
  let pendingSeek = null;
  let lastSavedAt = 0;
  let retries = 0;
  let watchdog = 0;

  function emit() {
    onState({ ep, show, status, error, time: audio.currentTime || 0, duration: duration() });
  }

  function setStatus(s, err = null) {
    status = s;
    error = err;
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = s === 'playing' || s === 'loading' ? 'playing' : 'paused';
    }
    armWatchdog();
    emit();
  }

  function duration() {
    if (isFinite(audio.duration) && audio.duration > 0) return audio.duration;
    return ep && ep.duration ? ep.duration : 0;
  }

  // ---- progress ----

  function save(force = false) {
    if (!ep || !rec) return;
    const t = audio.currentTime || 0;
    if (pendingSeek != null) return; // not yet at the resume point
    const d = duration();
    rec.pos = t;
    rec.dur = d;
    rec.t = Date.now();
    lastSavedAt = t;
    putProgress({ ...rec }).catch(() => {});
    onProgress({ ...rec }, force);
  }

  // ---- loading and retries ----

  function armWatchdog() {
    clearTimeout(watchdog);
    if (status !== 'loading') return;
    watchdog = setTimeout(() => {
      if (status === 'loading') retry('took too long');
    }, LOADING_TIMEOUT_MS);
  }

  function retry() {
    if (!ep) return;
    if (!navigator.onLine && !sourceFor(ep)) {
      audio.pause();
      setStatus('error', 'offline');
      return;
    }
    if (retries >= MAX_RETRIES) {
      audio.pause();
      setStatus('error', 'failed');
      return;
    }
    retries++;
    const at = pendingSeek != null ? pendingSeek : audio.currentTime || 0;
    loadSource(at);
    audio.play().catch(() => {});
    setStatus('loading');
  }

  function loadSource(at) {
    pendingSeek = at > 0 ? at : null;
    // A copy saved on the phone (played back by sw.js) before the internet.
    audio.src = (sourceFor(ep) || audioUrl(ep)) + (at > 0 ? `#t=${Math.floor(at)}` : '');
    audio.load();
  }

  // ---- public ----

  /**
   * Play `episode` of `showInfo`. `progress` is its saved record or null.
   * Must be called directly from a tap so iOS allows the sound.
   */
  function play(episode, showInfo, progress) {
    const same = ep && episodeKey(ep) === episodeKey(episode);
    if (same && status !== 'finished' && status !== 'error' && audio.src) {
      const wasPaused = audio.paused;
      audio.play().catch(() => setStatus('paused'));
      if (wasPaused) setStatus('loading');
      return;
    }
    if (ep && status !== 'idle') save(true);
    ep = episode;
    show = showInfo;
    rec = progress
      ? { ...progress }
      : { key: episodeKey(episode), show: showInfo.id, pos: 0, dur: episode.duration || 0, played: false, t: Date.now() };
    retries = 0;
    if (!navigator.onLine && !sourceFor(episode)) {
      setStatus('error', 'offline');
      return;
    }
    const start = rec.played ? 0 : Math.max(0, (rec.pos || 0) - RESUME_BACK_S);
    if (rec.played) {
      rec.pos = 0;
    }
    loadSource(start);
    lastSavedAt = start;
    registerMediaSession();
    audio.play().catch(() => {
      if (audio.paused) setStatus('paused');
    });
    setStatus('loading');
  }

  function pause() {
    audio.pause();
  }

  /** Stop and forget the loaded episode without saving (after its progress is reset). */
  function stop() {
    clearTimeout(watchdog);
    ep = null;
    rec = null;
    pendingSeek = null;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
    setStatus('idle');
  }

  function toggle() {
    if (!ep) return;
    if (status === 'playing' || status === 'loading') pause();
    else play(ep, show, rec);
  }

  function seekTo(t) {
    if (!ep) return;
    const d = duration();
    t = Math.max(0, d ? Math.min(d - 1, t) : t);
    if (pendingSeek != null || audio.readyState === 0) {
      pendingSeek = t;
    } else {
      audio.currentTime = t;
    }
    if (status === 'finished') setStatus('paused');
    updatePositionState();
    emit();
    save();
  }

  function seekBy(d) {
    seekTo((pendingSeek != null ? pendingSeek : audio.currentTime || 0) + d);
  }

  /** In the last 30 seconds: pausing here counts as finished. */
  function inFinishWindow() {
    const d = duration();
    return !!(d && d - currentTime() <= FINISH_WINDOW_S);
  }

  function currentTime() {
    return pendingSeek != null ? pendingSeek : audio.currentTime || 0;
  }

  // ---- audio events ----

  audio.addEventListener('loadedmetadata', () => {
    if (pendingSeek != null) {
      if (Math.abs(audio.currentTime - pendingSeek) > 2) audio.currentTime = pendingSeek;
      pendingSeek = null;
    }
    updatePositionState();
    emit();
  });
  audio.addEventListener('playing', () => {
    retries = 0;
    setStatus('playing');
    registerMediaSession();
    updatePositionState();
  });
  audio.addEventListener('waiting', () => {
    if (!audio.paused) setStatus('loading');
  });
  audio.addEventListener('pause', () => {
    if (audio.ended || status === 'error') return;
    if (rec && inFinishWindow()) rec.played = true;
    save(true);
    setStatus('paused');
  });
  audio.addEventListener('ended', () => {
    if (rec) {
      rec.played = true;
      save(true);
    }
    // Stop here: no autoplay. Play then starts the next episode.
    setStatus('finished');
  });
  audio.addEventListener('error', () => {
    if (!ep || status === 'idle' || status === 'paused') return;
    retry();
  });
  audio.addEventListener('timeupdate', () => {
    if (!ep) return;
    if (Math.abs(audio.currentTime - lastSavedAt) >= SAVE_EVERY_S) save();
    emit();
  });
  audio.addEventListener('seeked', updatePositionState);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (status === 'playing' || status === 'paused') save(true);
    } else {
      registerMediaSession();
      // After a call or other interruption, show what is really happening.
      if (status === 'playing' && audio.paused) setStatus('paused');
      else emit();
    }
  });
  window.addEventListener('pagehide', () => save(true));

  // ---- lock screen ----

  function registerMediaSession() {
    if (!('mediaSession' in navigator) || !ep) return;
    const ms = navigator.mediaSession;
    try {
      ms.metadata = new MediaMetadata({
        title: ep.title,
        artist: show ? show.name : '',
        album: 'Old Time Radio',
        artwork: [{ src: new URL('icons/icon-512.png', location.href).href, sizes: '512x512', type: 'image/png' }],
      });
    } catch (e) { /* ignore */ }
    const set = (name, fn) => {
      try { ms.setActionHandler(name, fn); } catch (e) { /* not supported */ }
    };
    set('play', () => play(ep, show, rec));
    set('pause', () => pause());
    // With moving within a program turned off (Settings), the lock screen
    // offers play and pause only.
    const seek = canSeek();
    set('seekbackward', seek ? () => seekBy(-30) : null);
    set('seekforward', seek ? () => seekBy(30) : null);
    set('seekto', seek ? (d) => seekTo(d.seekTime) : null);
  }

  function updatePositionState() {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
    const d = duration();
    if (!d) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: d,
        playbackRate: audio.playbackRate || 1,
        position: Math.min(currentTime(), d),
      });
    } catch (e) { /* ignore */ }
  }

  return {
    play, pause, stop, toggle, seekTo, seekBy, currentTime, duration, inFinishWindow,
    /** Settings changed what the lock screen may do. */
    refreshControls: () => registerMediaSession(),
    get episode() { return ep; },
    get show() { return show; },
    get status() { return status; },
    get error() { return error; },
    get record() { return rec; },
  };
}
