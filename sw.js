// Keeps the whole app on the phone, so it opens without a connection.
// VERSION is written by tools/version.mjs. A new value makes phones fetch the new files.
const VERSION = '3aac7114d5';
const CACHE = 'gymlog-' + VERSION;
const FILES = [
  './',
  'app.css',
  'app.js',
  'calendar.js',
  'data.js',
  'pics.js',
  'manifest.webmanifest',
  'fonts/barlow-latin-400-normal.woff2',
  'fonts/barlow-latin-500-normal.woff2',
  'fonts/barlow-latin-600-normal.woff2',
  'fonts/barlow-condensed-latin-600-normal.woff2',
  'fonts/barlow-condensed-latin-700-normal.woff2',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
      // An open page already has all its code, so the new version can take over for the next load.
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', e => {
  // Other sites on the same github.io address share this storage, so only remove our own caches.
  e.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('gymlog-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const key = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.open(CACHE).then(c => c.match(key)).then(hit => hit || fetch(e.request)));
});
