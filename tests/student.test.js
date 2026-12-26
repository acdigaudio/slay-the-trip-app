/*
 * Opens the student app in a real browser, against the real server code
 * (Student/Code.js) running on a made-up spreadsheet, and cuts the signal.
 * The server code is read from slay-the-trip, next to this repo, or SERVER_REPO.
 */
const { chromium } = require('playwright');
const helpers = require('./helpers');
const { web, site } = helpers;

const ONE = '1'.repeat(32);
const TWO = '2'.repeat(32);
let bad = 0;
const ok = function (name, pass, extra) {
  console.log((pass ? 'ok   ' : 'FAIL ') + name + (pass || extra === undefined ? '' : ' ' + JSON.stringify(extra)));
  if (!pass) bad++;
};

function makeServer(props) {
  const head = ['Student Name', 'Email', 'Key', 'Room #', 'Bus #', 'Chaperone', 'Current Adjective', 'Current Root'];
  const s = helpers.makeServer('Student', {
    Students: [head,
      ['Test Student One', 'one@example.org', ONE, '101', '1', 'Pat Example', 'Tired', 'Student'],
      ['Test <b>Two</b>', 'two@example.org', TWO, '101', '1', 'Pat Example', 'Tired', 'Student']],
    'Master Titles': [['Title Name', 'Type', 'Unlock', 'Threshold'], ['Tired', 'Adj', 'Default', ''], ['Brave', 'Adj', 'Default', ''], ['Locked', 'Adj', 'Trivia', '500'], ['Student', 'Root', 'Default', ''],
      ['😊', 'Emoji', '', ''], ['', 'Emoji', '', ''], ['🏆', 'Emoji', 'Trivia', '500']],
    Itinerary: [['Date', 'Time', 'Bus', 'Item', 'Notes', 'Address'], ['Monday', '9:00 AM', 'All', 'Zoo & Garden', '', '1 Example St'], ['Monday', '1:00 PM', '2', 'Other bus lunch', '', '']],
    Settings: [['demo day', 'Monday'], ['trip_active', 'TRUE']],
    Calc_Global_Leaderboard: [['Email', 'Game', 'Points', 'Title', 'Days'], ['two@example.org', 'DC Trivia', 40, '', 1]],
    Log_Titles: [['When', 'Name', 'Adj', 'Root']],
    Error_Log: [['When', 'Name', 'Error']]
  }, Object.assign({ Trivia: 'https://script.google.com/macros/s/GAME/exec' }, props));
  s.fresh = function () { s.mem.clear(); };
  s.call = function (key, fn, args) { return JSON.parse(s.post(JSON.stringify({ cred: { k: key }, fn: fn, args: args }))); };
  return s;
}

(async function () {
  await new Promise(function (r) { site.listen(0, r); });
  const home = 'http://localhost:' + site.address().port + '/student/';
  const browser = await chromium.launch();
  const text = function (p, sel) { return p.locator(sel).innerText(); };
  const saved = function (p) { return p.evaluate(function () { return localStorage.getItem('hms_saved_key'); }); };
  const shot = async function (p, name) { if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/student-' + name + '.png' }); };

  // ---- first open, then no signal
  let s = makeServer();
  let c = await helpers.phone(browser, s, ok);
  let p = await c.open(home + '?k=' + ONE);
  ok('opens with the trip data', await text(p, '#display-name') === 'Test Student One' && await text(p, '#display-room') === '101');
  ok('names are shown as text, never as code', /Test <b>Two<\/b>/.test(await text(p, '#display-roommates')));
  await p.waitForFunction(function () { return /Opens without signal/.test(document.getElementById('offline-note').textContent); }, null, { timeout: 8000 }).catch(function () {});
  ok('says it is saved', /Opens without signal/.test(await text(p, '#offline-note')), await text(p, '#offline-note'));
  await shot(p, 'home');
  await p.close();

  await c.signal(false);
  p = await c.open(home + '?k=' + ONE);
  ok('reopens with no signal', await text(p, '#display-name') === 'Test Student One');
  ok('shows the no-signal badge', await p.locator('#offline-badge').isVisible());
  ok('icons and logo are there with no signal', await p.evaluate(async function () {
    await document.fonts.ready;
    const icon = document.querySelector('#nav-games .nav-icon').getBoundingClientRect();
    return document.fonts.check('24px "Material Symbols Outlined"') && icon.width < 40 && document.querySelector('header img').naturalWidth > 0;
  }));
  const wide = await p.evaluate(function () {
    // An icon the font doesn't know shows as a word, much wider than it is tall.
    const names = new Set(['wifi_find', 'check_circle', 'error', 'refresh', 'clear_day', 'partly_cloudy_day', 'cloud', 'foggy', 'rainy', 'snowing', 'thunderstorm', 'schedule', 'restaurant', 'hotel', 'directions_bus', 'account_balance', 'palette', 'travel_explore', 'quiz', 'match_word', 'location_on', 'stars']);
    document.querySelectorAll('.material-symbols-outlined').forEach(function (e) { names.add(e.textContent.trim()); });
    return Array.from(names).filter(function (n) {
      const e = document.createElement('span'); e.className = 'material-symbols-outlined'; e.textContent = n; document.body.appendChild(e);
      const w = e.getBoundingClientRect().width; e.remove(); return w > 26;
    });
  });
  ok('the ticker runs with no signal', await p.locator('#ticker-content').innerText().then(function (t) { return t.trim().length > 5; }) && await p.locator('#ticker-widget').isVisible());
  ok('every icon is in the saved icon font', !wide.length, wide);
  await p.click('#nav-itinerary');
  await p.waitForTimeout(400);
  ok('itinerary shows with no signal', /Zoo & Garden/.test(await text(p, '#itinerary-content')) && !/Other bus/.test(await text(p, '#itinerary-content')));
  await p.click('#btn-itin-all');
  ok('and so do the other buses', /Other bus lunch/.test(await text(p, '#itinerary-content')));
  await shot(p, 'offline-itinerary');
  await p.click('#nav-games');
  await p.waitForTimeout(400);
  await p.click('[data-do=launchGame][data-arg2=Trivia]');
  ok('a game says it needs a signal', /need a signal/.test(await text(p, '#toast-container')) && !await p.locator('#game-overlay').isVisible());
  await p.click('[data-do=openLeaderboardDrawer]');
  await p.waitForTimeout(400);
  await p.click('#chip-Trivia');
  ok('leaderboards show the last scores', /Test <b>Two<\/b>/.test(await text(p, '#drawer-lb-list')), await text(p, '#drawer-lb-list'));
  await p.close();
  p = await c.open(home);
  ok('the bare address works too, and gets the key back for the Home Screen', await text(p, '#display-name') === 'Test Student One' && p.url().endsWith('?k=' + ONE));
  await p.click('[data-do=openTitleModal]');
  await p.selectOption('#prefix-select', 'Brave');
  ok('the title preview follows the menus', /brave student/i.test(await text(p, '#modal-preview')));
  await p.waitForTimeout(400);
  await p.click('#save-title-btn');
  await p.waitForTimeout(400);
  ok('a title says it needs a signal', /Titles need a signal/.test(await text(p, '#toast-container')));

  // ---- signal back
  await c.signal(true);
  await p.click('#save-title-btn');
  await p.waitForTimeout(600);
  ok('then saves', s.tabs.Log_Titles.length === 2 && /brave student/i.test(await text(p, '#display-title')), s.tabs.Log_Titles);
  await p.click('[data-do=openTitleModal]');
  await p.click('[data-do=setTitleType][data-arg=emoji]');
  ok('an emoji is the whole title', await text(p, '#modal-preview') === '😊' && !await p.locator('#prefix-select').isVisible());
  ok('blank emoji rows are left out, and locked ones show as locked', (await p.locator('#emoji-select option').allTextContents()).join() === '😊,🔒 🏆');
  await p.waitForTimeout(400);
  await shot(p, 'emoji-title');
  await p.click('#save-title-btn');
  await p.waitForTimeout(600);
  const row = s.tabs.Log_Titles[2] || [];
  ok('it saves with no root', row[2] === '😊' && row[3] === '' && await text(p, '#display-title') === '😊', row);
  await shot(p, 'emoji-home');
  await p.click('[data-do=openTitleModal]');
  ok('the menu reopens on the emoji', await p.locator('#emoji-select').isVisible());
  await p.waitForTimeout(400);
  await p.click('[data-do=closeTitleModal].rounded-full');
  await p.waitForTimeout(400);
  // The sheet's formulas put the emoji in the adjective column and leave the root blank
  s.tabs.Students[1][6] = '😊'; s.tabs.Students[1][7] = ''; s.fresh();
  ok('the sheet copy shows only the emoji too', JSON.stringify(s.call(ONE, 'load').data.student.currentTitle) === '{"prefix":"😊","root":""}');
  ok('and so do roommates', s.call(TWO, 'load').data.student.roommates[0].title === '😊');
  await p.click('#manual-refresh-btn');
  await p.waitForTimeout(600);
  ok('refresh works and clears the badge', /up to date/.test(await text(p, '#toast-container')) && !await p.locator('#offline-badge').isVisible());
  await p.click('#nav-games');
  await p.waitForTimeout(400);
  await p.click('[data-do=launchGame][data-arg2=Trivia]');
  await p.waitForTimeout(500);
  ok('a game opens inside the app', /Game here/.test(await p.frameLocator('#game-frame').locator('body').innerText()));
  await p.click('[data-do=closeGame]');
  await p.waitForTimeout(400);
  await p.click('[data-do=launchGame][data-arg2=Wordly]');
  ok('a game with no address says coming soon', /coming soon/.test(await text(p, '#toast-container')));
  await p.close();

  // ---- slow Google, hotel wifi sign-in page, wrong links, removed students
  c.wait = 5000;
  let t0 = Date.now();
  p = await c.newPage();
  await p.goto(home + '?k=' + ONE, { waitUntil: 'commit' });
  await p.waitForFunction(function () { const n = document.getElementById('display-name'); return n && n.textContent === 'Test Student One'; });
  t0 = Date.now() - t0;
  ok('a slow Google doesn\'t hold up a saved app (' + t0 + ' ms with a 5 s server)', t0 < 2000);
  await p.close();
  c.wait = 0;
  c.portal = true;
  p = await c.open(home + '?k=' + ONE);
  ok('a wifi sign-in page changes nothing', await text(p, '#display-name') === 'Test Student One' && await saved(p) === ONE);
  await p.close();
  c.portal = false;
  p = await c.open(home + '?k=' + '9'.repeat(32));
  ok('an unknown link is turned away', /Access Denied/.test(await text(p, '#app-loading')));
  ok('and leaves saved data alone', await saved(p) === ONE && await p.evaluate(function (k) { return !!localStorage.getItem('hms_local_student_v24_' + k); }, ONE));
  await p.close();
  p = await c.open(home + '?k=short');
  ok('a cut-off link is turned away', /Link Doesn't Work/.test(await text(p, '#app-loading')));
  await p.close();

  const all = s.tabs.Students;
  s.tabs.Students = [['#REF!']]; s.fresh();
  p = await c.open(home + '?k=' + ONE);
  ok('a broken student list doesn\'t erase phones', await text(p, '#display-name') === 'Test Student One' && await saved(p) === ONE);
  await p.close();
  s.tabs.Students = all; s.fresh();

  p = await c.open(home + '?k=' + TWO);
  ok('someone else\'s link takes over the phone', await text(p, '#display-name') === 'Test <b>Two</b>' && await saved(p) === TWO &&
    await p.evaluate(function (k) { return !localStorage.getItem('hms_local_student_v24_' + k); }, ONE));
  await p.close();
  s.tabs.Students = [all[0], all[1]]; s.fresh();
  p = await c.open(home + '?k=' + TWO);
  ok('a removed student loses the data', /Access Denied/.test(await text(p, '#app-loading')) && !await p.locator('#main-app').isVisible() && await saved(p) === null);
  await p.close();
  s.tabs.Students = all; s.fresh();

  // ---- what the server lets the page do
  ok('no key, no data', s.call('', 'load').data.student.success === false && !s.call('', 'leaderboards').ok && !s.call('', 'saveTitle', {}).ok);
  ok('only listed functions can be called', ['warmUpGlobalCaches', 'doGet', 'constructor', '__proto__', ''].every(function (f) { return s.call(ONE, f).ok === false; }));
  ok('a locked emoji, or a word with no root, is refused', ['🏆', 'Brave', ''].every(function (t) { return /unlocked/.test(s.call(ONE, 'saveTitle', { prefix: t, root: '' }).msg); }));
  ok('a locked title is refused', /unlocked/.test(s.call(ONE, 'saveTitle', { prefix: 'Locked', root: 'Student' }).msg) && s.tabs.Log_Titles.length === 3);
  ok('answers never include keys or a roommate\'s email', !/1{32}|2{32}|two@/.test(JSON.stringify(s.call(ONE, 'load'))));
  ok('junk requests get an error', JSON.parse(s.post('{')).ok === false && JSON.parse(s.post('null')).ok === false);

  // ---- the ticker
  s.tabs.Settings = [['trip_active', 'FALSE'], ['Trip Start Date', new Date('2030-06-03T04:00:00Z')]]; s.fresh();
  ok('the server sends the first day of the trip', s.call(ONE, 'load').data.student.settings.tripStart === '2030-06-03');
  s.tabs.Settings[1][1] = '6/3/30'; s.fresh();
  ok('typed as text too', s.call(ONE, 'load').data.student.settings.tripStart === '2030-06-03');
  p = await c.newPage();
  await p.clock.install({ time: new Date('2030-06-03T08:30:00') });
  await p.goto(home + '?k=' + ONE);
  const seen = [];
  for (let i = 0; i < 12; i++) { await p.clock.runFor(4000); seen.push(await text(p, '#ticker-content')); }
  ok('the ticker follows the clock and the itinerary', /Good morning/.test(seen.join()) && /Up Next: *9:00 AM - Zoo & Garden/.test(seen.join().replace(/\s+/g, ' ')) && !/Other bus/.test(seen.join()), seen);
  await p.clock.setSystemTime(new Date('2030-06-03T16:30:00'));
  for (let i = 0; i < 20; i++) { await p.clock.runFor(4000); seen.push(await text(p, '#ticker-content')); }
  ok('scores show in the afternoon, with names as text', /DC TRIVIA LEADERS[^]*Test <b>Two<\/b>/i.test(seen.join()), seen);
  await p.close();

  // ---- a new version
  p = await c.open(home + '?k=' + ONE);
  await p.close();
  web.version = 'v2'; web.extra = '\nwindow.NEW_VERSION = true;';
  p = await c.open(home + '?k=' + ONE);
  await p.waitForTimeout(1500);
  await p.close();
  await c.signal(false);
  p = await c.open(home + '?k=' + ONE);
  ok('a new version arrives by the next open, and works with no signal', await p.evaluate(function () { return window.NEW_VERSION === true; }) && await text(p, '#display-name') === 'Test Student One');
  ok('old copies are cleaned up', await p.evaluate(async function () { return (await caches.keys()).sort().join(); }) === 'student-v2');
  await c.close();

  // ---- the old address
  const url = 'https://example.github.io/app/student/';
  const without = makeServer();
  const after = makeServer({ APP_URL: url });
  ok('without APP_URL there is no link to send, and the old address gives none', without.run('portalLink_("x")') === '' && /ask Mr/.test(without.page({ k: ONE })) && !without.page({ k: ONE }).includes(ONE));
  ok('emails use the hosted page', after.run('portalLink_("x")') === url + '?k=x' && /Opens without signal/.test(after.run('getMagicLinkEmailHtml_("A","x")')));
  ok('a cut-off old link says so', /incomplete or out of date/.test(after.page({ k: 'short' })));
  ok('and the old address points there, key included', after.page({ k: ONE }).includes('href="' + url + '?k=' + ONE + '"'));

  await browser.close();
  site.close();
  console.log(bad ? bad + ' FAILED' : 'All passed');
  process.exit(bad ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
