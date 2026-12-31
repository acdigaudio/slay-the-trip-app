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
    Log_Titles: [['When', 'Name', 'Adj', 'Root']],
    Error_Log: [['When', 'Name', 'Error']]
  }, props || {});
  Object.assign(s.trip, { on: 'Yes', demoDay: 'Monday', Trivia: 'https://script.google.com/macros/s/GAME/exec' });
  s.game = function (name, rows) { s.addBook(s.run('SCORE_SHEETS.' + name), rows ? { Scores: rows } : {}); };
  s.addBook(s.run('PEOPLE_SHEETS.portal'), { Itinerary: s.tabs.Itinerary });
  helpers.addScores(s, [['two@example.org', 'Trivia', 40]]);
  s.fresh = function () { s.mem.clear(); s.addBook(s.run('PEOPLE_SHEETS.portal'), Object.assign({ Itinerary: s.tabs.Itinerary }, s.portal)); };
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
    return document.fonts.check('24px "Material Symbols Outlined"') && icon.width < 40 && ['header img', '#nav-home img', '#about-modal img'].every(function (q) { return document.querySelector(q).naturalWidth > 0; });
  }));
  await p.click('header [data-do=openAbout]');
  await p.waitForTimeout(500);
  ok('tapping the logo shows the version notes, even with no signal', /Monumental Student\s+Version \d+\.\d+[\s\S]*What's new[\s\S]*Credits/.test(await text(p, '#about-modal')));
  await shot(p, 'about');
  await p.click('#about-modal button[data-do=closeAbout]');
  await p.waitForTimeout(500);
  ok('and they close', !(await p.locator('#about-modal').isVisible()));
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
  ok('a game not on the phone yet says it needs a signal', /needs a signal the first time/.test(await text(p, '#toast-container')) && !await p.locator('#game-overlay').isVisible());
  await p.click('[data-do=openLeaderboardDrawer]');
  await p.waitForTimeout(400);
  await p.click('[data-do=setBoard][data-arg2=Trivia]');
  ok('and says there\'s no signal', /No signal\. These are the last ones/.test(await text(p, '#toast-container')), await text(p, '#toast-container'));
  ok('leaderboards show the last scores', /Test <b>Two<\/b>/.test(await text(p, '#drawer-boards')), await text(p, '#drawer-boards'));
  await p.waitForTimeout(200); await shot(p, 'boards');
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
  ok('blank emoji rows and locked ones are left out of the menu', (await p.locator('#emoji-select option').allTextContents()).join() === '😊');
  ok('a title to earn says how', /🏆 EMOJI/i.test(await p.locator('#titles-to-earn').textContent()));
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
  // The log has the emoji in the adjective column and a blank root
  s.tabs.Log_Titles.push([new Date(), 'Test Student One', '😊', '']); s.fresh();
  ok('the sheet copy shows only the emoji too', JSON.stringify(s.call(ONE, 'load').data.student.currentTitle) === '{"prefix":"😊","root":""}');
  ok('and so do roommates', s.call(TWO, 'load').data.student.roommates[0].title === '😊');
  await p.click('#manual-refresh-btn');
  await p.waitForTimeout(600);
  ok('refresh works and clears the badge', /up to date/.test(await text(p, '#toast-container')) && !await p.locator('#offline-badge').isVisible());
  await p.click('#nav-games');
  await p.waitForTimeout(400);
  await p.click('[data-do=launchGame][data-arg2=Trivia]');
  await p.waitForTimeout(500);
  ok('a game opens inside the app, from this site', /DC Trivia/.test(await p.frameLocator('#game-frame').locator('#play').innerText()) && /\/games\/trivia\/$/.test(await p.evaluate(function () { return new URL(document.getElementById('game-frame').src).pathname; })));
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
  // Google turns phones away when too many open at once
  const rush = await helpers.phone(browser, s, ok);
  rush.portal = true;
  await rush.addInitScript(function () { Math.random = function () { return 0; }; }); // the shortest waits
  p = await rush.open(home + '?k=' + ONE);
  ok('a phone that\'s turned away keeps loading at first', !/Still Connecting/.test(await text(p, '#app-loading')));
  await p.waitForTimeout(4000);
  ok('then says it will keep trying', /Still Connecting.*keep trying by itself/s.test(await text(p, '#app-loading')), await text(p, '#app-loading'));
  await shot(p, 'busy');
  rush.portal = false;
  ok('and opens by itself when there\'s room', await p.waitForFunction(function () { return document.getElementById('display-name').textContent === 'Test Student One'; }, null, { timeout: 15000 }).then(function () { return true; }, function () { return false; }) && !await p.locator('#app-loading').isVisible());
  await rush.close();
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
  ok('a locked title is refused', /unlocked/.test(s.call(ONE, 'saveTitle', { prefix: 'Locked', root: 'Student' }).msg) && s.tabs.Log_Titles.length === 4);
  ok('answers never include keys or a roommate\'s email', !/1{32}|2{32}|two@/.test(JSON.stringify(s.call(ONE, 'load'))));
  ok('junk requests get an error', JSON.parse(s.post('{')).ok === false && JSON.parse(s.post('null')).ok === false);

  // ---- chaperones on the leaderboards
  {
    const g = makeServer();
    helpers.addScores(g, [
      ['two@example.org', 'Trivia', 40, '', 1, 'Two'], ['Pat@example.org', 'Trivia', 50, '', 1, 'Pat Example'], ['sam@example.org', 'Trivia', 30, '', 1, 'Sam Example'],
      ['kim@example.org', 'Trivia', 20, '', 1, 'Kim Example'], ['pat@example.org', 'Wordly', 3, 'Easy', 1, 'Pat Example']]);
    const boards = function () { g.fresh(); return g.call(ONE, 'leaderboards').data; };
    const buses = function (b) { return b.Trivia.map(function (e) { return e.name + ' ' + e.bus; }).join(); };
    const without = boards();
    ok('leaderboards work without the chaperone spreadsheet', buses(without) === 'Pat Example --,Test <b>Two</b> 1,Sam Example --,Kim Example --', without.Trivia);
    g.portal = { Chaperones: [['Name', 'Email', 'Bus', 'Bus Override', 'Key'],
      ['Pat Example', 'pat@example.org', '2', '', '3'.repeat(32)], ['Sam Example', 'Sam@example.org', '2', '4', ''], ['Kim Example', 'kim@example.org', '', '', '']] };
    const b = boards();
    ok('chaperones show the bus their students are on, and an override wins', buses(b) === 'Pat Example 1,Test <b>Two</b> 1,Sam Example 4,Kim Example --' && b.Wordly_Easy[0].bus === '1', b.Trivia);
    ok('bus totals are still students only', b.Trivia_Buses.map(function (x) { return x.bus + ':' + x.total + ':' + x.count; }).join() === '1:40:1' && !b.Wordly_Easy_Buses.length, b.Trivia_Buses);
    ok('leaderboards never include emails or keys', !/@|3{32}/.test(JSON.stringify(b)));
  }

  // ---- titles earned in the games
  {
    const g = makeServer();
    const one = 'one@example.org', two = 'two@example.org';
    const at = function (day, h) { return new Date('2027-06-0' + day + 'T' + (h || '14') + ':00:00Z'); };
    g.tabs['Master Titles'] = [['Title Name', 'Type', 'Unlock Category', 'Threshold', 'Secret'],
      ['Tired', 'Adj', '', '', ''], ['Student', 'Root', '', '', ''],
      ['Flawless', 'Adj', 'Trivia Best Day', 'Get 10 right in one day', ''], ['Loyal', 'Adj', 'Trivia Days', 'Play on 2 days', ''],
      ['Comeback Kid', 'Root', 'Trivia Comeback', 'Beat your last score by 3', 'Yes'], ['Bus Hero', 'Root', 'Bus Trivia', 'Your bus earns 16 pts', ''],
      ['Wordsmith', 'Root', 'Wordly Solved', 'Solve 5 puzzles', ''], ['Fearless', 'Adj', 'Wordly Hard', 'Solve 1 hard puzzle', ''],
      ['Triple Threat', 'Root', 'Wordly Sweep', 'On 1 day, solve all three', ''], ['Mind Reader', 'Root', 'Wordly Fewest', 'Solve one in 2 guesses', 'TRUE'],
      ['Clutch', 'Adj', 'Wordly Last Guess', 'Solve 1 on your last guess', 'yes'], ['Speechless', 'Adj', 'Wordly Missed', 'Miss 1 puzzle', 'yes'],
      ['Curator', 'Root', 'Artifact Score', 'Score 15', ''], ['Relentless', 'Adj', 'Artifact Records', 'Set 2 records', ''],
      ['Avant-Garde', 'Adj', 'Artsy Stages', 'Finish 2 art shows', ''], ['🤑', 'Emoji', 'Artsy Auctions', 'Sell 1 piece', ''],
      ['Popular', 'Adj', 'Artsy Likes', 'Get 2 likes', ''], ['Art Critic', 'Root', 'Artsy Fan', 'Like 1 piece', ''],
      ['Trailblazer', 'Root', 'Trail Trips', 'Finish 1 trip', ''], ['Sightseer', 'Root', 'Trail Sites', 'See 10 sites', ''], ['Thrifty', 'Adj', 'Trail Money', 'Get home with $50 after 5 sites', ''],
      ['Stranded', 'Adj', 'Trail Stranded', 'Lose 1 trip', 'yes'], ['Legendary', 'Adj', 'Games  Played', 'Play 5 games', ''],
      ['Typo', 'Adj', 'Wordly Solvd', 'Solve 1', ''], ['No Number', 'Adj', 'Wordly Solved', 'Solve some', ''],
      ['Quiet Friend', 'Root', 'Admin', 'Test <b>Two</b>', '']];
    g.game('Trivia', [['Time', 'Name', 'Email', 'Score', 'Day', 'Answers'], [at(1), 'x', one, 6, 'Monday', ''], [at(2), 'x', one, 10, 'Tuesday', '']]);
    g.game('Wordly', [['Time', 'Name', 'Email', 'Score', 'Day', 'Difficulty'], [at(1), 'x', one, 2, 'Monday', 'easy'], [at(1), 'x', one, 6, 'Monday', 'medium'], [at(1), 'x', 'ONE@example.org ', 4, 'Monday', 'hard'], [at(2), 'x', one, 'X', 'Tuesday', 'easy']]);
    g.game('Artifact', [['Time', 'Name', 'Email', 'Score', 'Accuracy'], [at(1), 'x', one, 4, 57], [at(1), 'x', one, 15, 83]]);
    g.game('Artsy', [['Time', 'Name', 'Email', 'Score', 'Title', 'Image', 'Liked By', 'Likes'], ['2027-06-01T14:00:00Z', 'x', one, 5e9, 'The Sad Dream of Toast (High School)', '', 'two@example.org,one@example.org', 2]]);
    g.game('Trail', [['Time', 'Name', 'Email', 'Completed', 'Seconds', 'Morale', 'Sites', 'Souvenirs', 'Round Trip', 'Money'], [at(1), 'x', one, true, 300, 80, 10, 1, 1, 12], [at(1), 'x', one, true, 300, 80, 4, 1, 2, 90], [at(1), 'x', two, false, '', 0, 12, 5, 0, 60]]);
    const of = function (key) { const m = g.call(key, 'load').data.student.masterTitles; return m.prefixes.concat(m.roots, m.emojis); };
    const got = function (list) { return list.filter(function (t) { return t.unlocked && t.group; }).map(function (t) { return t.name; }).sort().join(); };
    const mine = of(ONE), theirs = of(TWO);
    ok('titles unlock from what was done in the games', got(mine) === ['Avant-Garde', 'Bus Hero', 'Clutch', 'Comeback Kid', 'Curator', 'Fearless', 'Flawless', 'Legendary', 'Loyal', 'Mind Reader', 'Popular', 'Relentless', 'Sightseer', 'Speechless', 'Trailblazer', 'Triple Threat'].sort().join(), got(mine));
    ok('and only for the player who did it', got(theirs) === 'Art Critic,Bus Hero,Quiet Friend,Stranded', got(theirs));
    const find = function (list, name) { return list.find(function (t) { return t.name === name; }); };
    ok('the hint and how far along', find(mine, 'Wordsmith').hint === 'Solve 5 puzzles' && find(mine, 'Wordsmith').now === 3 && find(mine, 'Wordsmith').need === 5, find(mine, 'Wordsmith'));
    const sent = JSON.stringify(mine) + JSON.stringify(theirs.filter(function (t) { return !t.unlocked; }));
    ok('phones never get a secret\'s name or how to earn it', !/Stranded|Lose 1/.test(JSON.stringify(mine)) && !/Mind Reader|2 guesses/.test(JSON.stringify(theirs)) && theirs.filter(function (t) { return t.name === '???'; }).length === 4);
    ok('or who was given a title', !/Two/.test(sent) && find(mine, 'Quiet Friend').hint === 'Given by a chaperone');
    ok('an earned title can be saved, a locked one or ??? can\'t', g.call(ONE, 'saveTitle', { prefix: 'Clutch', root: 'Triple Threat' }).ok && !g.call(ONE, 'saveTitle', { prefix: 'Thrifty', root: 'Student' }).ok && !g.call(TWO, 'saveTitle', { prefix: '???', root: 'Student' }).ok);
    g.addBook(g.run('SCORE_SHEETS.Trail'), { Runs: [['Email']] }); g.fresh();
    ok('a game nobody has played yet is fine', !/Trailblazer/.test(got(of(ONE))) && /Curator/.test(got(of(ONE))));
    g.run('SCORE_SHEETS.Artifact = "GONE"'); g.fresh();
    ok('a game that can\'t be read only locks its own titles', !/Curator/.test(got(of(ONE))) && /Fearless/.test(got(of(ONE))));
    g.trip.on = 'No'; g.fresh();
    ok('nothing is earned before the trip', got(of(ONE)) === '');
    // On the phone
    g.trip.on = 'Yes'; g.run('SCORE_SHEETS.Artifact = "BACK"'); g.addBook('BACK', {}); g.fresh();
    const gc = await helpers.phone(browser, g, ok);
    const q = await gc.open(home + '?k=' + ONE);
    ok('the first open doesn\'t announce old titles', !/New title/.test(await text(q, '#toast-container')));
    await q.click('[data-do=openTitleModal]');
    await q.locator('details[data-group=Wordly] summary').click();
    ok('the list shows hints, progress and secrets', /Solve 5 puzzles/.test(await text(q, 'details[data-group=Wordly]')) && /3\/5/.test(await text(q, 'details[data-group=Wordly]')) && /\?\?\?/.test(await text(q, '#titles-to-earn').then(async function () { return q.locator('#titles-to-earn').textContent(); })));
    await q.waitForTimeout(400);
    await q.locator('details[data-group=Wordly]').scrollIntoViewIfNeeded();
    await q.evaluate(function () { const m = document.getElementById('title-modal-content'); m.scrollTop = document.getElementById('titles-to-earn-box').offsetTop - 20; });
    await q.waitForTimeout(200);
    await shot(q, 'titles-to-earn');
    await q.evaluate(function () { document.querySelector('#title-modal-content [data-do=closeTitleModal]').click(); });
    await q.waitForTimeout(400);
    g.game('Wordly', [['Time', 'Name', 'Email', 'Score', 'Day', 'Difficulty']].concat([1, 2, 3, 4, 5].map(function (n) { return [at(1), 'x', one, 2, 'Monday', 'hard']; }))); g.fresh();
    await q.click('#manual-refresh-btn');
    await q.waitForTimeout(700);
    ok('a new title is announced', /New title: Wordsmith/.test(await text(q, '#toast-container')), await text(q, '#toast-container'));
    await gc.close();
  }

  // ---- the ticker
  Object.assign(s.trip, { on: 'No', demoDay: '', start: new Date('2030-06-03T04:00:00Z') }); s.fresh();
  ok('the server sends the first day of the trip', s.call(ONE, 'load').data.student.settings.tripStart === '2030-06-03');
  s.trip.start = '6/3/30'; s.fresh();
  ok('typed as text too', s.call(ONE, 'load').data.student.settings.tripStart === '2030-06-03');
  p = await c.newPage();
  await p.clock.install({ time: new Date('2030-06-03T08:30:00') });
  await p.goto(home + '?k=' + ONE);
  await p.evaluate(function () { window.animated = new Set(); document.getElementById('ticker-content').addEventListener('transitionrun', function (e) { if (e.target === this) window.animated.add(e.propertyName); }); });
  const seen = [];
  for (let i = 0; i < 12; i++) { await p.clock.runFor(4000); seen.push(await text(p, '#ticker-content')); }
  ok('the ticker follows the clock and the itinerary', /Good morning/.test(seen.join()) && /Up Next *9:00 AM · Zoo & Garden/i.test(seen.join().replace(/\s+/g, ' ')) && !/Other bus/.test(seen.join()), seen);
  await p.clock.setSystemTime(new Date('2030-06-03T16:30:00'));
  for (let i = 0; i < 20; i++) { await p.clock.runFor(4000); seen.push(await text(p, '#ticker-content')); }
  const animated = await p.evaluate(function () { return Array.from(window.animated); });
  ok('messages fade in at their final size', animated.includes('opacity') && !animated.includes('font-size'), animated);
  ok('scores show in the afternoon, with names as text', /DC TRIVIA LEADERS[^]*Test <b>Two<\/b>/i.test(seen.join()), seen);
  await p.close();

  // A demo day saved on the phone before the trip, with no signal since. The server's clock isn't on the trip, so it still sends it.
  s.trip.demoDay = 'Wednesday'; s.fresh();
  ok('before the trip, the server sends the demo day', s.call(ONE, 'load').data.student.settings.demoDay === 'Wednesday');
  p = await c.newPage();
  await p.clock.install({ time: new Date('2030-06-03T08:30:00') });
  await p.goto(home + '?k=' + ONE);
  const real = [];
  for (let i = 0; i < 12; i++) { await p.clock.runFor(4000); real.push(await text(p, '#ticker-content')); }
  ok('on the trip, the phone goes by the real day even so', /Up Next *9:00 AM · Zoo & Garden/i.test(real.join().replace(/\s+/g, ' ')) && await p.evaluate(function () { return getTripDay() === 'Monday' && dayOfTrip() === 0; }), real);
  await p.clock.setSystemTime(new Date('2030-06-01T08:30:00'));
  ok('and before it, by the demo day', await p.evaluate(function () { return getTripDay() === 'Wednesday' && dayOfTrip() === 2; }));
  await p.close();
  s.trip.demoDay = ''; s.fresh();

  // ---- the weather comes straight to the phone
  ok('the server never fetches the weather', !('weather' in s.call(ONE, 'load').data.ticker));
  const ticks = async function (p) { const all = []; for (let i = 0; i < 12; i++) { await p.clock.runFor(4000); all.push(await text(p, '#ticker-content')); } return all.join().replace(/\s+/g, ' '); };
  const morning = async function () { const q = await c.newPage(); await q.clock.install({ time: new Date('2030-06-03T08:30:00') }); await q.goto(home + '?k=' + ONE); await q.waitForTimeout(500); return q; };
  p = await morning();
  let said = await ticks(p);
  ok('no weather, no trouble', /Good morning/.test(said) && !/WASHINGTON DC/i.test(said), said);
  await p.close();
  c.weather = { temperature: 71.6, weathercode: 0 };
  p = await morning();
  said = await ticks(p);
  ok('the ticker shows the weather', /72° WASHINGTON DC \S+ 72° HANOVER/i.test(said), said);
  await p.close();
  await c.signal(false);
  p = await morning();
  ok('and keeps it with no signal', /72° WASHINGTON DC/i.test(await ticks(p)));
  await p.clock.setSystemTime(new Date('2030-06-03T13:00:00'));
  await ticks(p);
  ok('until it\'s old', !/WASHINGTON DC/i.test(await ticks(p)));
  await p.close();
  await c.signal(true);
  // ---- the Ticker tab, sunset and riddles
  s.tripTabs.Ticker = [['When', 'Heading', 'Message', 'Who'], ['Now', 'From the front', 'Back by <b>2:15</b>!', ''], ['6/3', 'On this day in 1965', 'A spacewalk.', ''], ['', '', 'Staff only', 'Chaperones']]; s.fresh();
  c.daily = { time: ['2030-06-03'], sunset: ['2030-06-03T20:31'], precipitation_probability_max: [10] };
  p = await c.newPage(); await p.clock.install({ time: new Date('2030-06-03T17:00:00') }); await p.goto(home + '?k=' + ONE); await p.waitForTimeout(500);
  said = '';
  for (let i = 0; i < 4; i++) said += await ticks(p);
  ok('the live line, with its heading, as text', /campaign From the front Back by <b>2:15<\/b>!/i.test(said), said);
  ok('the day\'s messages, and sunset', /On this day in 1965 A spacewalk\./i.test(said) && /Sunset is at 8:31 tonight\./.test(said) && !/Staff only/.test(said), said);
  ok('riddles and their answers', /(Riddle|This or that|Two truths and a lie) \S/i.test(said), said);
  ok('App Info credits the weather', /Weather by Open-Meteo\.com/.test(await p.evaluate(function () { return document.getElementById('about-modal').textContent; })));
  await p.close();
  delete s.tripTabs.Ticker; s.fresh();
  c.weather = null; c.daily = undefined;

  // ---- the itinerary follows the clock, with the chaperone app's timing
  const plans = s.tabs.Itinerary;
  s.tabs.Itinerary = [plans[0]].concat([['Monday', '9:00 AM', 'All', 'Drive'], ['Tuesday', '9:00 AM', 'All', 'Museum'], ['Tuesday', '9:30 AM', '2', 'Other stop'], ['Tuesday', '11:45 AM', '1', 'Lunch'], ['Tuesday', '11:45 AM', '2', 'Other lunch'], ['Tuesday', '1:00 PM', 'All', 'Capitol'], ['Wednesday', '9:00 AM', 'All', 'Zoo']].map(function (r) { return r.concat('', ''); }));
  s.fresh();
  p = await c.newPage();
  p.on('pageerror', function (e) { ok('no page errors', false, e.message); });
  await p.clock.install({ time: new Date('2030-06-04T11:15:00') });
  await p.goto(home + '?k=' + ONE);
  await p.waitForFunction(function () { return JSON.stringify(cachedItinerary).includes('Museum'); });
  await p.clock.runFor(1000);
  await p.evaluate(function () { document.getElementById('nav-itinerary').click(); });
  const states = function () { return p.evaluate(function () { return Array.from(document.querySelectorAll('.itin-card-wrapper'), function (w) { return w.dataset.eventName + ':' + (w.classList.contains('opacity-50') ? 'past' : w.querySelector('.itin-now-badge').classList.contains('hidden') ? '' : 'now'); }).join(); }); };
  ok('a long visit is still on now after two hours', await states() === 'Museum:now,Lunch:,Capitol:', await states());
  await p.evaluate(function () { document.getElementById('btn-itin-all').click(); });
  ok('all buses: each by its own plan', await states() === 'Museum:now,Other stop:now,Lunch:,Other lunch:,Capitol:', await states());
  await p.clock.runFor(31 * 60000);
  ok('it moves on by itself', await states() === 'Museum:past,Other stop:past,Lunch:now,Other lunch:now,Capitol:', await states());
  if (process.env.SHOTS) await shot(p, 'itinerary-now');
  await p.evaluate(function () { switchItineraryDay('Monday'); });
  ok('days gone by are greyed out', await states() === 'Drive:past', await states());
  await p.evaluate(function () { switchItineraryDay('Wednesday'); });
  ok('days to come aren\'t', await states() === 'Zoo:', await states());
  await p.close();
  p = await c.newPage();
  await p.clock.install({ time: new Date('2030-05-28T15:00:00') }); // a Tuesday before the trip
  await p.goto(home + '?k=' + ONE);
  await p.waitForFunction(function () { return JSON.stringify(cachedItinerary).includes('Museum'); });
  await p.clock.runFor(1000);
  await p.evaluate(function () { document.getElementById('nav-itinerary').click(); });
  ok('nothing is greyed out before the trip', !/past|now/.test(await states()), await states());
  await p.close();
  s.tabs.Itinerary = plans; s.fresh();

  // ---- a new version
  p = await c.open(home + '?k=' + ONE);
  await p.close();
  web.version = 'v2'; web.extra = '\nwindow.NEW_VERSION = true;';
  p = await c.open(home + '?k=' + ONE);
  const isNew = function (name) { return p.waitForFunction(function (n) { return window[n] === true; }, name, { timeout: 6000 }).then(function () { return true; }, function () { return false; }); };
  ok('a new version shows the first time the app is opened', await isNew('NEW_VERSION'));
  web.version = 'v3'; web.extra += '\nwindow.NEWER_VERSION = true;';
  await p.waitForTimeout(500);
  await p.click('#nav-itinerary');
  await p.click('#manual-refresh-btn');
  await p.waitForFunction(async function () { return (await caches.keys()).includes('student-v3'); });
  await p.waitForTimeout(800);
  ok('it doesn\'t reload under someone using another screen', await p.evaluate(function () { return !window.NEWER_VERSION; }));
  await p.click('#nav-home');
  await p.click('#manual-refresh-btn');
  ok('tapping refresh on Home brings it in', await isNew('NEWER_VERSION'));
  await p.waitForTimeout(700);
  await p.close();
  await c.signal(false);
  p = await c.open(home + '?k=' + ONE);
  ok('a new version arrives, and works with no signal', await p.evaluate(function () { return window.NEW_VERSION === true; }) && await text(p, '#display-name') === 'Test Student One');
  const copies = await p.evaluate(async function () { return (await caches.keys()).sort().join(); });
  ok('old copies are cleaned up', copies === 'games-v3,student-v3', copies);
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
