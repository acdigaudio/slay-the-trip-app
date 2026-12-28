/*
 * What every game shares: the start screen, the result screen, and saving scores.
 *
 * A game's page has <html data-game="Wordly"> and, in its own script, calls Play.start({
 *   ready(data, recent)  takes the game's data from its script, and what the player did since (see shared/games.js).
 *                        Called again when newer data comes in, but never during a game.
 *   endless              true for a game with no end. If it's paused or the trip ends while someone plays, it stops there.
 *   screen()             what the start screen shows: { record: [[label, value]], note, buttons: [{ text, note, off, plain, look, go }] }
 * })
 * The page's <div id="play"> holds the start screen. Its <ul> has the rules.
 *
 * Buttons in a game's HTML say what they do with data-do="name", from the list given to
 * Play.actions, and data-arg / data-arg2 for its inputs.
 */
window.Play = (function () {
  'use strict';
  const GAMES = {
    Artsy: { name: 'Artsy Idler', about: 'Tap your way through the Elements of Art and Principles of Design.' },
    Artifact: { name: 'Artifact Investigator', about: 'Take a virtual trip to the museum and discover relics of the past!' },
    Trivia: { name: 'DC Trivia', about: 'Show us what you got!' },
    Wordly: { name: 'Wordly', about: 'Guess the secret word. New words each day.' },
    HMS2DC: { name: 'The DC Trail', about: 'Get the bus from Hanover to DC and back.' }
  };
  // Phosphor Icons, MIT License
  const ICONS = {
    Artsy: 'M200.77,53.89A103.27,103.27,0,0,0,128,24h-1.07A104,104,0,0,0,24,128c0,43,26.58,79.06,69.36,94.17A32,32,0,0,0,136,192a16,16,0,0,1,16-16h46.21a31.81,31.81,0,0,0,31.2-24.88,104.43,104.43,0,0,0,2.59-24A103.28,103.28,0,0,0,200.77,53.89ZM84,168a12,12,0,1,1,12-12A12,12,0,0,1,84,168Zm0-56a12,12,0,1,1,12-12A12,12,0,0,1,84,112Zm44-24a12,12,0,1,1,12-12A12,12,0,0,1,128,88Zm44,24a12,12,0,1,1,12-12A12,12,0,0,1,172,112Z',
    Artifact: 'M168,112a56,56,0,1,1-56-56A56,56,0,0,1,168,112Zm61.66,117.66a8,8,0,0,1-11.32,0l-50.06-50.07a88,88,0,1,1,11.32-11.31l50.06,50.06A8,8,0,0,1,229.66,229.66ZM112,184a72,72,0,1,0-72-72A72.08,72.08,0,0,0,112,184Z',
    Trivia: 'M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm0,168a12,12,0,1,1,12-12A12,12,0,0,1,128,192Zm8-48.72V144a8,8,0,0,1-16,0v-8a8,8,0,0,1,8-8c13.23,0,24-9,24-20s-10.77-20-24-20-24,9-24,20v4a8,8,0,0,1-16,0v-4c0-19.85,17.94-36,40-36s40,16.15,40,36C168,125.38,154.24,139.93,136,143.28Z',
    Wordly: 'M248,80v96a16,16,0,0,1-16,16H140a4,4,0,0,1-4-4V68a4,4,0,0,1,4-4h92A16,16,0,0,1,248,80ZM120,48V208a8,8,0,0,1-16,0V192H24A16,16,0,0,1,8,176V80A16,16,0,0,1,24,64h80V48a8,8,0,0,1,16,0ZM88,112a8,8,0,0,0-8-8H48a8,8,0,0,0,0,16h8v24a8,8,0,0,0,16,0V120h8A8,8,0,0,0,88,112Z',
    HMS2DC: 'M248,80v24a8,8,0,0,1-16,0V80a8,8,0,0,1,16,0ZM16,72a8,8,0,0,0-8,8v24a8,8,0,0,0,16,0V80A8,8,0,0,0,16,72Zm200-8V208a16,16,0,0,1-16,16H184a16,16,0,0,1-16-16v-8H88v8a16,16,0,0,1-16,16H56a16,16,0,0,1-16-16V64A32,32,0,0,1,72,32H184A32,32,0,0,1,216,64ZM104,148a12,12,0,1,0-12,12A12,12,0,0,0,104,148Zm72,0a12,12,0,1,0-12,12A12,12,0,0,0,176,148Zm24-76H56v40H200Z'
  };
  const id = document.documentElement.dataset.game;
  const typed = new URLSearchParams(location.search).get('k') || '';
  const key = /^[A-Za-z0-9]{20,64}$/.test(typed) ? typed : '';
  const box = document.getElementById('play');
  const rules = box.innerHTML;
  let game = null;
  let got = null;     // the game's data
  let showing = '';   // loading, start, paused, closed, result, problem, or '' while playing
  let skew = 0;       // how far off this phone's clock is

  const escapeHtml = text => String(text == null ? '' : text).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

  // ------------------------------------------------------------ time, by the trip's clock
  const ZONE = 'America/New_York';
  const now = () => Date.now() + skew;
  /** Like 2027-06-07, the same as dateKey_ in each game's Scores.js. */
  const date = time => new Date(time || now()).toLocaleDateString('en-CA', { timeZone: ZONE });
  /** Like Monday. */
  const day = time => new Date(time || now()).toLocaleDateString('en-US', { timeZone: ZONE, weekday: 'long' });

  // ------------------------------------------------------------ the screens
  function show(kind, html, buttons) {
    showing = kind;
    box.className = 'play-' + kind;
    box.innerHTML = '<div class="play-top"><svg viewBox="0 0 256 256" aria-hidden="true"><path d="' + ICONS[id] + '"/></svg>' +
      '<h1>' + escapeHtml(GAMES[id].name) + '</h1><p>' + escapeHtml(GAMES[id].about) + '</p></div>' +
      '<div class="play-card">' + html + '<div class="play-buttons"></div></div>' +
      '<div class="play-foot"><p id="play-saved" role="status"></p><p class="play-brand"><img src="../logo.svg" alt="">Monumental Games</p></div>';
    const list = box.querySelector('.play-buttons');
    (buttons || []).forEach(b => {
      const el = document.createElement('button');
      el.className = 'play-button' + (b.plain ? ' plain' : '') + (b.look ? ' ' + b.look : '');
      el.disabled = !!b.off;
      el.innerHTML = '<span>' + escapeHtml(b.text) + '</span>' + (b.note ? '<small>' + escapeHtml(b.note) + '</small>' : '');
      el.addEventListener('click', () => { if (kind !== 'paused' && got && !isOpen()) draw(); else if (b.go) b.go(); });
      list.appendChild(el);
    });
    box.hidden = false;
    box.scrollTop = 0;
    showSaved();
  }

  const table = rows => rows && rows.length ? '<dl>' + rows.map(r => '<div><dt>' + escapeHtml(r[0]) + '</dt><dd>' + escapeHtml(r[1]) + '</dd></div>').join('') + '</dl>' : '';

  const isOpen = () => !Games.isPaused(id) && !Games.isClosed();
  /** Draws the start screen again if the game was just paused, closed or opened. A round that's under way can be finished. */
  function recheck() {
    const waiting = showing === 'paused' || showing === 'closed';
    if (got && (showing === '' ? game.endless && !isOpen() : showing === 'start' ? !isOpen() : waiting)) draw();
  }

  /** The start screen. Also where a game goes when it's over. */
  async function home() {
    if (fresher) await take(fresher);
    else await tell();
    draw();
  }
  function draw() {
    if (Games.isPaused(id)) {
      show('paused', '<h2>Paused for now</h2><p class="play-note">' + escapeHtml(GAMES[id].name) + ' is taking a break. Your scores and progress are safe.</p>',
        [{ text: 'Check again', go: () => start(game) }]);
      return;
    }
    const s = game.screen();
    if (Games.isClosed()) {
      show('closed', '<h2>Not open right now</h2><p class="play-note">' + escapeHtml(Games.closedText()) + '</p>' + table(s.record));
      return;
    }
    const first = String(got.name || '').trim().split(' ')[0];
    show('start', (first ? '<h2>Hi, ' + escapeHtml(first) + '!</h2>' : '') + (s.note ? '<p class="play-note">' + escapeHtml(s.note) + '</p>' : rules) + table(s.record), s.buttons);
  }

  /** The screen after a game: { title, big, text, record, html, buttons }. html must already be safe. */
  function result(r) {
    show('result', '<h2>' + escapeHtml(r.title) + '</h2>' + (r.big ? '<p class="play-big">' + escapeHtml(r.big) + '</p>' : '') +
      (r.text ? '<p class="play-note">' + escapeHtml(r.text) + '</p>' : '') + table(r.record) + (r.html || ''), r.buttons || [{ text: 'Done', go: home }]);
  }

  const loading = text => show('loading', '<div class="play-spinner"></div><p class="play-note">' + escapeHtml(text) + '</p>');

  function problem(title, text, again) {
    show('problem', '<h2>' + escapeHtml(title) + '</h2><p class="play-note">' + escapeHtml(text) + '</p>', again ? [{ text: 'Try again', go: again }] : []);
  }

  /** Puts the start or result screen away. */
  function hide() { showing = ''; box.hidden = true; box.innerHTML = ''; }

  // The line at the bottom that says where the scores are.
  async function showSaved() {
    const line = document.getElementById('play-saved');
    if (!line || !got) return;
    const waiting = (await Games.recent(id, key)).filter(i => !i.sentAt && i.fn !== 'progress').length;
    line.textContent = waiting ? (navigator.onLine === false ? 'No signal. Your score is saved on this phone and will send itself later.' : 'Saved on this phone. Sending…')
      : navigator.onLine === false && showing === 'start' ? 'No signal, but you can still play.' : '';
  }

  // ------------------------------------------------------------ the game's data
  let fresher = null; // came in during a game
  async function take(data) { got = data; fresher = null; await tell(); }
  const tell = async () => game.ready(got.data, await Games.recent(id, key));

  async function update() {
    const data = await Games.refresh(id, key);
    skew = await Games.kept('skew') || 0;
    if (got && !['start', 'paused', 'closed'].includes(showing)) { fresher = data; return; }
    await take(data);
    if (showing) draw(); // unless they pressed Start meanwhile
  }

  /** Gets the newest data right away, for a game that shows a leaderboard while it runs. */
  async function latest() {
    await Games.send();
    await take(await Games.refresh(id, key));
  }

  async function start(config) {
    game = config;
    Health.start('games', id);
    if (!key) { problem('Open this from your app', 'Open the Monumental app from your email, then choose this game.'); return; }
    watchForCrash();
    Games.saveScreens();
    skew = await Games.kept('skew') || 0;
    await Games.readRules();
    const saved = await Games.loaded(id, key);
    if (saved) { await take(saved); draw(); }
    else loading('Getting your game ready…');
    await Games.send(); // first, so the new data includes them
    try {
      await update();
    } catch (err) {
      Health.noteCall('Load the game', err);
      if (!got) problem('Trouble loading', navigator.onLine === false
        ? 'This game isn\'t saved on this phone yet. Open it once with signal, and then it works anywhere.'
        : err.fromServer ? err.message : 'The game didn\'t answer. Check your signal and try again.', () => start(config));
    }
  }

  // Leaving a game always hides it first. If the note below is still there next time, the phone or browser
  // stopped the game while it was on the screen, and the dashboard should hear about it.
  let watching = false;
  function watchForCrash() {
    if (watching) return; // Try again starts over
    watching = true;
    const mark = 'open-' + id;
    const set = on => { try { if (on) localStorage.setItem(mark, String(Date.now())); else localStorage.removeItem(mark); } catch (e) { /* storage is blocked */ } };
    try {
      const since = Number(localStorage.getItem(mark));
      if (since) Health.note('While playing', 'The game stopped by itself (last seen ' + new Date(since).toLocaleTimeString('en-US', { timeZone: ZONE }) + ')');
    } catch (e) { /* storage is blocked */ }
    set(!document.hidden);
    setInterval(() => { if (!document.hidden) set(true); }, 5000);
    window.addEventListener('pagehide', () => set(false));
    document.addEventListener('visibilitychange', () => set(!document.hidden));
  }

  /** Saves something on the phone and sends it when there's signal. replace: only the newest one matters. */
  async function save(fn, args, options = {}) {
    await Games.add(id, key, fn, args, options.at || now(), options.replace);
    showSaved();
    Games.send();
  }

  Games.onChange(showSaved);
  // A round that's under way can be finished.
  Games.onPause(recheck);
  setInterval(() => { if (!document.hidden) Games.readRules().then(recheck); }, 20000); // midnight, or news the app got meanwhile
  window.addEventListener('online', showSaved);
  window.addEventListener('offline', showSaved);

  // ------------------------------------------------------------ buttons in the game's own HTML
  function actions(list) {
    document.addEventListener('click', e => {
      const el = e.target.closest('[data-do]');
      if (!el || el.disabled) return;
      const args = ['arg', 'arg2'].filter(a => a in el.dataset).map(a => el.dataset[a]);
      list[el.dataset.do](...args, e);
    });
  }

  return {
    key: key, start: start, home: home, latest: latest, hide: hide, result: result, loading: loading, problem: problem, save: save, actions: actions,
    call: (fn, args) => Games.post(id, key, fn, args).then(res => res.data),
    recent: () => Games.recent(id, key),
    isPlaying: () => showing === '',
    isOpen: isOpen, tripDay: Games.tripDay, now: now, date: date, day: day, escapeHtml: escapeHtml
  };
})();
