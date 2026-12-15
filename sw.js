// Service worker: keeps this release of the radio (page, code, look and
// program lists) on the phone, so it opens with no internet.
//
// - Everything below is stored when a release installs, all or nothing.
// - The phone answers from storage first; programs' sound (archive.org)
//   is never touched here.
// - A new release waits until the radio is next opened, or until the
//   listener taps Update in Settings. It never replaces itself mid-program.
// - Saved places live in IndexedDB, which this file never touches.
//
// tools/bump-version rewrites VERSION and DATA.

const VERSION = 29;
const DATA = ["abbott-costello", "boston-blackie", "dimension-x", "dragnet", "escape", "fibber-mcgee", "gildersleeve", "gunsmoke", "have-gun", "inner-sanctum", "jack-benny", "johnny-dollar", "let-george-do-it", "lone-ranger", "lux", "nero-wolfe", "philip-marlowe", "ranger-bill", "richard-diamond", "six-shooter", "superman", "suspense", "texas-rangers", "theater-five", "whistler", "x-minus-one"];

const CACHE = `radio-v${VERSION}`;
const v = `?v=${VERSION}`;
const FILES = [
  './',
  'manifest.webmanifest',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'img/logo.svg',
  `css/app.css${v}`,
  ...['app', 'dial', 'db', 'programs', 'player', 'settings', 'backup', 'update'].map((m) => `js/${m}.js${v}`),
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
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('radio-') && k !== CACHE).map((k) => caches.delete(k))))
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
