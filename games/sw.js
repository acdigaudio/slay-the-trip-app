/*
 * Keeps a copy of the games on the phone, so they open with no signal. The student and
 * chaperone apps turn this on, so the games are saved before anyone opens one.
 * It never touches scores: calls to Google pass straight through.
 *
 * The publish workflow puts a new VERSION in on every change. The phone then
 * downloads all the files together, and only switches once it has every one.
 * If you add a file to this folder that a game needs, add it to FILES.
 */
const VERSION = 'dev';
const FILES = [
  'play.js', 'play.css', 'logo.svg',
  'fonts/outfit-latin-400-normal.woff2', 'fonts/outfit-latin-700-normal.woff2', 'fonts/outfit-latin-900-normal.woff2',
  'fonts/playfair-display-latin-900-normal.woff2', 'fonts/playfair-display-latin-900-italic.woff2', 'fonts/vt323-latin-400-normal.woff2',
  'artifact/', 'artifact/game.js', 'artifact/game.css',
  'artsy/', 'artsy/game.css', 'artsy/built.css', 'artsy/data.js', 'artsy/graphics.js', 'artsy/drawing.js', 'artsy/artwork.js',
  'artsy/ui.js', 'artsy/endgame.js', 'artsy/app.js',
  'trail/', 'trail/game.js', 'trail/game.css',
  'trivia/', 'trivia/game.js',
  'wordly/', 'wordly/game.js', 'wordly/game.css'
];
FILES.push('games.js', 'health.js'); // from the shared folder. The publish workflow puts copies here.
const PREFIX = 'games-'; // the apps share this web address, so each cleans up only its own copies
const CACHE = PREFIX + VERSION;
const PHOTOS = 'photos-games'; // the same name as in shared/games.js. Kept when the version changes.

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
  const ours = req.url.indexOf(self.registration.scope) === 0;
  if (!ours && req.destination !== 'image') return;
  e.respondWith(caches.open(ours ? CACHE : PHOTOS).then(function (cache) {
    return cache.match(req, { ignoreSearch: ours });
  }).then(function (hit) { return hit || fetch(req); }));
});

// Artifact photos, for shared/games.js. { keep: [all the ones still needed] } or { save: [a few to fetch] }
self.addEventListener('message', function (e) {
  const ask = e.data || {};
  const line = e.ports[0];
  e.waitUntil(caches.open(PHOTOS).then(function (cache) {
    if (ask.keep) {
      return cache.keys().then(function (reqs) {
        return Promise.all(reqs.filter(function (r) { return ask.keep.indexOf(r.url) < 0; }).map(function (r) { return cache.delete(r); }));
      });
    }
    return Promise.all((ask.save || []).map(function (url) {
      return cache.match(url).then(function (hit) {
        // no-cors is enough to show a picture if the museum's server doesn't list this site,
        // but Chrome counts each of those as several MB, so ask the normal way first.
        const get = function (mode) { return fetch(url, { mode: mode, credentials: 'omit' }); };
        return hit || get('cors').catch(function () { return get('no-cors'); }).then(function (r) { if (r.ok || r.type === 'opaque') return cache.put(url, r); });
      }).catch(function () { /* no signal, or a missing photo: the game skips it */ });
    }));
  }).then(function () { if (line) line.postMessage('done'); }));
});
