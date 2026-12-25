// Service worker: keeps this release of the radio (page, code, look and
// program lists) on the phone, so it opens with no internet.
//
// - Everything below is stored when a release installs, all or nothing.
// - The phone answers from storage first; programs' sound (archive.org)
//   is never touched here.
// - A new release waits until the radio is next opened, or until the
//   listener taps Update in Settings. It never replaces itself mid-program.
// - Saved places live in IndexedDB, which this file never touches.
// - Programs saved for offline listening (js/offline.js) are in the cache
//   AUDIO_CACHE under saved/<episode key>; this file answers the player's
//   requests for them, including byte ranges for seeking. Releases never
//   delete them.
//
// tools/bump-version rewrites VERSION and DATA.

const VERSION = 76;
const DATA = ["abbott-costello", "baseball", "boston-blackie", "broadway", "burns-allen", "calling-all-cars", "cavalcade", "cbsrmt", "challenge-of-the-yukon", "command-performance", "dangerous-assignment", "dimension-x", "dr-christian", "dragnet", "escape", "father-knows-best", "fbi", "fibber-mcgee", "fred-allen", "gildersleeve", "gunsmoke", "harris-faye", "have-gun", "i-love-a-mystery", "inner-sanctum", "jack-benny", "johnny-dollar", "let-george-do-it", "life-of-riley", "lone-ranger", "lum-abner", "lux", "my-favorite-husband", "nero-wolfe", "nick-carter", "our-miss-brooks", "philip-marlowe", "ranger-bill", "richard-diamond", "sam-spade", "screen-guild", "shadow", "sherlock-holmes", "six-shooter", "speed-gibson", "superman", "suspense", "texas-rangers", "theater-five", "whistler", "wild-bill-hickok", "x-minus-one"];

const CACHE = `radio-v${VERSION}`;
const AUDIO_CACHE = 'radio-audio';
const v = `?v=${VERSION}`;
const FILES = [
  './',
  'manifest.webmanifest',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'img/logo.svg',
  `css/app.css${v}`,
  ...['app', 'dial', 'db', 'programs', 'player', 'settings', 'backup', 'update', 'offline', 'guard'].map((m) => `js/${m}.js${v}`),
  `data/shows.json${v}`,
  ...DATA.map((id) => `data/${id}.json${v}`),
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })));
    // The web host can briefly serve the previous page. Install only a page
    // of this release; otherwise fail, and the phone tries again later.
    const page = await (await c.match('./')).text();
    if (!page.includes(v)) {
      await caches.delete(CACHE);
      throw new Error(`page is not release ${VERSION}`);
    }
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('radio-v') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  const msg = event.data || {};
  if (msg.type === 'version' && event.ports[0]) event.ports[0].postMessage(VERSION);
  if (msg.type === 'update-now') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // sound from archive.org: straight to the network

  const scope = new URL(self.registration.scope);
  if (url.pathname.startsWith(`${scope.pathname}saved/`)) {
    event.respondWith(serveSaved(req));
    return;
  }

  if (req.mode === 'navigate') {
    // The radio's page (any address under it, ?debug included): this release's copy.
    event.respondWith(
      caches.open(CACHE).then((c) => c.match('./')).then((hit) => hit || fetch(req)),
    );
    return;
  }
  event.respondWith(
    caches.open(CACHE).then((c) => c.match(req)).then((hit) => hit || fetch(req)),
  );
});

/** A saved program, whole or the byte range the player asks for. */
async function serveSaved(request) {
  const cache = await caches.open(AUDIO_CACHE);
  const hit = await cache.match(request.url, { ignoreSearch: true });
  if (!hit) return new Response('Not saved', { status: 404 });
  const blob = await hit.blob();
  const type = 'audio/mpeg';
  const size = blob.size;
  const range = request.headers.get('Range');
  if (!range) {
    return new Response(blob, {
      status: 200,
      headers: { 'Content-Type': type, 'Content-Length': String(size), 'Accept-Ranges': 'bytes' },
    });
  }
  const m = /bytes=(\d*)-(\d*)/.exec(range);
  let start = m && m[1] !== '' ? parseInt(m[1], 10) : 0;
  let end = m && m[2] !== '' ? parseInt(m[2], 10) : size - 1;
  if (m && m[1] === '' && m[2] !== '') { start = Math.max(0, size - parseInt(m[2], 10)); end = size - 1; }
  end = Math.min(end, size - 1);
  if (start >= size || start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }
  return new Response(blob.slice(start, end + 1, type), {
    status: 206,
    headers: {
      'Content-Type': type,
      'Content-Length': String(end - start + 1),
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Accept-Ranges': 'bytes',
    },
  });
}
