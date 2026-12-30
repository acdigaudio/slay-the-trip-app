/*
 * Keeps a copy of the app's screens on the phone, so it opens with no signal.
 * It never touches trip data: calls to Google pass straight through.
 *
 * The publish workflow puts a new VERSION in on every change. The phone then
 * downloads all the files together, and only switches once it has every one.
 * If you add a file to this folder that the app needs, add it to FILES.
 */
const VERSION = 'dev';
const FILES = [
  './', 'app.js', 'config.js', 'styles.css', 'manifest.webmanifest',
  'hawk.png', 'logo.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png',
  'fonts/plus-jakarta-sans.woff2', 'fonts/plus-jakarta-sans-ext.woff2'
];
FILES.push('ticker.js', 'health.js', 'games.js', 'portal.js'); // from the shared folder. The publish workflow puts copies here.
const PREFIX = 'chaperone-'; // the student app will share this web address, so each cleans up only its own copies
const CACHE = PREFIX + VERSION;

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (cache) {
    return Promise.all(FILES.map(function (file) {
      return fetch(file + '?v=' + VERSION, { cache: 'reload' }).then(function (r) {
        if (!r.ok) throw new Error(file + ': ' + r.status);
        return cache.put(file, r);
      });
    }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (names) {
    return Promise.all(names.filter(function (n) {
      return n.indexOf(PREFIX) === 0 && n !== CACHE;
    }).map(function (n) { return caches.delete(n); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (req.url.indexOf(self.registration.scope) !== 0) return;
  e.respondWith(caches.open(CACHE).then(function (cache) {
    return cache.match(req.mode === 'navigate' ? './' : req, { ignoreSearch: true });
  }).then(function (hit) { return hit || fetch(req); }));
});
