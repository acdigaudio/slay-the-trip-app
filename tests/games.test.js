/*
 * Saves the games from the student app, cuts the signal, plays all five, and checks that
 * every score reaches the (made-up) sheets once when the signal is back. Runs the real
 * scripts from slay-the-trip, next to this repo, or SERVER_REPO.
 */
process.env.TZ = 'America/New_York';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { chromium } = require('playwright');
const helpers = require('./helpers');
const { site } = helpers;

const ONE = '1'.repeat(32);
const TWO = '2'.repeat(32);
const TUESDAY = new Date('2027-06-08T09:00:00-04:00').getTime();
const DAY = 86400000;
let bad = 0;
const ok = function (name, pass, extra) {
  console.log((pass ? 'ok   ' : 'FAIL ') + name + (pass || extra === undefined ? '' : ' ' + JSON.stringify(extra)));
  if (!pass) bad++;
};
const url = function (g) { return 'https://script.google.com/macros/s/' + g + '/exec'; };

// ---------------------------------------------------------------- the five scripts
let clock = TUESDAY - Date.now(); // the scripts say it's the trip's Tuesday, and the phones follow them
const roster = { Students: [['Student Name', 'Email', 'Key'], ['Ava One', 'one@example.org', ONE], ['Ben <i>Two</i>', 'two@example.org', TWO]] };

function makeGame(folder, tabs, props) {
  const s = helpers.makeServer(folder, tabs, Object.assign({}, props), { ROSTER: roster });
  const own = s.run("typeof GAME_SHEET_ID === 'string' ? GAME_SHEET_ID : ''");
  if (own) s.addBook(own, tabs);
  s.ctx.clock = function () { return clock; };
  vm.runInContext('{ const Real = Date; Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + clock()); } static now() { return Real.now() + clock(); } }; }', s.ctx);
  s.ask = function (key, fn, args) { return JSON.parse(s.post(JSON.stringify({ k: key, fn: fn, args: args }))); };
  s.scores = function () { return (tabs.Scores || []).slice(1); };
  return s;
}
const questions = [['Day', 'Question', 'Answer', 'False 1', 'False 2', 'False 3', 'More Info']];
['Monday', 'Tuesday', 'Wednesday', 'Thursday'].forEach(function (d) {
  [1, 2, 3].forEach(function (n) { questions.push([d, d + ' question ' + n + '?', 'Right & true ' + n, 'Wrong A', 'Wrong B', 'Wrong C', n === 1 ? 'Because <b>reasons</b>.' : '']); });
});
const S = {
  Artsy: makeGame('ArtsyIdler', {}),
  Artifact: makeGame('ArtifactInvestigator', {}),
  Trivia: makeGame('DCTrivia', { 'Trivia Questions': questions, Scores: [['Time', 'Name', 'Email', 'Score', 'Day', 'Answers'], [new Date(TUESDAY - DAY), 'Ben <i>Two</i>', 'two@example.org', 3, 'Monday', '']] }),
  Wordly: makeGame('Wordly', { Scores: [['Time', 'Name', 'Email', 'Score', 'Day', 'Difficulty'], [new Date(TUESDAY - DAY), 'Ava One', 'one@example.org', 4, 'Monday', 'easy']] }),
  HMS2DC: makeGame('HMS2DC', {})
};
let siAsks = 0;
S.Artifact.ctx.UrlFetchApp = { fetchAll: function (asks) {
  siAsks += asks.length;
  return asks.map(function (a) {
    const museum = /unit_code%3A(\w+)/.exec(a.url)[1], start = Number(/start=(\d+)/.exec(a.url)[1]), count = Number(/rows=(\d+)/.exec(a.url)[1]);
    const rows = Array.from({ length: count }, function (x, i) {
      const n = museum + '-' + (start + i);
      return { id: n, title: i === 5 ? 'A nude study' : 'Treasure ' + n, content: { descriptiveNonRepeating: { record_link: 'https://n2t.net/' + n, online_media: { media: [{ content: 'http://ids.si.edu/ids/deliveryService?id=' + n }] } }, freetext: { date: [{ content: '1901' }] } } };
    });
    return { getResponseCode: function () { return 200; }, getContentText: function () { return JSON.stringify({ response: { rowCount: 5000, rows: rows } }); } };
  });
} };
const files = {};
Object.assign(S.Artsy.ctx, {
  MimeType: { PNG: 'image/png' },
  DriveApp: {
    getFolderById: function () { return { createFile: function (b) { const id = 'file' + Object.keys(files).length; files[id] = b; return { getId: function () { return id; } }; } }; },
    getFileById: function (id) { return { setTrashed: function () { delete files[id]; } }; }
  }
});
Object.assign(S.Artsy.ctx.Utilities, { base64Decode: function (t) { return Array.from(Buffer.from(t, 'base64')); }, newBlob: function (b, t, n) { return { name: n }; } });

function makeStudent() {
  const s = helpers.makeServer('Student', {
    Students: [['Student Name', 'Email', 'Key', 'Room #', 'Bus #', 'Chaperone', 'Roommates'], ['Ava One', 'one@example.org', ONE, '101', '1', 'Pat', '']],
    'Master Titles': [['Title Name', 'Type', 'Unlock Category', 'Threshold']], Itinerary: [['Date', 'Time', 'Bus', 'Item', 'Notes', 'Address']],
    Log_Titles: [['When', 'Name', 'Adj', 'Root']]
  }, {});
  s.trip.on = 'Yes';
  Object.keys(S).forEach(function (g) { s.trip[g] = url(g); });
  return s;
}

(async function () {
  await new Promise(function (r) { site.listen(0, r); });
  const base = 'http://localhost:' + site.address().port + '/';
  const browser = await chromium.launch();
  const shot = async function (p, name) { if (process.env.SHOTS) { await p.waitForTimeout(350); await p.screenshot({ path: process.env.SHOTS + '/' + name + '.png' }); } };
  const until = async function (what, ms) { for (let t = 0; t < (ms || 15000); t += 200) { if (await what()) return true; await new Promise(function (r) { setTimeout(r, 200); }); } return false; };
  const newPhone = async function () {
    const c = await helpers.phone(browser, makeStudent(), ok);
    Object.keys(S).forEach(function (g) { c.servers[url(g)] = S[g]; });
    c.photos = function (u) { return '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#a16207"/><text x="20" y="150" fill="#fff">' + /id=([\w-]+)/.exec(u)[1] + '</text></svg>'; };
    return c;
  };

  // ---------------------------------------------------------------- the files a phone saves
  const sw = fs.readFileSync(path.join(__dirname, '..', 'games', 'sw.js'), 'utf8');
  const listed = Array.from(sw.slice(0, sw.indexOf('const PREFIX')).matchAll(/'([^']+)'/g), function (m) { return m[1]; }).filter(function (f) { return f !== 'dev'; });
  const real = [];
  (function walk(dir, at) { fs.readdirSync(dir, { withFileTypes: true }).forEach(function (f) { if (f.isDirectory()) walk(path.join(dir, f.name), at + f.name + '/'); else real.push(at + f.name); }); })(path.join(__dirname, '..', 'games'), '');
  const need = real.filter(function (f) { return !/^sw\.js$|LICENSE$/.test(f); }).map(function (f) { return f.replace(/index\.html$/, ''); }).concat('games.js', 'health.js').sort();
  ok('sw.js lists every file in the games folder', JSON.stringify(listed.slice().sort()) === JSON.stringify(need), need.filter(function (f) { return !listed.includes(f); }));
  const wordsHere = vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'games', 'artsy', 'data.js'), 'utf8') + ';JSON.stringify(TITLE_WORDS)');
  ok('Artsy Idler has the same title words here and in its script', wordsHere === S.Artsy.run('JSON.stringify(TITLE_WORDS)'));

  // ---------------------------------------------------------------- breakfast
  const c = await newPhone();
  let p = await c.open(base + 'student/?k=' + ONE);
  await p.click('#nav-games');
  const note = function () { return p.locator('#games-note').innerText(); };
  const saved = function () { return helpers.gamesSaved(p, ['Artsy', 'Artifact', 'Trivia', 'Wordly', 'HMS2DC']); };
  ok('the games are saved, and the Games screen says nothing about it', await until(saved) && await note() === '', await note());
  await shot(p, 'student-games');
  const photos = function () { return p.evaluate(async function () { return (await (await caches.open('photos-games')).keys()).length; }); };
  ok('the artifacts\' photos are saved', await until(async function () { return await photos() >= 40; }, 20000), await photos());
  ok('with few calls to the Smithsonian', siAsks <= 27, siAsks);
  ok('saving ahead doesn\'t count as playing', !S.Wordly.run('Object.keys(JSON.parse(CacheService.getScriptCache().get("h_box0") || "{\\"seen\\":{}}").seen).length'));
  await p.close();

  // ---------------------------------------------------------------- no signal: each game, from the app
  await c.signal(false);
  p = await c.open(base + 'student/?k=' + ONE);
  await p.click('#nav-games');
  await p.waitForTimeout(500);
  let f;
  const inGame = function (js, arg) { return p.frames().find(function (x) { return /\/games\//.test(x.url()); }).evaluate(js, arg); };
  const openGame = async function (g) {
    f = p.frameLocator('#game-frame');
    await p.click('[data-do=launchGame][data-arg2=' + g + ']');
    await f.locator('.play-start .play-button').first().waitFor({ timeout: 8000 });
    await p.waitForTimeout(400);
    await shot(p, 'start-' + g);
  };
  const closeGame = async function () { await p.click('[data-do=closeGame]'); await p.waitForTimeout(500); };
  const card = function () { return f.locator('#play').innerText(); };

  await openGame('Wordly');
  ok('Wordly opens with no signal, and knows the player and the day', /Hi, Ava!/.test(await card()) && /Monday, Easy\s*Got it in 4/.test(await card()) && /4 letters/.test(await card()), await card());
  await f.locator('.play-button', { hasText: 'Easy' }).click();
  const type = async function (word) { for (const l of word) await f.locator('[data-key=' + l + ']').click(); await f.locator('[data-key=ENTER]').click(); await p.waitForTimeout(word.length * 200 + 400); };
  await type('MEET');
  const states = await inGame(function () { return Array.from(document.querySelectorAll('.tile')).slice(0, 4).map(function (t) { return t.dataset.state; }).join(); });
  ok('letters are marked right, wrong spot and not there', states === 'present,correct,absent,present', states);
  await shot(p, 'play-Wordly');
  await type('TERM');
  await f.locator('.play-result').waitFor();
  ok('the score is kept on the phone', /You got it/.test(await card()) && await until(async function () { return /saved on this phone/.test(await card()); }, 3000), await card());
  await shot(p, 'result-Wordly');
  await closeGame();
  await openGame('Wordly');
  ok('the same word can\'t be played twice', await f.locator('.play-button', { hasText: 'Easy' }).isDisabled() && /Tuesday, Easy\s*Got it in 2/.test(await card()), await card());
  await closeGame();

  await openGame('Trivia');
  await f.locator('.play-button', { hasText: 'Start' }).click();
  for (const pick of ['Right & true 1', 'Wrong A', 'Right & true 3']) {
    await f.locator('.choice', { hasText: pick }).click();
    await f.locator('.sheet.open').waitFor();
    await p.waitForTimeout(350);
    if (pick === 'Right & true 1') { ok('more info is text, not code', /Because <b>reasons<\/b>\./.test(await f.locator('#more').innerText())); await shot(p, 'play-Trivia'); }
    await f.locator('#next').click();
  }
  await f.locator('.play-result').waitFor();
  ok('Trivia adds up the score on the phone', /2 of 3/.test(await card()), await card());
  await f.locator('.play-button', { hasText: 'Leaderboard' }).click();
  ok('the last leaderboard still shows, with names as text', /Ben <i>Two<\/i>\s*3 pts/.test(await card()), await card());
  await f.locator('.play-button', { hasText: 'Back' }).click();
  ok('one try a day', await until(async function () { return /all set for today/.test(await card()); }, 3000) && !/Start today/.test(await card()), await card());
  await closeGame();

  await openGame('Artifact');
  await f.locator('.play-button', { hasText: 'Start' }).click();
  let right = 0;
  for (let wrong = 0; wrong < 3;) {
    await f.locator('#play').waitFor({ state: 'hidden' });
    await p.waitForTimeout(250);
    const q = await inGame(function () { return { answer: question.correctMuseum, options: question.options, seen: document.querySelector('#photo img').naturalWidth }; });
    if (!right && !wrong) ok('an artifact\'s photo shows with no signal', q.seen > 0);
    const guess = right < 2 ? q.answer : q.options.find(function (o) { return o !== q.answer; });
    if (guess === q.answer) right++; else wrong++;
    await f.getByRole('button', { name: guess, exact: true }).click();
    await f.locator('.sheet.open').waitFor();
    await p.waitForTimeout(350);
    if (right === 1 && !wrong) {
      await shot(p, 'play-Artifact');
      await f.locator('[data-do=openInfo]').click();
      ok('Learn more opens', /Treasure/.test(await f.locator('#info-title').innerText()));
      await f.locator('#info-close').click();
    }
    await f.locator('#next').click();
  }
  await f.locator('.play-result').waitFor();
  ok('a new best score', /new best score/.test(await card()) && /40%/.test(await card()), await card());
  await closeGame();

  await openGame('HMS2DC');
  await f.locator('.play-button', { hasText: 'Start' }).click();
  const lead = S.HMS2DC.run('TEACHERS.leader');
  ok('teachers\' names come from the script', await f.locator('#store-leader').innerText() === lead && await inGame(function () { return withNames('{leader} puts on a movie.'); }) === lead + ' puts on a movie.');
  await f.locator('#store-items-home button').nth(1).click();
  await f.locator('#embark-btn').click();
  await f.locator('[data-do=continueJourney]').click();
  await shot(p, 'play-HMS2DC');
  ok('the drive starts', /lurches forward/.test(await f.locator('#trail-log').innerText()));
  await closeGame();
  await openGame('HMS2DC');
  ok('a trip in progress is still there after closing the game', /Keep going/.test(await card()));
  await f.locator('.play-button', { hasText: 'Keep going' }).click();
  await inGame(function () { gameState.morale = 900; gameState.distanceLeg = 479; });
  await f.locator('[data-do=continueJourney]').click();
  await inGame(function () { while (gameState.sitesVisited.length < 3) { gameState.budget = 60; visitSite(gameState.offeredSites.find(function (x) { return !gameState.sitesVisited.includes(x.id); }).id, 'quick'); } });
  await f.locator('#board-home-btn').click();
  await inGame(function () { gameState.distanceLeg = 479; });
  await f.locator('[data-do=continueJourney]').click();
  ok('the bus gets home', await f.locator('#screen-arrival').isVisible());
  await f.locator('#playagain-btn').click();
  ok('and the next trip has its bonus', /Round Trip #2/.test(await f.locator('#ng-plus-line').innerText()));
  await closeGame();

  await openGame('Artsy');
  await f.locator('.play-button').first().click();
  ok('Artsy Idler starts with one screen, not two', !await f.locator('#stageIntro').isVisible());
  await f.locator('#flowerContainer').click();
  await p.waitForTimeout(300);
  ok('Artsy Idler plays, with its own fonts', await f.locator('#scoreDisplay').innerText() !== '0' && await inGame(async function () { await document.fonts.ready; return document.fonts.check('900 20px "Playfair Display"') && document.fonts.check('700 20px Outfit'); }));
  await shot(p, 'play-Artsy');
  const sell = async function (stage) {
    await inGame(function (stage) { state.prestigeCount = stage; state.points = state.stageEarned = (stage < 4 ? getPrestigeMax() : 1e6) + 1; updateUI(); openShow(); }, stage);
    await f.locator('#btnStartBidding').click();
    await inGame(function () { endAuction(); });
    await f.locator('#btnFinishAuction').click();
  };
  await sell(0);
  await f.locator('#stageIntro').waitFor({ timeout: 9000 });
  await f.locator('[data-do=choosePerk]').first().click();
  await f.locator('#startStage').click();
  ok('a show ends the stage and the next one starts', await inGame(function () { return state.prestigeCount; }) === 1);
  // Balance comes with this stage. Without it here, the game teaches it again and switches tabs in the middle of a tap.
  await inGame(function () { state.unlockedGallery = ['Dot', 'Line', 'Shape', 'Space', 'Color', 'Balance']; renderDrawingTools(); });
  await f.locator('#openTools').click();
  await f.locator('[data-tool-tab=Brush]').click();
  await f.locator('.tool-chip', { hasText: 'Line' }).first().click();
  ok('the tool buttons work', await inGame(function () { return drawSettings.tool; }) === 'Line');
  await f.locator('#closeTools').click();
  await f.locator('#openAuctionGallery').click();
  ok('the Gallery says it needs a signal', await until(async function () { return /needs a signal/.test(await f.locator('#auctionGalleryList').innerText()); }, 3000));
  await f.locator('#closeAuctionGallery').click();
  await sell(4);
  await p.waitForTimeout(5200);
  for (let i = 0; i < 4; i++) { // four more, without waiting for the sold screen each time
    await inGame(function () { openShow(); document.getElementById('btnStartBidding').click(); endAuction(); return submitAuctionSale(null); });
    await p.waitForTimeout(1200);
  }
  await p.waitForTimeout(4500);
  await sell(4);
  ok('a sixth auction piece asks which one to replace', await until(async function () { return await f.locator('#overwriteSelectList button').count() === 5; }, 3000));
  await f.locator('#overwriteSelectList button').first().click();
  await p.waitForTimeout(5200);
  await closeGame();

  ok('nothing reached the sheets yet', S.Wordly.scores().length === 1 && S.Trivia.scores().length === 1 && !S.Artifact.scores().length && !S.HMS2DC.scores().length && !S.Artsy.scores().length);
  ok('the Games screen says scores are waiting', await until(async function () { return /will send when/.test(await note()); }, 3000), await note());
  await shot(p, 'student-waiting');
  await p.close();

  // ---------------------------------------------------------------- signal again: just opening the app sends them
  clock += DAY; // the next morning
  await c.signal(true);
  p = await c.open(base + 'student/?k=' + ONE);
  await p.click('#nav-games');
  ok('the scores send themselves from the app', await until(async function () { return !/will send/.test(await note()) && S.Artsy.scores().length >= 6; }, 20000), await note());
  const dayOf = function (t) { return S.Wordly.ctx.dateKey_(t); };
  const w = S.Wordly.scores();
  ok('Wordly: once, on the day it was played', w.length === 2 && w[1][3] === 2 && w[1][4] === 'Tuesday' && dayOf(w[1][0]) === '2027-06-08', w);
  const t = S.Trivia.scores();
  ok('Trivia: graded by the script', t.length === 2 && t[1][3] === 2 && t[1][4] === 'Tuesday' && dayOf(t[1][0]) === '2027-06-08', t);
  const a = S.Artifact.scores();
  ok('Artifact Investigator: the best score', a.length === 1 && a[0][3] === 2 && a[0][4] === 40, a);
  const h = S.HMS2DC.scores();
  ok('The DC Trail: the finished trip', h.length === 1 && h[0][3] === true && h[0][6] === 3 && h[0][8] === 1, h);
  const art = S.Artsy.scores();
  ok('Artsy Idler: one show piece and five auction pieces', art.length === 6 && art.filter(function (r) { return / \(K-8\)$/.test(r[4]); }).length === 1 && Object.keys(files).length === 6, art);
  ok('and the player\'s progress', JSON.parse(S.Artsy.tabs.Progress[1][3]).state.prestigeCount === 4);

  // a phone that didn't hear the answer sends everything again
  const before = JSON.stringify(Object.keys(S).map(function (g) { return S[g].scores().length; }));
  Object.keys(S).forEach(function (g) { S[g].posts.filter(function (b) { return !/"fn":"(load|artifacts|gallery)"/.test(b); }).forEach(function (b) { S[g].ctx.doPost({ postData: { contents: b } }); }); });
  ok('a score sent twice counts once', JSON.stringify(Object.keys(S).map(function (g) { return S[g].scores().length; })) === before);

  await openGame('Wordly');
  ok('the next day has new words', await until(async function () { return !await f.locator('.play-button', { hasText: 'Easy' }).isDisabled(); }, 5000) && /Tuesday, Easy\s*Got it in 2/.test(await card()), await card());
  await closeGame();
  await openGame('Artsy');
  await f.locator('.play-button').first().click();
  await f.locator('#openAuctionGallery').click();
  ok('the Gallery loads', await until(async function () { return await f.locator('#auctionGalleryList .like-btn').count() === 6; }, 5000));
  await f.locator('#auctionGalleryList .like-btn').first().click();
  ok('a like is saved', await until(function () { return S.Artsy.scores()[0][7] === 1; }, 5000));
  await closeGame();
  await p.close();
  await c.close();

  // ---------------------------------------------------------------- another phone
  const d = await newPhone();
  p = await d.open(base + 'games/artsy/?k=' + ONE);
  ok('another phone has no address for the game until the app gives it one', /Trouble loading/.test(await p.locator('#play').innerText()));
  await p.close();
  p = await d.open(base + 'student/?k=' + ONE);
  await p.click('#nav-games');
  await until(saved);
  await openGame('Artsy');
  ok('Artsy Idler carries on from the save on the sheet', await inGame(function () { return state.prestigeCount; }) === 4);
  await closeGame();
  const wentBack = S.Trivia.post;
  S.Trivia.post = function () { return '<h1>Google is busy</h1>'; };
  await openGame('Trivia');
  await f.locator('.play-button', { hasText: 'Start' }).click();
  for (let i = 1; i < 4; i++) { await f.locator('.choice', { hasText: 'Right' }).click(); await f.locator('.sheet.open').waitFor(); await p.waitForTimeout(350); await f.locator('#next').click(); }
  await f.locator('.play-result').waitFor();
  ok('a game keeps going when its script is down', /3 of 3/.test(await card()));
  S.Trivia.post = wentBack;
  await closeGame();

  // the phone stops the app in the middle of fast tapping
  await openGame('Artsy');
  await f.locator('.play-button').first().click();
  const tapsBefore = await inGame(function () { return state.totalClicks; });
  await inGame(async function () {
    const paper = document.getElementById('flowerContainer');
    const box = paper.getBoundingClientRect();
    for (let i = 0; i < 300; i++) {
      paper.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: box.left + Math.random() * box.width, clientY: box.top + Math.random() * box.height }));
      if (i % 5 === 0) await new Promise(function (go) { setTimeout(go, 10); });
    }
  });
  ok('fast taps all count, and the score keeps up', await inGame(function () { return state.totalClicks; }) === tapsBefore + 300 && await until(function () { return inGame(function () { return document.getElementById('scoreDisplay').innerText === formatNumber(state.points); }); }, 2000));
  await p.waitForTimeout(5500);
  await p.goto('chrome://crash').catch(function () {});
  await p.close();
  // Once, on GitHub, the browser never answered right after its crash. Open it again then, as a person would.
  p = await d.open(base + 'student/?k=' + ONE, 10000).catch(function (e) {
    console.log('note the browser was stuck after the crash, so the app is opened again: ' + e.message.split('\n')[0]);
    return d.open(base + 'student/?k=' + ONE);
  });
  await p.click('#nav-games');
  await openGame('Artsy');
  ok('they\'re still there after the phone stops the game', await inGame(function () { return state.totalClicks; }) === tapsBefore + 300);
  ok('and the dashboard hears about it', await until(function () { return S.Artsy.posts.some(function (b) { return /stopped by itself/.test(b); }); }, 5000));
  await closeGame();
  ok('but not after closing it normally', await p.evaluate(function () { return localStorage.getItem('open-Artsy') === null; }));
  await d.close();

  // ---------------------------------------------------------------- paused from the dashboard
  clock += DAY; // Thursday, so there's a new Trivia
  const e = await newPhone();
  const portal = makeStudent();
  await e.route(function (u) { return u.href === 'https://script.google.com/macros/s/TEST/exec'; }, function (r) {
    return e.down ? r.abort() : r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: portal.post(r.request().postData()) });
  });
  const pause = function (g, on, list) { S[g].props.PAUSED_GAMES = on ? g : ''; if (list) portal.props.PAUSED_GAMES = on ? g : ''; };
  p = await e.open(base + 'student/?k=' + ONE);
  await p.click('#nav-games');
  await until(saved);
  const tile = function (g) { return p.locator('[data-do=launchGame][data-arg2=' + g + ']').innerText(); };
  const open2 = async function (g) { f = p.frameLocator('#game-frame'); await p.click('[data-do=launchGame][data-arg2=' + g + ']'); await f.locator('#play .play-button').first().waitFor(); };
  pause('Wordly', true, true);
  await p.close();
  p = await e.open(base + 'student/?k=' + ONE);
  await p.click('#nav-games');
  ok('a paused game says so on the list, and the others don\'t', await until(async function () { return /Paused for now/.test(await tile('Wordly')); }, 5000) && !/Paused/.test(await tile('Trivia')), await tile('Wordly'));
  await e.signal(false);
  await open2('Wordly');
  ok('it stays paused with no signal', /Paused for now/.test(await card()) && await f.locator('.play-button', { hasText: 'Easy' }).count() === 0, await card());
  await shot(p, 'paused-Wordly');
  await e.signal(true);
  await f.locator('.play-button', { hasText: 'Check again' }).click();
  await p.waitForTimeout(1500);
  ok('checking again keeps it paused', /Paused for now/.test(await card()));
  pause('Wordly', false, true);
  await f.locator('.play-button', { hasText: 'Check again' }).click();
  ok('and opens it once it\'s back', await until(async function () { return await f.locator('.play-button', { hasText: 'Hard' }).count() === 1; }, 5000), await card());
  await closeGame();
  ok('the list hears about it too', await until(async function () { return !/Paused/.test(await tile('Wordly')); }, 3000));
  await open2('Trivia');
  await f.locator('.play-button', { hasText: 'Start' }).click();
  pause('Trivia', true);
  for (let i = 1; i < 4; i++) { await f.locator('.choice', { hasText: 'Right' }).click(); await f.locator('.sheet.open').waitFor(); await p.waitForTimeout(350); await f.locator('#next').click(); }
  await f.locator('.play-result').waitFor();
  ok('a round that\'s under way can be finished', /3 of 3/.test(await card()));
  await until(function () { return S.Trivia.posts.some(function (b) { return /"fn":"save"/.test(b); }); }, 5000);
  await p.waitForTimeout(500);
  await f.locator('.play-button', { hasText: 'Done' }).click();
  ok('and then it\'s paused', await until(async function () { return /Paused for now/.test(await card()); }, 3000), await card());
  await closeGame();
  pause('Trivia', false);
  await open2('Artsy');
  await f.locator('.play-button').first().click();
  pause('Artsy', true);
  await inGame(function () { state.totalClicks++; autoSaveGame(); });
  ok('Artsy Idler has no end, so it stops where it is', await until(async function () { return await f.locator('.play-paused').count() === 1; }, 5000));
  pause('Artsy', false);
  await f.locator('.play-button', { hasText: 'Check again' }).click();
  ok('and carries on after', await until(async function () { return await f.locator('.play-start').count() === 1; }, 5000));
  const saves = function () { return S.Artsy.posts.filter(function (b) { return /"fn":"progress"/.test(b); }).length; };
  const savedBefore = saves();
  const wait = await inGame(function () {
    const real = window.setTimeout, waits = [];
    window.setTimeout = function (run, ms) { waits.push([run, ms]); };
    try { autosaveIn(1); waits.shift()[0](); } finally { window.setTimeout = real; }
    return waits.pop()[1] / 60000;
  });
  ok('it saves to the sheet by itself, then about 10 minutes later', wait >= 10 && wait <= 11 && await until(function () { return saves() > savedBefore; }, 5000), [wait, savedBefore, saves()]);
  await e.close();

  // ---------------------------------------------------------------- closed outside the trip
  clock = TUESDAY - 3 * DAY - Date.now(); // the Saturday before
  const g = await newPhone();
  await g.addInitScript(function () { const real = Date.now.bind(Date); Date.now = function () { return real() + Number(localStorage.getItem('test-shift') || 0); }; });
  const office = makeStudent();
  const settings = function (on, demo) { Object.assign(office.trip, { start: '6/7/2027', on: on, demoDay: demo || '' }); office.mem.clear(); };
  await g.route(function (u) { return u.href === 'https://script.google.com/macros/s/TEST/exec'; }, function (r) {
    return g.down ? r.abort() : r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: office.post(r.request().postData()) });
  });
  const reopen = async function () { if (p && !p.isClosed()) await p.close(); p = await g.open(base + 'student/?k=' + ONE); await p.click('#nav-games'); await p.waitForTimeout(700); };
  const look = async function (id) { f = p.frameLocator('#game-frame'); await p.click('[data-do=launchGame][data-arg2=' + id + ']'); await f.locator('.play-start, .play-closed').first().waitFor(); return card(); };
  settings('No');
  await reopen();
  const closed = function () { return p.locator('#games-closed').innerText(); };
  ok('before the trip, a line above the games says when they open', await until(saved) && await closed() === 'Games open on the first day of the trip, Monday, June 7.', await closed());
  ok('and each game keeps its own description', /Tap your way through art/.test(await tile('Artsy')), await tile('Artsy'));
  await shot(p, 'student-closed');
  await g.signal(false);
  await reopen();
  const shut = [];
  for (const id of Object.keys(S)) { if (/Monday, June 7/.test(await look(id)) && !await f.locator('#play .play-button').count()) shut.push(id); if (id === 'Trivia') await shot(p, 'closed-Trivia'); await closeGame(); }
  ok('all five games are closed, with no signal too', shut.length === 5, shut);
  await p.evaluate(function (ms) { localStorage.setItem('test-shift', ms); }, 2 * DAY);
  await reopen();
  ok('they open by themselves on the first day, with no signal', /5 letters/.test(await look('Wordly')) && await closed() === '', await card());
  await closeGame();
  await p.evaluate(function (ms) { localStorage.setItem('test-shift', ms); }, 6 * DAY);
  await reopen();
  ok('and close after the last day', /The trip is over/.test(await look('Artifact')), await card());
  await closeGame();
  await p.evaluate(function () { localStorage.removeItem('test-shift'); });
  await g.signal(true);
  settings('Yes', 'wednesday');
  await reopen();
  await until(async function () { return await closed() === ''; }, 5000);
  await look('Wordly');
  await f.locator('.play-button', { hasText: 'Easy' }).click();
  ok('the switch opens them early, with the demo day\'s words', await inGame(function () { return word; }) === S.Wordly.run('PUZZLES.Wednesday.easy'));
  await closeGame();
  await look('Artsy');
  await f.locator('.play-button').first().click();
  await inGame(function () { return Games.setTrip({ dates: ['2027-06-07'], active: false, demoDay: '' }); });
  ok('Artsy Idler stops where it is when the switch goes off', await until(async function () { return await f.locator('.play-closed').count() === 1; }, 3000));
  await g.close();

  // ---------------------------------------------------------------- opened before the phone has saved it
  const early1 = await newPhone();
  let busyNow = true;
  early1.servers[url('Wordly')] = { post: function (body) { return busyNow ? '<h1>Too many scripts</h1>' : S.Wordly.post(body); } };
  p = await early1.open(base + 'student/?k=' + ONE);
  await p.click('#nav-games');
  f = p.frameLocator('#game-frame');
  await p.click('[data-do=launchGame][data-arg2=Wordly]');
  await f.locator('.play-problem').waitFor();
  ok('a game that can\'t get ready says so', /Trouble loading/.test(await card()) && await f.locator('.play-button', { hasText: 'Try again' }).count() === 1, await card());
  await shot(p, 'not-ready-Wordly');
  busyNow = false;
  await f.locator('.play-button', { hasText: 'Try again' }).click();
  ok('and opens once its script answers', await f.locator('.play-start').waitFor({ timeout: 8000 }).then(function () { return true; }, function () { return false; }) && /Hi, Ava!/.test(await card()), await card());
  await early1.close();
  ok('the scripts\' own addresses say where to go, and give nothing away', Object.values(S).every(function (x) { const page = x.page({ k: ONE }); return /Open this game from your trip app/.test(page) && !page.includes(ONE) && !/Ava/.test(page); }));
  ok('and still answer the dashboard', Object.values(S).every(function (x) { return JSON.parse(x.ctx.doGet({ parameter: { health: '1' } }).text).ok === true; }));

  // ---------------------------------------------------------------- a busy breakfast
  const busy = await newPhone();
  await busy.addInitScript(function () { Math.random = function () { return 0; }; }); // the shortest waits
  let turnedAway = 0;
  ['Trivia', 'Wordly', 'Artifact'].forEach(function (id) {
    const real = S[id];
    let first = true;
    // Artifact answers the first time, and is turned away when asked for artifacts
    busy.servers[url(id)] = { post: function (body) {
      if (first && (id !== 'Artifact' || /"fn":"artifacts"/.test(body))) { first = false; turnedAway++; return '<h1>Too many scripts</h1>'; }
      return real.post(body);
    } };
  });
  p = await busy.open(base + 'student/?k=' + ONE);
  ok('games that Google turned away are saved a little later', await until(function () { return helpers.gamesSaved(p, ['Artsy', 'Artifact', 'Trivia', 'Wordly', 'HMS2DC']); }, 40000) && turnedAway === 3, turnedAway);
  ok('and so are the artifacts', await until(function () { return p.evaluate(async function (k) { return (await Games.stock(k)).fresh.length >= 30; }, ONE); }, 40000));
  await busy.close();

  const A = S.Artifact;
  const sets = function () { return Array.from(A.mem.keys()).filter(function (k) { return /^artifactset_/.test(k); }); };
  sets().forEach(function (k) { A.mem.delete(k); });
  A.mem.set('artifacts_picking', '1');
  siAsks = 0;
  const early = A.ask(ONE, 'artifacts');
  ok('while one phone picks the first artifacts, the others are asked to come back', early.ok === false && /still being picked/.test(early.msg) && siAsks === 0, early);
  A.mem.delete('artifacts_picking');
  ok('one phone picks a set', A.ask(ONE, 'artifacts').data.length >= 40 && siAsks > 0 && !A.mem.has('artifacts_picking'));
  A.mem.set('artifacts_picking', '1');
  siAsks = 0;
  ok('after that, everyone gets a set right away', Array.from({ length: 20 }, function () { return A.ask(ONE, 'artifacts'); }).every(function (r) { return r.ok && r.data.length >= 40; }) && siAsks === 0, siAsks);
  A.mem.delete('artifacts_picking');
  sets().forEach(function (k) { A.mem.set(k, JSON.stringify(Object.assign(JSON.parse(A.mem.get(k)), { at: 0 }))); });
  // Notices from the parks, for the chaperones' ticker
  {
    const G = helpers.makeServer('ArtifactInvestigator', {}, { SI_API_KEY: 'k' }, {});
    const book = {}; let asked = [], answer = { data: [
      { parkCode: 'linc', title: 'Junior Ranger day', category: 'Information' }, { parkCode: 'thje', title: 'Restrooms closed', category: 'Information' },
      { parkCode: 'wamo', title: 'Elevator  closed today', category: 'Park Closure' }, { parkCode: 'linc', title: 'Elevator closed today', category: 'Caution' }, { parkCode: 'yell', title: 'Bears', category: 'Danger' }] };
    G.addBook(G.rosterId, book);
    book.Settings = G.run('TRIP_SETTINGS').map(function (r) { return [r.row, '']; });
    const problems = []; G.ctx.problem_ = function (w, x) { if (/park/.test(w)) problems.push(String(x)); };
    G.ctx.UrlFetchApp = { fetchAll: function (q) { asked.push(q[0]); return [{ getResponseCode: function () { return answer ? 200 : 503; }, getContentText: function () { return JSON.stringify(answer); } }]; } };
    const check = function () { G.mem.clear(); G.ctx.checkParks_(); G.ctx.checkParks_(); };
    check();
    ok('the parks aren\'t asked outside the trip', !asked.length);
    book.Settings.forEach(function (r) { if (r[0] === 'Demo day') r[1] = 'Monday'; });
    check();
    const tab = (book['Park Alerts'] || []).map(function (r) { return r.slice(1, 3).join(': '); }).filter(function (t) { return t !== ': '; });
    ok('with a demo day they are, once', asked.length === 1 && asked[0].headers['X-Api-Key'] === 'k' && !/api_key|=k\b/.test(asked[0].url), asked);
    ok('closures first, and only what matters', tab.join(' | ') === 'Park: Notice | Washington Monument: Elevator closed today | Jefferson Memorial: Restrooms closed', tab);
    const said = function (list) { return Array.from(G.ctx.usefulParks_(list.map(function (a) { return { parkCode: a[0], title: a[1], description: a[2] || '', category: a[3] || 'Information' }; })), function (n) { return n[0] + ': ' + n[1]; }); };
    const monthly = said([['nama', 'Washington Monument closed one day each month for maintenance'], ['wamo', 'Washington Monument is closed for maintenance one day each month']]);
    ok('a notice listed twice in other words shows once, under the memorial\'s name', monthly.join('|') === 'Washington Monument: Closed one day each month for maintenance', monthly);
    const two = said([['wamo', 'Elevator closed', 'Back Monday.'], ['linc', 'Elevator closed', 'Back Friday.']]);
    ok('two parks with the same trouble both show', two.join('|') === 'Washington Monument: Elevator closed: Back Monday.|Lincoln Memorial: Elevator closed: Back Friday.', two);
    const lift = said([['thje', 'Jefferson Memorial elevator', '<p>The elevator&nbsp;is out of service until Jan. 15 at 9 a.m. daily. Call a ranger.</p>']]);
    ok('a short title gets the first sentence of the details', lift[0] === 'Jefferson Memorial: Elevator: The elevator is out of service until Jan. 15 at 9 a.m. daily.', lift);
    const long = said([['thje', 'Jefferson Memorial elevator', 'The elevator ' + 'stops and starts '.repeat(20)], ['whho', 'Temporary Closure of Park Areas, Jan. 1-3, 2027', 'Parts of the park will be closed ' + 'for a big event '.repeat(9)], ['linc', 'Lincoln and restrooms closed '.repeat(8)]]);
    ok('notices stay under 100 letters, cut between words', long.every(function (t) { return t.replace(/^[^:]+: /, '').length < 100; }) && /(stops|and|starts)…$/.test(long[0]) && long[1] === 'White House: Temporary Closure of Park Areas, Jan. 1-3, 2027', long);
    answer = null; check();
    ok('if they don\'t answer, the game carries on and the dashboard hears', problems.length === 1 && /503/.test(problems[0]) && book['Park Alerts'][1][1] === 'Washington Monument', problems);
  }
  const museums = A.ctx.UrlFetchApp;
  A.ctx.UrlFetchApp = { fetchAll: function (asks) { siAsks += asks.length; return asks.map(function () { return { getResponseCode: function () { return 429; }, getContentText: function () { return ''; } }; }); } };
  siAsks = 0;
  ok('if the Smithsonian says no, an older set is used', A.ask(ONE, 'artifacts').data.length >= 40 && siAsks > 0);
  siAsks = 0;
  A.ask(ONE, 'artifacts');
  ok('and it gets a rest', siAsks === 0);
  A.ctx.UrlFetchApp = museums;
  A.mem.clear();

  // ---------------------------------------------------------------- a busy breakfast: everyone shares one copy of the scores
  const crowd = Array.from({ length: 150 }, function (x, i) { return ['Player ' + i, 'player' + i + '@example.org', ('p' + (1000 + i)).repeat(6)]; });
  const rowsFor = {
    Artsy: function (p, d, n) { return n > 1 ? null : [new Date(TUESDAY - d * DAY - n * 1000).toISOString(), p[0], p[1], 500, 'The Sad Dream of Toast', 'https://drive.google.com/thumbnail?id=' + 'x'.repeat(33) + '&sz=w800', '', 0]; },
    Artifact: function (p, d, n) { return n ? null : [new Date(TUESDAY - d * DAY), p[0], p[1], 5 + d, 90]; },
    Trivia: function (p, d, n) { return n ? null : [new Date(TUESDAY - d * DAY), p[0], p[1], 2, 'Monday', '']; },
    Wordly: function (p, d, n) { return n > 2 ? null : [new Date(TUESDAY - d * DAY), p[0], p[1], 4, 'Monday', ['easy', 'medium', 'hard'][n]]; },
    HMS2DC: function (p, d, n) { return [new Date(TUESDAY - d * DAY - n * 1000), p[0], p[1], true, 900 + n, 50, 6, 2, n + 1, 20]; }
  };
  Object.keys(rowsFor).forEach(function (g) {
    const heads = S[g].run('SCORE_HEADERS').slice();
    const scores = [heads];
    crowd.forEach(function (p) { for (let d = 1; d < 5; d++) for (let n = 0; n < 4; n++) { const r = rowsFor[g](p, d, n); if (r) scores.push(r); } });
    const game = makeGame({ Artsy: 'ArtsyIdler', Artifact: 'ArtifactInvestigator', Trivia: 'DCTrivia', Wordly: 'Wordly', HMS2DC: 'HMS2DC' }[g], { Scores: scores, 'Trivia Questions': questions }, {});
    roster.Students.push.apply(roster.Students, crowd);
    let reads = 0;
    const read = game.ctx.openTable_;
    game.ctx.openTable_ = function (ss, tab, h, create) { if (tab === 'Scores' && !create) reads++; return read(ss, tab, h, create); };
    const all = crowd.map(function (p) { const a = game.ask(p[2], 'load'); if (g === 'Artsy') game.ask(p[2], 'gallery'); return a; });
    ok(g + ': 150 phones, one read of the scores', reads === 1 && all.every(function (a) { return a.ok; }), { reads: reads, first: all[0].msg });
    ok(g + ': and everyone gets their own', all.every(function (a) {
      const d = a.data;
      return { Artsy: function () { return d.mine.length === 8; }, Artifact: function () { return d.best === 9; }, Trivia: function () { return d.mine.length === 4 && d.board[0].totalScore === 8; }, Wordly: function () { return d.mine.length === 12; }, HMS2DC: function () { return d.trips === 4; } }[g]();
    }), all[0].data);
    ok(g + ': no emails reach the phones', !/@example/.test(JSON.stringify(all)));
    roster.Students.length = 3;
  });
  const T = makeGame('DCTrivia', { 'Trivia Questions': questions, Scores: [['Time', 'Name', 'Email', 'Score', 'Day', 'Answers']] });
  T.ask(ONE, 'load'); T.ask(TWO, 'load');
  T.ask(ONE, 'save', { day: 'Tuesday', answers: ['Right & true 1'], at: TUESDAY });
  clock += 1000;
  ok('a new score shows for its player right away', T.ask(ONE, 'load').data.mine.length === 1 && T.ask(ONE, 'load').data.board[0].totalScore === 1);
  T.tabs.Scores.length = 1;
  clock += 299000;
  ok('and one deleted in the sheet is gone in 5 minutes', T.ask(ONE, 'load').data.mine.length === 1 && (clock += 5000) && T.ask(ONE, 'load').data.mine.length === 0);
  clock -= 305000;

  // ---------------------------------------------------------------- the scripts
  ok('a stranger gets nothing', S.Wordly.ask('9'.repeat(32), 'load').ok === false && !S.Wordly.ask('', 'load').data);
  ok('junk gets an error', JSON.parse(S.Wordly.post('{')).ok === false && S.Wordly.ask(ONE, 'toString').ok === false);
  ok('a made-up score is refused for good', !!S.Wordly.ask(ONE, 'save', { difficulty: 'easy', guesses: 0, at: 1 }).data.refused && !!S.Artsy.ask(ONE, 'show', { stage: 0, title: 'The Rude Word of Me', score: 1, image: '' }).data.refused);
  ok('nudity never makes the set', !/nude/.test(JSON.stringify(S.Artifact.ask(ONE, 'artifacts').data)) && S.Artifact.ask(ONE, 'artifacts').data.every(function (q) { return /^https:.*&max=900$/.test(q.imageUrl) && q.options.includes(q.correctMuseum); }));
  const old = JSON.stringify({ state: { prestigeCount: 1 } });
  S.Artsy.ask(ONE, 'progress', { data: old, at: TUESDAY - DAY });
  ok('an old save never replaces a newer one', JSON.parse(S.Artsy.tabs.Progress[1][3]).state.prestigeCount === 4);

  await browser.close();
  site.close();
  console.log(bad ? bad + ' FAILED' : 'All passed');
  process.exit(bad ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
