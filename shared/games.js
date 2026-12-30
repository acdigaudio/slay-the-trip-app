/*
 * Saves the games on the phone, so they work with no signal. Used by the student and
 * chaperone apps, which save the games at breakfast, and by each game.
 *
 * What's kept, for each game and each player:
 *   - the last answer to "load" from the game's script: words, questions, their scores
 *   - scores waiting to be sent. They go when there's signal, from a game or either app.
 * A sent score stays on the phone until a newer "load" includes it, so a daily game
 * can't be played twice in between.
 *
 * It's kept in IndexedDB, not localStorage: pictures of art would fill that up, and the
 * apps need the room for trip data. The other half is Phone.js in the slay-the-trip repo.
 */
window.Games = (function () {
  'use strict';
  const FOLDERS = { Artsy: 'artsy', Artifact: 'artifact', Trivia: 'trivia', Wordly: 'wordly', HMS2DC: 'trail' };
  const IN_GAME = /\/games\//.test(location.pathname); // or in one of the two apps
  const HOME = new URL(IN_GAME ? '../' : '../games/', location.href);
  const PHOTOS = 'photos-games'; // the same name as in games/sw.js
  const FRESH = 3 * 3600000;     // an app gets a game's data again after this long, or the next day
  const GIVE_UP = 14 * 86400000; // a score that couldn't be sent for this long
  const STOCK = 30;              // get more artifacts when fewer than this are left to play
  const RETRY_WAITS = [10, 30, 90, 180]; // seconds, and up to twice that, before an app tries again to save games it couldn't
  const wait = ms => new Promise(go => setTimeout(go, ms));

  // ------------------------------------------------------------ the phone's storage
  let opening = null;
  let blocked = false; // no storage, such as private browsing: it lasts until the page closes
  const memory = { kept: new Map(), queue: new Map(), last: 0 };

  function openDb() {
    opening = opening || new Promise((go, no) => {
      const r = indexedDB.open('monumental-games', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('kept'); r.result.createObjectStore('queue', { keyPath: 'id', autoIncrement: true }); };
      r.onsuccess = () => go(r.result);
      r.onerror = () => no(r.error);
    });
    return opening;
  }

  async function store(name, change, work) {
    for (let again = true; ; again = false) {
      try {
        const db = await openDb();
        return await new Promise((go, no) => {
          const t = db.transaction(name, change ? 'readwrite' : 'readonly');
          const r = work(t.objectStore(name));
          t.oncomplete = () => go(r.result);
          t.onerror = t.onabort = () => no(t.error || r.error);
        });
      } catch (err) {
        opening = null; // iPhones can drop the connection while the app is in the background
        if (!again) throw err;
      }
    }
  }
  const orMemory = async (disk, ram) => {
    if (!blocked) {
      try { return await disk(); } catch (err) { blocked = true; Health.note('Save the games on this phone', err); }
    }
    return ram();
  };

  const kept = name => orMemory(() => store('kept', false, s => s.get(name)), () => memory.kept.get(name));
  const keep = (name, value) => orMemory(() => store('kept', true, s => s.put(value, name)), () => { memory.kept.set(name, value); });
  const allItems = () => orMemory(() => store('queue', false, s => s.getAll()), () => Array.from(memory.queue.values()));
  const putItem = item => orMemory(() => store('queue', true, s => s.put(item)), () => {
    if (!item.id) item.id = ++memory.last;
    memory.queue.set(item.id, item);
  });
  const dropItem = id => orMemory(() => store('queue', true, s => s.delete(id)), () => { memory.queue.delete(id); });
  const loadName = (id, key) => 'load:' + id + ':' + key;

  // ------------------------------------------------------------ talking to a game's script
  // Fails with err.fromServer = true when the script itself said no.
  // options.ahead: an app is saving the game for later, so nobody is playing yet.
  async function post(id, key, fn, args, options = {}) {
    const servers = await kept('servers') || {};
    if (!servers[id]) throw new Error('No address for this game yet.');
    const waiting = (await allItems()).filter(i => i.game === id && i.key === key && !i.sentAt).length;
    const about = { saved: !!(await kept(loadName(id, key))) && await isSwReady(), waiting: waiting };
    // An app's own problems go to that app's script, not a game's.
    const report = options.ahead ? null : IN_GAME ? Health.report(about) : Object.assign({ ua: navigator.userAgent, problems: [] }, about);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 45000);
    try {
      // Plain text, because Apps Script can't answer the check browsers make before sending JSON.
      const r = await fetch(servers[id], {
        method: 'POST', credentials: 'omit', cache: 'no-store', signal: ctl.signal,
        body: JSON.stringify({ k: key, fn: fn, args: args || {}, ahead: !!options.ahead, health: report })
      });
      const res = await r.json();
      if (res && 'paused' in res) await notePaused(id, res.paused === true);
      if (!res || !res.ok) throw Object.assign(new Error(res && res.msg || 'The server had a problem.'), { fromServer: true });
      if (report && IN_GAME) Health.sent(report);
      const skew = res.now - Date.now();
      await keep('skew', Math.abs(skew) > 60000 ? skew : 0);
      return res;
    } finally {
      clearTimeout(timer);
    }
  }

  /** What the game's script last said: { at, name, data }, or undefined if this phone never got it. */
  const loaded = (id, key) => kept(loadName(id, key));

  /** Gets the game's data again. */
  async function refresh(id, key, options) {
    const started = Date.now();
    const res = await post(id, key, 'load', {}, options);
    const got = { at: started, name: res.name, data: res.data };
    await keep(loadName(id, key), got);
    for (const i of await allItems()) {
      if (i.game === id && i.key === key && i.sentAt && i.sentAt < started) await dropItem(i.id); // now part of the data
    }
    return got;
  }

  // ------------------------------------------------------------ paused games
  // Mr. DiGaudio can pause a game from his dashboard. Each app hears which ones when it gets
  // its own data, and a game hears about itself in every answer. The phone remembers, so a
  // paused game stays paused with no signal. Scores from before the pause still send.
  let paused = new Set();
  let trip = null;
  let skew = 0; // how far off this phone's clock is
  const pauseListeners = [];
  const readRules = async () => {
    trip = await kept('trip') || null;
    skew = await kept('skew') || 0;
    paused = new Set(await kept('paused') || []);
    return paused;
  };

  /** list: every paused game, such as ['Wordly']. */
  async function setPaused(list) {
    if (!Array.isArray(list)) return; // an older script that doesn't say
    const before = await readRules();
    if (list.length === before.size && list.every(id => before.has(id))) return;
    paused = new Set(list);
    await keep('paused', list);
    pauseListeners.forEach(f => f());
    app.screen();
  }
  async function notePaused(id, on) {
    const now = await readRules();
    if (now.has(id) !== on) await setPaused(Array.from(now).filter(g => g !== id).concat(on ? id : []));
  }

  // ------------------------------------------------------------ closed outside the trip
  // The games are open on the trip's dates, and on any day while Trip on is Yes on the Trip
  // Roster's Settings tab, for trying them out. The apps say when that is, and the
  // phone remembers it, so a game also opens and closes on time with no signal.
  /** info: { dates: ['2027-06-07', ...], active: whether Trip on is Yes, demoDay: 'Monday' or '' } */
  async function setTrip(info) {
    if (!info) return; // the app hasn't heard yet
    await readRules();
    if (JSON.stringify(info) === JSON.stringify(trip)) return;
    trip = info;
    await keep('trip', info);
    pauseListeners.forEach(f => f());
    app.screen();
  }
  const today = () => new Date(Date.now() + skew).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); // like 2027-06-07
  const isTripDate = () => !!trip && trip.dates.includes(today());
  const isClosed = () => !!trip && !trip.active && !isTripDate();
  /** When the games open, for a closed one. */
  function closedText() {
    const first = trip && trip.dates[0];
    if (!first) return 'Games open when the trip starts.';
    if (today() > first) return 'The trip is over, so the games are closed. Thanks for playing!';
    return 'Games open on the first day of the trip, ' + new Date(first + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) + '.';
  }
  /** The day whose words and questions to use. On other days, for trying the games out: the demo day, or Monday. */
  function tripDay() {
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday'];
    const real = new Date(Date.now() + skew).toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'long' });
    if (!isTripDate() && trip && days.includes(trip.demoDay)) return trip.demoDay;
    return days.includes(real) ? real : days[0];
  }
  /** Why a game can't be played now, or ''. The apps' lists say closedText once, above the games, instead of under each one. */
  const whyNot = id => paused.has(id) ? 'Paused for now. Check back later.' : isClosed() ? closedText() : '';

  // ------------------------------------------------------------ scores on their way to the sheet
  const listeners = [];
  const changed = () => listeners.forEach(f => f());

  /** Keeps something to send. at is when it happened. replace: only the newest one matters, such as a game's progress. */
  async function add(id, key, fn, args, at, replace) {
    if (replace) {
      for (const i of await allItems()) if (i.game === id && i.key === key && i.fn === fn) await dropItem(i.id);
    }
    await putItem({ game: id, key: key, fn: fn, args: Object.assign({ at: at }, args), at: at });
    changed();
  }

  /** What a player did that the game's data doesn't include yet, oldest first. Sent ones have sentAt, and no picture. */
  const recent = async (id, key) => (await allItems()).filter(i => i.game === id && i.key === key);

  let sending = false;
  async function send() {
    if (navigator.onLine === false) return;
    // An app and the game inside it share the queue. Only one sends at a time.
    if (navigator.locks) return navigator.locks.request('games-send', { ifAvailable: true }, lock => lock && sendAll());
    if (sending) return;
    sending = true;
    try { await sendAll(); } finally { sending = false; }
  }

  async function sendAll() {
    const resting = new Set(); // games whose script didn't answer. The others still go.
    const tried = new Set();
    for (;;) {
      const item = (await allItems()).find(i => !i.sentAt && !tried.has(i.id) && !resting.has(i.game));
      if (!item) return;
      tried.add(item.id);
      try {
        await post(item.game, item.key, item.fn, item.args);
      } catch (err) {
        if (Date.now() - item.at > GIVE_UP) await dropItem(item.id);
        else resting.add(item.game);
        continue;
      }
      if ((await allItems()).some(i => i.id === item.id)) { // unless a newer one took its place
        const args = Object.assign({}, item.args);
        delete args.image;
        delete args.data;
        await putItem(Object.assign({}, item, { args: args, sentAt: Date.now() }));
      }
      changed();
    }
  }

  const countWaiting = async () => (await allItems()).filter(i => !i.sentAt).length;
  // Signal is back. Everyone on a bus gets it at the same moment, so spread out.
  window.addEventListener('online', () => setTimeout(send, Math.random() * 8000));
  // A phone with a weak signal still says it's online, so keep trying.
  setInterval(async () => { if (!document.hidden && await countWaiting()) send(); }, 60000 + Math.random() * 15000);

  // ------------------------------------------------------------ opening with no signal
  async function isSwReady() {
    try { const reg = await navigator.serviceWorker.getRegistration(HOME.href); return !!(reg && reg.active); } catch (e) { return false; }
  }
  function saveScreens() {
    if (!('serviceWorker' in navigator)) return Promise.resolve();
    return navigator.serviceWorker.register(HOME.href + 'sw.js', { scope: HOME.href })
      // Opening a game checks for a new version by itself. An app has to ask, so nobody finds out on the bus.
      .then(reg => { if (!IN_GAME) reg.update().catch(() => {}); })
      .catch(err => { if (navigator.onLine !== false) Health.note('Save the games for no signal', err); });
  }

  /** Artifact Investigator's artifacts: { fresh: [not played yet], used: [played] }. */
  const stock = async key => await kept('stock:' + key) || { fresh: [], used: [] };
  const saveStock = (key, s) => keep('stock:' + key, { fresh: s.fresh, used: s.used.slice(-40) });

  let stocking = false;
  async function stockUp(key, options) {
    if (stocking || navigator.onLine === false) return;
    stocking = true;
    try {
      if ((await stock(key)).fresh.length < STOCK) {
        const res = await post('Artifact', key, 'artifacts', {}, options);
        const s = await stock(key); // the player may have used some meanwhile
        const have = new Set(s.fresh.concat(s.used).map(q => q.artifactId));
        s.fresh = s.fresh.concat(res.data.filter(q => !have.has(q.artifactId))).slice(0, 60);
        await saveStock(key, s);
      }
      await savePhotos(key);
    } finally {
      stocking = false;
    }
  }

  // The games' service worker fetches the photos, a few at a time, because it may talk to the Smithsonian and the apps may not.
  async function savePhotos(key) {
    const reg = 'serviceWorker' in navigator && await navigator.serviceWorker.getRegistration(HOME.href);
    if (!reg || !reg.active) return;
    const ask = message => new Promise(go => {
      const line = new MessageChannel();
      line.port1.onmessage = e => go(e.data);
      reg.active.postMessage(message, [line.port2]);
      setTimeout(go, 60000);
    });
    const s = await stock(key);
    const urls = s.fresh.concat(s.used).map(q => q.imageUrl);
    await ask({ keep: urls });
    for (let i = 0; i < urls.length; i += 4) {
      if (navigator.onLine === false) return;
      await ask({ save: urls.slice(i, i + 4) });
    }
  }
  const hasPhoto = async url => { try { return !!(await (await caches.open(PHOTOS)).match(url)); } catch (e) { return false; } };

  // ------------------------------------------------------------ used by the two apps
  const app = { key: '', servers: {}, ready: new Set(), screens: false, hurry: null, rush: false, busy: false, checked: 0, screen: function () {} };

  async function look() {
    for (const id of Object.keys(FOLDERS)) if (app.servers[id] && await loaded(id, app.key)) app.ready.add(id);
    app.screens = await isSwReady();
    await readRules();
    app.screen();
  }

  /** Call when the app opens, with what it has saved. onChange is called when there's something new for the Games screen to say. */
  async function start(servers, key, onChange) {
    if (key !== app.key) { app.ready.clear(); app.checked = 0; }
    app.key = key;
    app.servers = servers || {};
    app.screen = onChange;
    await keep('servers', Object.assign(await kept('servers') || {}, app.servers)); // a game looks here for its script
    await look();
  }

  /** Saves the games and sends what's waiting. Call each time the app gets its own data. It checks at most every 5 minutes. */
  async function prepare() {
    if (app.busy || Date.now() - app.checked < 300000 || !app.key || !Object.values(app.servers).some(Boolean)) return;
    app.busy = true;
    try {
      await saveScreens();
      const today = new Date().toDateString();
      const stale = [];
      for (const id of Object.keys(FOLDERS).filter(i => app.servers[i]).sort(() => Math.random() - 0.5)) {
        const got = await loaded(id, app.key);
        if (!got || Date.now() - got.at > FRESH || new Date(got.at).toDateString() !== today) stale.push(id);
      }
      // Google runs about 30 calls at once, and everyone opens the app at breakfast. Opening the Games screen skips the wait.
      const pause = ms => Promise.race([wait(ms), new Promise(go => { app.hurry = go; })]);
      if (stale.length && !app.rush) await pause(4000 + Math.random() * 50000);
      // Even so, some phones can be turned away. They try again for what's missing, at random moments.
      let missing = stale;
      let artifacts = true;
      for (let tries = 0; ; tries++) {
        const failed = [];
        for (const id of missing) {
          if (navigator.onLine === false) return; // app.checked stays, so the next time the app gets its data, this carries on
          try { await refresh(id, app.key, { ahead: true }); } catch (e) { failed.push(id); }
          await look();
        }
        missing = failed;
        await send();
        if (artifacts && app.ready.has('Artifact')) await stockUp(app.key, { ahead: true }).then(() => { artifacts = false; }, () => {});
        if (!missing.length && !(artifacts && app.ready.has('Artifact'))) break;
        if (tries === RETRY_WAITS.length) break;
        await pause(RETRY_WAITS[tries] * 1000 * (1 + Math.random()));
      }
      app.checked = Date.now();
    } finally {
      app.busy = app.rush = false;
      app.hurry = null;
      await look();
    }
  }

  /** The player is looking at the list of games. */
  function hurry() {
    if (app.busy) app.rush = true; // it may not have come to the wait yet
    if (app.hurry) app.hurry();
    else if (Object.keys(app.servers).some(id => app.servers[id] && !app.ready.has(id))) { app.checked = 0; prepare(); }
    look();
  }

  /** Where to open a game, or '' if it can't open now. One that isn't saved yet gets itself ready, if there's signal and it's not paused or closed. */
  function address(id) {
    if (!app.servers[id]) return '';
    if (!app.ready.has(id) && whyNot(id)) return ''; // a saved one says so itself
    if (navigator.onLine === false && !(app.ready.has(id) && app.screens)) return '';
    return HOME.href + FOLDERS[id] + '/?k=' + encodeURIComponent(app.key);
  }

  /** One line for the Games screen, only while scores wait on this phone. */
  async function statusLine() {
    await readRules(); // a game on this phone may have heard something newer
    const all = Object.keys(FOLDERS).filter(id => app.servers[id]);
    if (!all.length) return '';
    return await countWaiting() ? 'Your latest scores will send when there\'s signal.' : '';
  }

  return {
    start: start, prepare: prepare, hurry: hurry, address: address, statusLine: statusLine,
    setPaused: setPaused, setTrip: setTrip, readRules: readRules, isPaused: id => paused.has(id), isClosed: isClosed, closedText: closedText, whyNot: whyNot, tripDay: tripDay,
    // for the games
    loaded: loaded, refresh: refresh, post: post, add: add, recent: recent, send: send, kept: kept, saveScreens: saveScreens,
    stock: stock, saveStock: saveStock, stockUp: stockUp, hasPhoto: hasPhoto,
    onChange: f => { listeners.push(f); }, onPause: f => { pauseListeners.push(f); }
  };
})();
