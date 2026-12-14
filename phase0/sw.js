// Phase 0 service worker.
// 1. Caches the test page so it opens with no connection.
// 2. Serves saved audio from Cache Storage at ./saved/<name>, answering
//    Range requests with 206 so <audio> can seek.

const SHELL_CACHE = 'p0-shell-v4';
const AUDIO_CACHE = 'p0-audio';
const SHELL = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './dial.js',
  './sample-episodes.json',
  './logo.svg',
  './manifest.webmanifest',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL)));
  // Phase 0 only: take over at once. The real app must wait for next launch.
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('p0-shell-') && k !== SHELL_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return; // archive.org: network only

  const scope = new URL(self.registration.scope);
  const rel = url.pathname.slice(scope.pathname.length);

  if (rel.startsWith('saved/')) {
    event.respondWith(serveSaved(event.request));
    return;
  }

  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then(
      (hit) => hit || fetch(event.request)
    )
  );
});

async function serveSaved(request) {
  const cache = await caches.open(AUDIO_CACHE);
  const hit = await cache.match(request.url);
  if (!hit) return new Response('Not saved', { status: 404 });

  const blob = await hit.blob();
  const type = hit.headers.get('Content-Type') || 'audio/mpeg';
  const size = blob.size;
  const range = request.headers.get('Range');

  if (!range) {
    return new Response(blob, {
      status: 200,
      headers: {
        'Content-Type': type,
        'Content-Length': String(size),
        'Accept-Ranges': 'bytes',
      },
    });
  }

  const m = /bytes=(\d*)-(\d*)/.exec(range);
  let start = m && m[1] !== '' ? parseInt(m[1], 10) : 0;
  let end = m && m[2] !== '' ? parseInt(m[2], 10) : size - 1;
  if (m && m[1] === '' && m[2] !== '') {
    // suffix range: last N bytes
    start = Math.max(0, size - parseInt(m[2], 10));
    end = size - 1;
  }
  end = Math.min(end, size - 1);
  if (start >= size || start > end) {
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${size}` },
    });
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
