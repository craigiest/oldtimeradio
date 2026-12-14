/* global createDial */
'use strict';

// ---------- Test files ----------
const ID = 'OTRR_Gunsmoke_Singles';
const SHORT = { file: 'Gunsmoke 52-05-03 (002) Ben Thompson (act 1).mp3', title: 'Ben Thompson (act 1)', approxBytes: 3708011 };
const LONG = { file: 'Gunsmoke 52-05-10 (003) Jaliscoe.mp3', title: 'Jaliscoe' };
const audioUrl = (f) => `https://archive.org/download/${ID}/${encodeURIComponent(f)}`;
const SAVED_URL = new URL('saved/short.mp3', location.href).href;

const audio = document.getElementById('audio');
const $ = (s) => document.querySelector(s);
const launchT = performance.now();

// ---------- Persistent results and log ----------
const RKEY = 'p0-results';
const LKEY = 'p0-log';
const results = JSON.parse(localStorage.getItem(RKEY) || '{}');
const logLines = JSON.parse(localStorage.getItem(LKEY) || '[]');

function setResult(k, v) {
  results[k] = v;
  localStorage.setItem(RKEY, JSON.stringify(results));
  renderResults();
}

function stamp() {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

function log(msg) {
  logLines.push(`${stamp()} ${msg}`);
  while (logLines.length > 400) logLines.shift();
  localStorage.setItem(LKEY, JSON.stringify(logLines));
  const el = $('#log');
  el.textContent = logLines.slice(-80).join('\n');
}

function out(id, text) {
  $(id).textContent = text;
}

// ---------- Environment ----------
const standalone =
  window.navigator.standalone === true ||
  matchMedia('(display-mode: standalone)').matches;
const ua = navigator.userAgent;
const osMatch = /OS (\d+)_(\d+)(?:_(\d+))?/.exec(ua);
const verMatch = /Version\/([\d.]+)/.exec(ua);
const envText = {
  standalone,
  osInUA: osMatch ? osMatch.slice(1).filter(Boolean).join('.') : 'unknown',
  safariVersion: verMatch ? verMatch[1] : 'unknown',
  screen: `${screen.width}x${screen.height} @${devicePixelRatio}x`,
  viewport: `${innerWidth}x${innerHeight}`,
  ua,
};
$('#env-standalone').textContent = standalone ? 'Yes' : 'No (running in Safari)';
$('#env-ios').textContent = `Safari ${envText.safariVersion}, screen ${envText.screen}`;
$('#install-hint').hidden = standalone;

// ---------- Service worker ----------
function swStatus() {
  if (!('serviceWorker' in navigator)) return 'Not supported';
  return navigator.serviceWorker.controller ? 'Ready' : 'Installing (reopen the app)';
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then(
    () => log('service worker registered'),
    (e) => log('service worker FAILED: ' + e)
  );
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    $('#env-sw').textContent = swStatus();
function renderOnline() {
  $('#env-online').textContent = navigator.onLine ? 'Connected' : 'Not connected (Airplane mode?)';
}
renderOnline();
  });
}
$('#env-sw').textContent = swStatus();
function renderOnline() {
  $('#env-online').textContent = navigator.onLine ? 'Connected' : 'Not connected (Airplane mode?)';
}
renderOnline();

log(`launch: installed=${standalone} online=${navigator.onLine} sw=${swStatus()} visible=${document.visibilityState}`);

// ---------- IndexedDB (player A) ----------
function idb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('p0', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function idbPut(key, val) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', 'readwrite');
    tx.objectStore('files').put(val, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
async function idbGet(key) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', 'readonly');
    const r = tx.objectStore('files').get(key);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

// play() must be called synchronously in the tap, so the blob URL is made ahead of time.
let blobUrlA = null;
async function prepareA() {
  try {
    const blob = await idbGet('short');
    if (!blob) return;
    if (blobUrlA) URL.revokeObjectURL(blobUrlA);
    blobUrlA = URL.createObjectURL(new Blob([blob], { type: 'audio/mpeg' }));
    log(`player A ready: ${blob.size} bytes from IndexedDB`);
  } catch (e) {
    log('player A prepare FAILED: ' + e);
  }
}
prepareA();

// ---------- Audio, status and Media Session ----------
let current = { show: 'Gunsmoke', title: '', source: '' };

function fmt(t) {
  if (!isFinite(t)) return '--:--';
  t = Math.max(0, Math.floor(t));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

function renderStatus() {
  // "Playing" only once audio is actually flowing; otherwise "Loading".
  const state = audio.ended ? 'Finished'
    : audio.paused ? 'Paused'
    : audio.readyState < 3 ? 'Loading (no sound yet)'
    : 'Playing';
  const text = current.source
    ? `${state}: ${current.title} (${current.source}) ${fmt(audio.currentTime)} / ${fmt(audio.duration)}`
    : '';
  document.querySelectorAll('[data-status]').forEach((el) => (el.textContent = text));
}

function lockStyle() {
  return localStorage.getItem('p0-lock-style') || 'seek';
}

function registerMediaSession(why) {
  if (!('mediaSession' in navigator) || !current.title) return;
  const ms = navigator.mediaSession;
  ms.metadata = new MediaMetadata({
    title: current.title,
    artist: current.show,
    album: 'Old Time Radio',
    artwork: [{ src: new URL('icon-512.png', location.href).href, sizes: '512x512', type: 'image/png' }],
  });
  const h = (name, fn) => {
    try {
      ms.setActionHandler(name, (d) => { log(`lock screen: ${name}`); fn(d); });
    } catch (e) {
      log(`setActionHandler ${name} not supported`);
    }
  };
  h('play', () => audio.play().catch((e) => log('play() from lock screen rejected: ' + e)));
  h('pause', () => audio.pause());
  const off = (name) => { try { ms.setActionHandler(name, null); } catch (e) { /* ignore */ } };
  if (lockStyle() === 'track') {
    // Previous/next-track buttons, used as back/forward 30 seconds.
    off('seekbackward');
    off('seekforward');
    h('previoustrack', () => seekBy(-30));
    h('nexttrack', () => seekBy(30));
  } else {
    off('previoustrack');
    off('nexttrack');
    h('seekbackward', () => seekBy(-30));
    h('seekforward', () => seekBy(30));
  }
  // Lets the lock screen progress bar be dragged (scrubbing).
  try {
    ms.setActionHandler('seekto', (d) => {
      log(`lock screen: seekto ${fmt(d.seekTime)}`);
      audio.currentTime = d.seekTime;
      updatePositionState();
    });
  } catch (e) {
    log('setActionHandler seekto not supported');
  }
  log(`media session registered (${why}, buttons=${lockStyle()})`);
}

function updatePositionState() {
  if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
  if (!isFinite(audio.duration) || audio.duration <= 0) return;
  try {
    navigator.mediaSession.setPositionState({
      duration: audio.duration,
      playbackRate: audio.playbackRate,
      position: Math.min(audio.currentTime, audio.duration),
    });
  } catch (e) { /* ignore */ }
}

function seekBy(s) {
  const d = isFinite(audio.duration) ? audio.duration : Infinity;
  audio.currentTime = Math.max(0, Math.min(d - 1, audio.currentTime + s));
}

function load(src, title, source) {
  current = { show: 'Gunsmoke', title, source };
  audio.src = src;
  log(`load ${source}: ${title}`);
}

function play(reason) {
  const t0 = performance.now();
  const p = audio.play();
  if (p && p.then) {
    p.then(
      () => log(`play() resolved after ${Math.round(performance.now() - t0)} ms (${reason})`),
      (e) => log(`play() REJECTED (${reason}): ${e.name}: ${e.message}`)
    );
  }
  return p;
}

['play', 'playing', 'pause', 'waiting', 'stalled', 'ended', 'emptied', 'seeking', 'seeked', 'loadedmetadata', 'canplay'].forEach((ev) =>
  audio.addEventListener(ev, () => {
    log(`audio ${ev} t=${fmt(audio.currentTime)} paused=${audio.paused} ready=${audio.readyState}`);
    renderStatus();
  })
);
audio.addEventListener('error', () => {
  const e = audio.error;
  log(`audio ERROR code=${e && e.code} ${e && e.message}`);
  renderStatus();
});
audio.addEventListener('playing', () => { registerMediaSession('playing'); updatePositionState(); });
audio.addEventListener('seeked', updatePositionState);
audio.addEventListener('ratechange', updatePositionState);
let lastTU = 0;
audio.addEventListener('timeupdate', () => {
  const now = performance.now();
  if (now - lastTU > 1000) { lastTU = now; renderStatus(); }
});

document.addEventListener('visibilitychange', () => {
  log(`visibility ${document.visibilityState} audio paused=${audio.paused} t=${fmt(audio.currentTime)}`);
  if (document.visibilityState === 'visible') registerMediaSession('visible');
  renderStatus();
});
window.addEventListener('pagehide', () => log('pagehide'));
window.addEventListener('pageshow', (e) => log(`pageshow persisted=${e.persisted}`));
window.addEventListener('online', () => { log('online'); renderOnline(); });
window.addEventListener('offline', () => { log('offline'); renderOnline(); });

// ---------- Test 1: CORS fetch ----------
async function test1() {
  out('#t1-out', 'Running…');
  const url = audioUrl(SHORT.file);
  const lines = [];
  let pass = false;

  // Full download, no custom headers (a "simple" CORS request).
  try {
    const t0 = performance.now();
    const r = await fetch(url, { mode: 'cors', cache: 'no-store' });
    const blob = await r.blob();
    const ms = Math.round(performance.now() - t0);
    lines.push(`Full: status ${r.status}, type ${r.type}, redirected ${r.redirected}`);
    lines.push(`  final URL host: ${new URL(r.url).host}`);
    lines.push(`  content-type: ${r.headers.get('content-type')}`);
    lines.push(`  ${blob.size} bytes in ${ms} ms`);
    pass = r.ok && blob.size > 1000000;
  } catch (e) {
    lines.push(`Full: FAILED ${e.name}: ${e.message}`);
  }

  // Range request (needs a CORS preflight).
  let rangeOk = false;
  try {
    const r = await fetch(url, { headers: { Range: 'bytes=0-1023' }, cache: 'no-store' });
    const b = await r.arrayBuffer();
    lines.push(`Range: status ${r.status}, ${b.byteLength} bytes, content-range ${r.headers.get('content-range')}`);
    rangeOk = r.status === 206 && b.byteLength === 1024;
  } catch (e) {
    lines.push(`Range: FAILED ${e.name}: ${e.message}`);
  }

  lines.unshift(pass ? 'PASS: the app can download archive.org MP3s.' : 'FAIL: the app cannot download archive.org MP3s.');
  out('#t1-out', lines.join('\n'));
  setResult('t1_fetch', pass ? 'PASS' : 'FAIL');
  setResult('t1_range', rangeOk ? 'PASS' : 'FAIL');
  setResult('t1_detail', lines.slice(1).join(' | '));
  log(`test 1: fetch ${pass ? 'PASS' : 'FAIL'}, range ${rangeOk ? 'PASS' : 'FAIL'}`);
}

// ---------- Test 2: save and play offline ----------
async function test2Save() {
  out('#t2-out', 'Downloading…');
  const lines = [];
  try {
    if (navigator.storage && navigator.storage.persist) {
      const persisted = await navigator.storage.persist();
      lines.push(`Persistent storage granted: ${persisted}`);
      setResult('t2_persist', String(persisted));
    }
    const r = await fetch(audioUrl(SHORT.file), { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const blob = await r.blob();
    lines.push(`Downloaded ${blob.size} bytes`);

    await idbPut('short', blob);
    lines.push('Saved for player A (IndexedDB)');

    const cache = await caches.open('p0-audio');
    await cache.put(SAVED_URL, new Response(blob, { headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(blob.size) } }));
    lines.push('Saved for player B (offline cache)');

    if (navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      lines.push(`Storage used ${(est.usage / 1e6).toFixed(1)} MB of ${(est.quota / 1e6).toFixed(0)} MB allowed`);
      setResult('t2_quota_mb', Math.round(est.quota / 1e6));
    }
    await prepareA();
    lines.unshift('Saved. Now turn on Airplane mode, close the app and reopen it.');
    setResult('t2_saved', 'PASS');
  } catch (e) {
    lines.unshift(`FAILED: ${e.name}: ${e.message}`);
    setResult('t2_saved', `FAIL ${e.name}: ${e.message}`);
  }
  out('#t2-out', lines.join('\n'));
  log('test 2 save: ' + lines[0]);
}

function test2PlayA() {
  if (!blobUrlA) {
    out('#t2-out', 'Nothing saved yet. Tap “Save test file” first (with internet).');
    return;
  }
  load(blobUrlA, SHORT.title, 'player A');
  play('player A');
}

function test2PlayB() {
  if (!navigator.serviceWorker || !navigator.serviceWorker.controller) {
    out('#t2-out', 'Offline cache not ready. Close and reopen the app, then try again.');
    log('player B: no service worker control');
    return;
  }
  load(SAVED_URL, SHORT.title, 'player B');
  play('player B');
}

// ---------- Test 3: locked screen ----------
function test3Play() {
  if (!navigator.onLine) {
    out('#t3-out', 'No internet. Turn Airplane mode off, then tap Play episode again.');
    log('test 3 blocked: offline');
    return;
  }
  out('#t3-out', '');
  load(audioUrl(LONG.file), LONG.title, 'stream');
  play('test 3');
}

// ---------- Test 4: first tap ----------
let playCallsSinceLaunch = 0;
function test4() {
  const first = playCallsSinceLaunch === 0;
  if (!blobUrlA) {
    out('#t4-out', 'Nothing saved yet. Do test 2’s “Save test file” first, then close and reopen the app.');
    return;
  }
  load(blobUrlA, SHORT.title, 'saved copy');
  const sinceLaunch = Math.round((performance.now() - launchT) / 1000);
  const lines = [`First play since launch: ${first}`, `Seconds since launch: ${sinceLaunch}`, `Installed app: ${standalone}`];
  out('#t4-out', lines.join('\n'));
  const p = play('test 4');
  const checks = [];
  const check = (s) => setTimeout(() => {
    checks.push(`${s}s: time ${audio.currentTime.toFixed(1)} paused ${audio.paused} ready ${audio.readyState}`);
    out('#t4-out', lines.concat(checks).join('\n'));
    if (s === 5) {
      const advancing = audio.currentTime > 1 && !audio.paused;
      setResult('t4_auto', `first=${first} installed=${standalone} source=saved clockAdvancing=${advancing} ` + checks.join('; '));
    }
  }, s * 1000);
  [1, 3, 5].forEach(check);
  if (p && p.catch) p.catch((e) => lines.push(`play() rejected: ${e.name}`));
}

// ---------- Test 5: the dial ----------
const SHOW_NAMES = ['Suspense', 'Gunsmoke', 'Philip Marlowe', 'The Lone Ranger', 'Ranger Bill', 'Superman', 'Abbott and Costello'];
let sampleEpisodes = null; // { show: [[title, date], ...] }, from sample-episodes.json

let showDial = null;
let epDial = null;
const stats = { down: 0, up: 0, cancel: 0, drag: 0, flick: 0, 'tap-up': 0, 'tap-down': 0, 'tap-select': 0, 'tap-ignored': 0, maxSpeed: 0, pageScrolls: 0 };
function onScrollDuringDial() { stats.pageScrolls++; }

let savedScrollY = 0;
async function test5Open() {
  if (!sampleEpisodes) {
    try {
      sampleEpisodes = await (await fetch('sample-episodes.json')).json();
    } catch (e) {
      out('#t5-out', 'Could not load the sample episodes. Reopen the app with internet.');
      return;
    }
  }
  savedScrollY = window.scrollY;
  $('#dial-screen').hidden = false;
  document.body.style.top = `-${savedScrollY}px`;
  document.body.classList.add('dial-open');
  // Start counting after the layout change settles, so only drag-caused scrolls count.
  setTimeout(() => {
    window.addEventListener('scroll', onScrollDuringDial, { passive: true });
    if (window.visualViewport) visualViewport.addEventListener('scroll', onScrollDuringDial);
  }, 400);
  if (!showDial) makeDials();
}

const statHook = (k, d) => {
  if (k === 'release') {
    // Short touches are where taps go missing; log them in detail.
    if (d.move < 40) log(`dial touch: moved ${d.move}px in ${d.ms}ms${d.onWheel ? ' (wheel)' : ''}`);
    return;
  }
  if (k === 'cancel' || (k === 'up' && !d.tracked)) log(`dial pointer ${k}${d && 'tracked' in d ? ' tracked=' + d.tracked : ''}`);
  stats[k] = (stats[k] || 0) + 1;
  if (d && d.speed > stats.maxSpeed) stats.maxSpeed = +d.speed.toFixed(2);
};

function makeEpisodeDial(show) {
  if (epDial) epDial.destroy();
  const eps = (sampleEpisodes[show] || []).map(([title, sub]) => ({ title, sub }));
  epDial = createDial($('#dial-ep'), $('#wheel-ep'), eps, {
    start: 0,
    onChange: (i, it, info) => log(`episode dial → ${it.title} (${info.reason}, ${info.moved > 0 ? '+' : ''}${info.moved})`),
    onSelect: (i, it) => log(`episode dial select ${it.title}`),
    onStat: statHook,
  });
}

function makeDials() {
  const shows = SHOW_NAMES.map((title) => ({ title }));
  showDial = createDial($('#dial-show'), $('#wheel-show'), shows, {
    start: 1,
    onChange: (i, it, info) => {
      log(`show dial → ${it.title} (${info.reason}, ${info.moved > 0 ? '+' : ''}${info.moved})`);
      makeEpisodeDial(it.title);
    },
    onSelect: (i, it) => log(`show dial select ${it.title}`),
    onStat: statHook,
  });
  makeEpisodeDial(SHOW_NAMES[1]);
}

function test5Close() {
  $('#dial-screen').hidden = true;
  window.removeEventListener('scroll', onScrollDuringDial);
  if (window.visualViewport) visualViewport.removeEventListener('scroll', onScrollDuringDial);
  document.body.classList.remove('dial-open');
  document.body.style.top = '';
  window.scrollTo(0, savedScrollY);
  const text = Object.entries(stats).map(([k, v]) => `${k} ${v}`).join(', ');
  out('#t5-out', text);
  setResult('t5_auto', text);
}

// ---------- Yes/No questions ----------
document.querySelectorAll('.ask').forEach((box) => {
  const q = box.dataset.q;
  const p = document.createElement('p');
  p.textContent = box.dataset.text;
  box.appendChild(p);
  const row = document.createElement('div');
  row.className = 'row';
  ['Yes', 'No'].forEach((ans) => {
    const b = document.createElement('button');
    b.className = 'answer';
    b.textContent = ans;
    b.setAttribute('aria-pressed', results[q] === ans ? 'true' : 'false');
    b.addEventListener('click', () => {
      setResult(q, ans);
      row.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
    });
    row.appendChild(b);
  });
  box.appendChild(row);
});

document.querySelectorAll('input[name=lockstyle]').forEach((r) => {
  r.checked = r.value === lockStyle();
  r.addEventListener('change', () => {
    localStorage.setItem('p0-lock-style', r.value);
    setResult('t3_lock_style_last_used', r.value);
    registerMediaSession('buttons changed');
  });
});

const note = $('#t5-note');
note.value = results.t5_note || '';
note.addEventListener('change', () => setResult('t5_note', note.value));

// ---------- Results ----------
function resultsText() {
  const lines = ['Radio Test Phase 0 results', `Date: ${new Date().toString()}`];
  for (const [k, v] of Object.entries(envText)) lines.push(`env.${k}: ${v}`);
  for (const k of Object.keys(results).sort()) lines.push(`${k}: ${results[k]}`);
  lines.push('', 'Log (last 150):', ...logLines.slice(-150));
  return lines.join('\n');
}
function renderResults() {
  const lines = Object.keys(results).sort().map((k) => `${k}: ${results[k]}`);
  out('#results-out', lines.join('\n') || 'No results yet.');
}

async function shareResults() {
  const text = resultsText();
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Radio Test results', text });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  copyResults();
}
async function copyResults() {
  try {
    await navigator.clipboard.writeText(resultsText());
    out('#results-out', 'Copied. Paste it into a message.\n\n' + $('#results-out').textContent);
  } catch (e) {
    out('#results-out', 'Copy failed: ' + e.message);
  }
}

function clearAll() {
  if (!confirm('Clear all results and the log?')) return; // test page only
  localStorage.removeItem(RKEY);
  localStorage.removeItem(LKEY);
  location.reload();
}

// ---------- Button wiring, with the 600 ms repeat-tap guard ----------
const actions = {
  't1-run': test1,
  't2-save': test2Save,
  't2-play-a': test2PlayA,
  't2-play-b': test2PlayB,
  't3-play': test3Play,
  't4-play': () => { test4(); },
  't5-open': test5Open,
  't5-close': test5Close,
  't5-noop': () => log('dial play pressed (does nothing in this test)'),
  back30: () => seekBy(-30),
  fwd30: () => seekBy(30),
  jump5: () => { audio.currentTime = 300; },
  toggle: () => (audio.paused ? play('toggle') : audio.pause()),
  share: shareResults,
  copy: copyResults,
  clear: clearAll,
};
const lastPress = new WeakMap();
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-action]');
  if (!b) return;
  const now = performance.now();
  if (lastPress.has(b) && now - lastPress.get(b) < 600) return;
  lastPress.set(b, now);
  const fn = actions[b.dataset.action];
  if (!fn) return;
  if (b.dataset.action.startsWith('t4') || ['t2-play-a', 't2-play-b', 't3-play', 'toggle'].includes(b.dataset.action)) {
    // count before the call so test 4 sees "first" correctly
    const was = playCallsSinceLaunch;
    fn();
    playCallsSinceLaunch = was + 1;
  } else {
    fn();
  }
});

renderResults();
$('#log').textContent = logLines.slice(-80).join('\n');
