/*
 * Opens the chaperone app in a real browser, against the real server code
 * (Chaperone/Code.js) running on a made-up spreadsheet, and cuts the signal.
 * The server code is read from slay-the-trip, next to this repo, or SERVER_REPO.
 */
const { chromium } = require('playwright');
const helpers = require('./helpers');
const { web, site } = helpers;

const PAT = 'a'.repeat(32);
const SAM = 'b'.repeat(32);
let bad = 0;
const ok = function (name, pass, extra) {
  console.log((pass ? 'ok   ' : 'FAIL ') + name + (pass || extra === undefined ? '' : ' ' + JSON.stringify(extra)));
  if (!pass) bad++;
};

// ---------------------------------------------------------------- a made-up spreadsheet
function makeServer() {
  const tabs = {
    Students: [['Student Name', 'Gender', 'Room #', 'Bus #', 'Chaperone', 'Allergy/Food Restriction'],
      ['Test Student One', 'F', '101', '1', 'Pat Example', 'Peanuts'],
      ['Test Student Two', 'F', '101', '1', 'Pat Example', ''],
      ['Zoë Test', 'M', '102', '2', 'Sam Example', '']],
    Chaperones: [['Name', 'Email', 'Key', 'Role', 'Bus Override', 'Phone'],
      ['Pat Example', 'pat@example.org', PAT, 'Nurse', '1', '555-0100'],
      ['Sam Example', 'sam@example.org', SAM, 'Chaperone', '2', '555-0101']],
    Medications: [['Student Name', 'Medication', 'Dose', 'Time'], ['Test Student One', 'Testamine', '5 mg', 'PRN']],
    'Emergency Contacts': [['Name', 'Phone Number'], ['Front Desk', '555-0199']],
    Itinerary: [['Date', 'Time', 'Item', 'Notes', 'Address', 'Bus #'], ['6/1/2027', '9:00 AM', 'Zoo', '', '', 'All']],
    Config: [['Setting', 'Value']]
  };
  const s = helpers.makeServer('Chaperone', tabs, {});
  s.studentApp = s.run('PEOPLE_SHEETS.student');
  Object.assign(s.trip, { start: '6/1/2027', on: 'Yes', demoDay: 'monday', Trivia: 'https://script.google.com/macros/s/GAME/exec' });
  // More players than the app's own list has. people.test.js checks how they're read.
  s.ctx.readPlayers_ = function () { return [['Test <b>One</b>', 'one@example.org', '1'], ['Test Two', 'two@example.org', '2'], ['Test Three', 'three@example.org', '2']].map(function (p) { return { name: p[0], email: p[1], bus: p[2] }; }); };
  helpers.addScores(s, [
      ['two@example.org', 'Trivia', 30, '', 1, ''], ['ONE@example.org', 'Trivia', 40, '', 1, ''], ['three@example.org', 'Trivia', 20, '', 1, ''], ['pat@example.org', 'Trivia', 35, '', 1, 'Pat Example'],
      ['one@example.org', 'Wordly', 6, 'Easy', 2, ''], ['two@example.org', 'Wordly', 4, 'Easy', 1, '']]);
  s.email = function (link) { return s.ctx.welcomeEmailHtml_('Pat', link); };
  s.link = function () { return s.ctx.hostedUrl_(); };
  s.expire = function () { const p = JSON.parse(s.mem.get('b_ptr')); p.at -= 600000; s.mem.set('b_ptr', JSON.stringify(p)); s.mem.delete('b_failed'); };
  return s;
}

(async function () {
  await new Promise(function (r) { site.listen(0, r); });
  const home = 'http://localhost:' + site.address().port + '/chaperone/';
  const browser = await chromium.launch();
  const text = function (p, sel) { return p.locator(sel).innerText(); };
  const cred = function (p) { return p.evaluate(function () { const c = localStorage.getItem('dcportal4:cred'); return c && JSON.parse(c).k; }); };

  // ---- first open, then no signal
  let s = makeServer();
  let c = await helpers.phone(browser, s, ok);
  let p = await c.open(home + '?k=' + PAT);
  ok('opens with the trip data', await text(p, '#me-name') === 'Pat Example');
  await p.waitForFunction(function () { return /Saved on this phone/.test(document.getElementById('home-offline').textContent); }, null, { timeout: 8000 }).catch(function () {});
  ok('says it is saved', (await text(p, '#home-offline')).trim() === 'Saved on this phone.', await text(p, '#home-offline'));
  ok('the notes at the bottom of Home share one font and size', await p.evaluate(function () {
    return new Set(['#home-check button', '#status', '#home-offline', '[data-act=signout]'].map(function (q) { const c = getComputedStyle(document.querySelector(q)); return [c.fontFamily, c.fontSize, c.fontWeight, c.color].join(); })).size === 1;
  }));
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/online.png', fullPage: true });
  await p.waitForTimeout(500);
  await p.close();

  await c.signal(false);
  p = await c.open(home + '?k=' + PAT);
  ok('reopens with no signal', await text(p, '#me-name') === 'Pat Example');
  ok('says it is offline', /Offline/.test(await text(p, '#status-text')), await text(p, '#status-text'));
  ok('font and logo are there with no signal', await p.evaluate(async function () {
    await document.fonts.ready;
    return document.fonts.check('16px "Plus Jakarta Sans"') && ['header img', '.nav-home img'].every(function (q) { return document.querySelector(q).naturalWidth > 0; });
  }));
  await p.click('[data-act=nav][data-view=roster]');
  ok('roster shows with no signal', /Zoë Test/.test(await text(p, '#roster-list')));
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/offline.png' });
  await p.evaluate(function () { document.querySelector('[data-act=open-checks]').click(); });
  await p.click('[data-act=checks-mode][data-mode=rooms]');
  await p.locator('[data-act=room]').first().click();
  await p.waitForTimeout(500);
  ok('a tap waits on the phone', /1 tap saved/.test(await text(p, '#status-text')), await text(p, '#status-text'));
  await p.close();
  p = await c.open(home);
  ok('the bare address works too, and gets the key back for the Home Screen', await text(p, '#me-name') === 'Pat Example' && p.url().endsWith('?k=' + PAT));
  ok('the tap survives closing the app', /1 tap saved/.test(await text(p, '#status-text')));
  await c.signal(true);
  await p.waitForTimeout(1500);
  ok('the tap sends itself when signal returns', s.tabs.RoomChecks && s.tabs.RoomChecks.length === 2, s.tabs.RoomChecks);
  ok('and only once', /Up to date/.test(await text(p, '#status-text')), await text(p, '#status-text'));

  // ---- titles
  await p.click('[data-act=title-pick]');
  await p.locator('[data-act=title-open]').first().click();
  await p.click('[data-act=title-type][data-y=E]');
  await p.fill('#title-text', 'Brave 😊');
  await p.click('[data-act=title-confirm]');
  ok('an emoji title can\'t have words', await p.locator('#title-text').isVisible());
  await p.fill('#title-text', '🇺🇸🦅');
  await p.waitForTimeout(400);
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/chaperone-emoji-title.png' });
  await p.click('[data-act=title-confirm]');
  await p.waitForTimeout(1500);
  const given = (s.tabs.Bestow_Title || [])[1] || [];
  ok('an emoji title is saved as one', given[3] === 'Emoji' && /🇺🇸🦅/.test(given[4]), given);
  ok('and reads back as one', s.ctx.readTitles_(s.ctx.SpreadsheetApp.getActiveSpreadsheet())[0].y === 'E');

  // ---- games
  await p.evaluate(function () { document.querySelector('[data-act=games-open]').click(); });
  ok('only games with an address are listed', await p.locator('[data-act=game]').count() === 1);
  await p.waitForFunction(function () { return document.getElementById('games-closed').textContent; }, null, { timeout: 5000 }).catch(function () {});
  ok('a line above the games says when they open', await text(p, '#games-closed') === 'Games open on the first day of the trip, Tuesday, June 1.', await text(p, '#games-closed'));
  ok('and the game keeps its own description', /US history/.test(await text(p, '[data-about]')));
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/chaperone-games-closed.png' });
  ok('the bottom menu and the top bar stay on the Games screen', await p.locator('[data-act=nav][data-view=meds]').isVisible() && await p.locator('#btn-refresh').isVisible() && await p.evaluate(function () { return document.querySelector('#btn-eco').getBoundingClientRect().left < 60 && document.querySelector('#btn-refresh').getBoundingClientRect().right > innerWidth - 60; }));
  await p.click('[data-act=game]');
  ok('games are closed before the trip', /first day of the trip, Tuesday, June 1/.test(await text(p, '#game-loading')));
  s.addBook(s.studentApp, {}); s.mem.delete('scores_busy'); // where the switch comes from
  await p.close();
  p = await c.open(home + '?k=' + PAT);
  await p.evaluate(function () { document.querySelector('[data-act=games-open]').click(); });
  await p.waitForFunction(function () { return !document.getElementById('games-closed').textContent; }, null, { timeout: 5000 });
  await p.click('[data-act=game]');
  await p.waitForTimeout(500);
  ok('a game opens inside the app, and says so if its script doesn\'t answer', await p.frameLocator('#game-frame').locator('.play-problem', { hasText: 'Try again' }).waitFor({ timeout: 8000 }).then(function () { return true; }, function () { return false; }) && !await p.locator('#game-loading').isVisible());
  const gameKey = new URL(await p.getAttribute('#game-frame', 'src')).searchParams.get('k');
  ok('the game gets the play key, not the chaperone\'s own', gameKey === s.ctx.playKey_(PAT) && gameKey !== PAT, gameKey);
  const asked = [];
  c.servers[s.trip.Trivia] = { post: function (b) {
    asked.push(JSON.parse(b).k);
    return JSON.stringify({ ok: true, now: Date.now(), name: 'Pat Example', data: { days: {}, mine: [], board: [] } });
  } };
  // Opening the Games screen asks again. The app may still be busy with the try that failed.
  for (let i = 0; i < 15 && !await helpers.gamesSaved(p, ['Trivia']); i++) {
    await p.evaluate(function () { document.querySelector('[data-act=games-close]').click(); document.querySelector('[data-act=nav][data-view=games], [data-act=games-open]').click(); });
    await p.waitForTimeout(1000);
  }
  await p.click('[data-act=game]');
  await p.waitForTimeout(500);
  const hosted = new URL(await p.evaluate(function () { return document.getElementById('game-frame').src; }));
  ok('once its script answers, the game opens, still with the play key', /\/games\/trivia\/$/.test(hosted.pathname) && hosted.searchParams.get('k') === gameKey && asked.length > 0 && asked.every(function (k) { return k === gameKey; }), hosted.href);
  await p.close();
  s.dropBook(s.studentApp); s.mem.delete('scores'); s.mem.delete('scores_busy');

  // ---- hotel wifi sign-in page, wrong links, removed people
  c.wait = 5000;
  let t0 = Date.now();
  p = await c.newPage();
  await p.goto(home + '?k=' + PAT, { waitUntil: 'commit' });
  await p.waitForFunction(function () { const n = document.getElementById('me-name'); return n && n.textContent === 'Pat Example'; });
  t0 = Date.now() - t0;
  ok('a slow Google doesn\'t hold up a saved app (' + t0 + ' ms with a 5 s server)', t0 < 2000);
  await p.close();
  c.wait = 0;

  c.portal = true;
  p = await c.open(home + '?k=' + PAT);
  ok('a wifi sign-in page changes nothing', await text(p, '#me-name') === 'Pat Example' && await cred(p) === PAT);
  c.portal = false;
  await p.close();
  p = await c.open(home + '?k=' + 'z'.repeat(32));
  ok('an unknown link is turned away', await p.locator('#gate').isVisible() && /not recognized/.test(await text(p, '#gate-title')));
  ok('and leaves saved data alone', await cred(p) === PAT);
  await p.close();
  p = await c.open(home + '?k=short');
  ok('a cut-off link is turned away', await p.locator('#gate').isVisible() && await cred(p) === PAT);
  await p.close();

  // ---- broken sheet: never wipe or empty the phones
  const good = s.tabs.Chaperones;
  const kids = s.tabs.Students;
  const say = function (key, o) { return JSON.parse(s.post(JSON.stringify({ cred: { k: key }, req: Object.assign({ checkData: true }, o) }))); };
  s.tabs.Chaperones = [good[0]]; s.expire();
  ok('a blank Chaperones tab is an error, not "removed"', say(PAT).code === 'ERROR');
  s.tabs.Chaperones = good; s.expire(); say(PAT);
  s.tabs.Students = [['#REF!']]; s.expire();
  const r = say(PAT, { dataV: '' });
  ok('a broken import keeps the last good roster', r.ok && JSON.parse(r.bundle).students.length === 3);
  s.tabs.Students = kids; s.expire();
  ok('answers never include keys', !say(PAT, { dataV: '' }).bundle.includes(PAT) && !JSON.stringify(say(SAM)).includes(PAT));
  ok('junk requests get an error', JSON.parse(s.post('{')).ok === false && JSON.parse(s.post('null')).ok === false);

  // ---- a second person on the same phone
  await c.signal(false);
  p = await c.open(home + '?k=' + PAT);
  await p.evaluate(function () { document.querySelector('[data-act=open-checks]').click(); });
  await p.click('[data-act=checks-mode][data-mode=rooms]');
  await p.locator('[data-act=room]').last().click();
  await p.close();
  p = await c.open(home + '?k=' + SAM);
  ok('a new link with no signal waits', await p.locator('#splash-retry').isVisible() && await cred(p) === PAT);
  await c.signal(true);
  await p.click('#splash-retry');
  await p.waitForTimeout(1500);
  ok('then opens as the new person', await text(p, '#me-name') === 'Sam Example' && await cred(p) === SAM);
  const last = s.tabs.RoomChecks[s.tabs.RoomChecks.length - 1];
  ok('the first person\'s tap is saved under their own name', s.tabs.RoomChecks.length === 3 && /Pat Example/.test(last.join()), last);
  await p.close();

  // ---- someone taken off the list
  s.tabs.Chaperones = [good[0], good[1]]; s.expire();
  p = await c.open(home + '?k=' + SAM);
  await p.waitForTimeout(500);
  ok('someone removed loses the trip data', await p.locator('#gate').isVisible() && await p.evaluate(function () { return !localStorage.getItem('dcportal4:data'); }));
  await p.close();
  s.tabs.Chaperones = good; s.expire();

  // ---- the ticker
  ok('a student portal that won\'t open only leaves the scores out', say(PAT).ok && say(PAT).scores === null);
  s.addBook(s.studentApp, {}); s.mem.delete('scores_busy');
  const got = say(PAT).scores.games;
  ok('top players, chaperones included', got[0].game === 'Trivia' && got[0].players.join() === 'Test <b>One</b>,Pat Example,Test Two', got[0]);
  ok('the games\' switch comes along', JSON.stringify(say(PAT).scores.trip) === '{"active":true,"demoDay":"Monday"}');
  ok('bus totals, students only', JSON.stringify(got[0].buses) === '[{"bus":"2","score":50},{"bus":"1","score":40}]', got[0].buses);
  ok('Wordly: most days first, and the lowest average bus', got[3].players.join() === 'Test <b>One</b>,Test Two' && got[3].buses[0].bus === '1', got[3]);
  ok('scores never include emails', !/@/.test(JSON.stringify(got)));
  // The app keeps the server's time, so the server moves to the trip as well.
  const setClock = function (iso) { s.run('var realNow = realNow || Date.now, shift = ' + (Date.parse(iso) - Date.now()) + '; Date.now = function () { return realNow() + shift; }'); };
  setClock('2027-06-01T08:30:00-04:00');
  s.mem.delete('scores');
  p = await c.newPage();
  await p.clock.install({ time: new Date('2027-06-01T08:30:00-04:00') });
  await p.goto(home + '?k=' + PAT);
  const seen = [];
  const watch = async function (n) { for (let i = 0; i < n; i++) { await p.clock.runFor(4000); seen.push((await text(p, '#rotator-slide')).replace(/\s+/g, ' ')); } };
  await watch(12);
  ok('the ticker follows the clock and the itinerary', /Good morning/.test(seen.join()) && /UP NEXT 9:00 AM · Zoo/i.test(seen.join()), seen);
  ok('and leaves out the student count', !/in your group/.test(seen.join()));
  await c.signal(false);
  await p.clock.setSystemTime(new Date('2027-06-01T16:30:00-04:00'));
  await watch(20);
  ok('scores show with no signal, with their time and names as text', /DC TRIVIA LEADERS AS OF TUE [^,]* 1\. Test <b>One<\/b>/i.test(seen.join()), seen);
  await c.signal(true);
  await p.close();
  s.tripTabs.Ticker = [['When', 'Heading', 'Message', 'Who'], ['Now', 'From the front', 'Coffee in room <b>101</b>', 'Chaperones']];
  s.tripTabs['Park Alerts'] = [['Checked', 'Park', 'Notice'], [new Date('2027-06-01T12:00:00-04:00'), 'Washington Monument', 'The elevator is closed']];
  setClock('2027-06-01T12:30:00-04:00');
  s.run('var RealDate = Date; Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(Date.now()); } }; Date.now = function () { return realNow() + shift; }');
  s.mem.delete('scores');
  p = await c.newPage();
  await p.clock.install({ time: new Date('2027-06-01T12:30:00-04:00') });
  await p.goto(home + '?k=' + PAT);
  seen.length = 0;
  await watch(24);
  ok('the live line and park alerts', /From the front Coffee in room <b>101<\/b>/i.test(seen.join()) && /Washington Monument The elevator is closed/i.test(seen.join()), seen);
  ok('and bus rivalries', /Bus rivalry|Bus Cup|bus leaders|Whole-trip/i.test(seen.join()), seen);
  await p.close();
  s.run('Date = RealDate; Date.now = realNow'); s.expire(); s.mem.delete('scores');

  // ---- scores come apart from everything else
  ok('a dose never waits for the scores', !('scores' in JSON.parse(s.post(JSON.stringify({ cred: { k: PAT }, req: { checkData: true, split: true } })))));
  const alone = JSON.parse(s.post(JSON.stringify({ cred: { k: PAT }, req: { scoresOnly: true, boards: true, health: null } })));
  ok('the scores come by themselves', alone.scores.games.length > 0 && alone.boards.Trivia.length > 0 && !('bundle' in alone) && !('live' in alone), Object.keys(alone));
  ok('not for a stranger', JSON.parse(s.post(JSON.stringify({ cred: { k: 'z'.repeat(32) }, req: { scoresOnly: true } }))).code === 'AUTH');
  ok('a phone with an older screen still gets them', !!say(PAT).scores);
  c.stall = /scoresOnly/;
  p = await c.open(home + '?k=' + PAT);
  ok('the app is up to date while the scores are still loading', await p.waitForFunction(function () { return document.getElementById('status-text').textContent.indexOf('Up to date') === 0; }, null, { timeout: 5000 }).then(function () { return true; }, function () { return false; }), await text(p, '#status-text'));
  await p.close();
  c.stall = null;

  // ---- the leaderboards
  s.tabs.Chaperones[1][4] = '1'; s.mem.delete('scores'); s.mem.delete('boards');
  p = await c.open(home + '?k=' + PAT);
  await p.evaluate(function () { document.querySelector('[data-act=games-open]').click(); });
  await p.click('[data-act=boards]');
  await p.click('[data-act=board][data-v=Trivia]');
  await p.locator('[data-scores] .font-extrabold', { hasText: 'Pat Example' }).waitFor({ timeout: 5000 }).catch(function () {});
  const board = async function () { return (await text(p, '#boards [data-scores]')).replace(/\s+/g, ' '); };
  ok('the leaderboards show players, chaperones too, with names as text', /1 Test <b>One<\/b> 1 TIRED STUDENT 40 pts 2 Pat Example 1 35 pts 3 Test Two 2 TIRED STUDENT 30 pts 4 Test Three/i.test(await board()), await board());
  if (process.env.SHOTS) { await p.waitForTimeout(300); await p.screenshot({ path: process.env.SHOTS + '/chaperone-boards.png' }); }
  await p.click('[data-act=board][data-v=buses]');
  ok('buses count students only', /1 bus 2 2 active players 50 total pts 2 bus 1 1 active player 40/i.test(await board()), await board());
  await p.click('[data-act=board][data-v=Wordly]');
  ok('Wordly has its own levels', /Easy Medium Hard/i.test(await board()) && /avg guesses/i.test(await board()), await board());
  ok('no emails reach the phone', !/@example/.test(JSON.stringify(s.ctx.boards_())));
  await p.close();
  await c.signal(false);
  p = await c.open(home + '?k=' + PAT);
  await p.evaluate(function () { document.querySelector('[data-act=games-open]').click(); });
  await p.click('[data-act=boards]');
  await p.click('[data-act=board][data-v=Trivia]');
  ok('with no signal it shows the last scores', /Pat Example/.test(await board()) && await p.locator('#toast', { hasText: 'last ones' }).waitFor({ timeout: 5000 }).then(function () { return true; }, function () { return false; }), await board());
  await p.close();
  await c.signal(true);

  // ---- the itinerary follows the clock
  const plans = s.tabs.Itinerary.slice();
  [['8:00 AM', 'Breakfast', 'All'], ['9:00 AM', 'Zoo', 'All'], ['9:30 AM', 'Other bus stop', '2'], ['12:00 PM', 'Lunch', '1'], ['12:00 PM', 'Other lunch', '2'], ['1:00 PM', 'Capitol', 'All'], ['Evening', 'Dance', 'All'], ['TBD', 'Surprise', 'All']]
    .forEach(function (r, i) { s.tabs.Itinerary[i + 1] = ['6/2/2027', r[0], r[1], 'Meet by the front doors.', '', r[2]]; });
  s.tabs.Itinerary.unshift(s.tabs.Itinerary.shift(), ['6/1/2027', '9:00 AM', 'Drive to DC', '', '', 'All']);
  const clockAt = async function (iso) { setClock(iso); s.expire(); p = await c.newPage(); p.on('pageerror', function (e) { ok('no page errors', false, e.message); }); await p.clock.install({ time: new Date(iso) }); await p.goto(home + '?k=' + PAT); await p.waitForFunction(function () { return document.getElementById('status-text').textContent.indexOf('Up to date') === 0; }); await p.click('[data-act=nav][data-view=itinerary]'); };
  const states = function () { return p.evaluate(function () { return Array.from(document.querySelectorAll('#itin-list > div'), function (d) { return d.querySelector('h4').textContent + ':' + d.dataset.state; }).join(); }); };
  await clockAt('2027-06-02T12:30:00-04:00');
  ok('it opens on today, with what\'s over, on now and next', await states() === 'Breakfast:past,Zoo:past,Lunch:now,Capitol:next,Dance:next,Surprise:', await states());
  const gap = function () { return p.evaluate(function () { return Math.round(document.querySelector('#itin-list [data-state=now]').getBoundingClientRect().top - document.querySelector('#view-itinerary .sticky').getBoundingClientRect().bottom); }); };
  await p.clock.runFor(500);
  ok('and scrolls to what\'s on now', await p.evaluate(function () { return window.scrollY; }) > 100 && await gap() >= 0 && await gap() < 40, await gap());
  if (process.env.SHOTS) { await p.evaluate(function () { window.scrollBy(0, -150); document.getAnimations().forEach(function (a) { a.finish && a.effect.getTiming().iterations === 1 && a.finish(); }); }); await p.screenshot({ path: process.env.SHOTS + '/chaperone-itinerary-now.png' }); }
  await p.click('[data-act=itin-scope][data-scope=all]');
  ok('another bus\'s events end by that bus\'s own plan', /Zoo:past,Other bus stop:past,Lunch:now,Other lunch:now,Capitol:next/.test(await states()), await states());
  await p.click('[data-act=itin-scope][data-scope=mybus]');
  setClock('2027-06-02T13:01:00-04:00');
  await p.clock.runFor(31 * 60000);
  await p.waitForFunction(function () { return document.querySelector('#itin-list [data-state=now] h4').textContent === 'Capitol'; }, null, { timeout: 5000 }).catch(function () {});
  ok('it moves on by itself', /Lunch:past,Capitol:now/.test(await states()), await states());
  await p.click('[data-act=itin-date]');
  ok('days gone by are all greyed out', await states() === 'Drive to DC:past', await states());
  await p.click('[data-act=nav][data-view=roster]');
  await p.click('[data-act=nav][data-view=itinerary]');
  ok('coming back opens today again', /Capitol:now/.test(await states()), await states());
  await p.close();
  s.tabs.Itinerary.splice(0, s.tabs.Itinerary.length, ...plans);
  s.run('Date.now = realNow'); s.expire();

  // ---- sharing the bus's location
  const spots = function () { return Array.from(s.mem.keys()).filter(function (k) { return k.indexOf('spot_') === 0; }).map(function (k) { return JSON.parse(s.mem.get(k)); }); };
  const share = function (want) { // waits for the words under the switch
    return p.waitForFunction(function (w) { return document.getElementById('home-share').textContent.includes(w); }, want, { timeout: 5000 })
      .then(function () { return true; }, function () { return false; });
  };
  const isOn = async function () { return await p.getAttribute('[data-act=share]', 'aria-checked') === 'true'; };
  p = await c.open(home + '?k=' + PAT);
  ok('sharing starts off', !(await isOn()));
  await p.click('[data-act=share]');
  ok('if the phone refuses, the switch goes back off and says why', await share('didn\'t allow it') && !(await isOn()));
  await c.grantPermissions(['geolocation']);
  await c.setGeolocation({ latitude: 38.88934, longitude: -77.05021, accuracy: 20 });
  let from = s.posts.length;
  await p.click('[data-act=share]');
  await p.locator('#share-text').waitFor({ state: 'detached', timeout: 5000 }).catch(function () {});
  ok('before the trip it only shows that it\'s on', await isOn() && await p.locator('#share-text').count() === 0);
  await p.waitForTimeout(800);
  ok('and sends nothing', !s.posts.slice(from).some(function (b) { return /38\.8/.test(b); }) && !spots().length);
  await p.close();
  ok('the server refuses a spot on other days too', s.run("sync({ k: '" + PAT + "' }, { spot: { lat: 38.9, lng: -77, at: Date.now() } })").spot === false && !spots().length);

  setClock('2027-06-01T10:00:00-04:00');
  s.expire();
  p = await c.newPage();
  p.on('pageerror', function (e) { ok('no page errors', false, e.message); });
  await p.clock.install({ time: new Date('2027-06-01T10:00:00-04:00') });
  await p.goto(home + '?k=' + PAT);
  ok('on a trip day it sends when the app opens', await share('Bus 1 last sent') && spots().length === 1, [await text(p, '#home-share'), spots()]);
  const spot = spots()[0] || {};
  ok('keeping only the bus, a rounded place and the time', Object.keys(spot).sort().join() === 'at,bus,lat,lng' && spot.bus === '1' && spot.lat === 38.889 && spot.lng === -77.05, spot);
  ok('the exact place never leaves the phone', !s.posts.some(function (b) { return /38\.88934|77\.05021/.test(b); }));
  if (process.env.SHOTS) { await p.locator('#home-share').scrollIntoViewIfNeeded(); await p.waitForTimeout(400); await p.screenshot({ path: process.env.SHOTS + '/share-on.png' }); }
  const sends = function () { return s.posts.slice(from).filter(function (b) { return JSON.parse(b).req.spot; }).length; };
  from = s.posts.length;
  const pass = async function (min) { for (let i = 0; i < min * 2; i++) { await p.clock.runFor(30000); await new Promise(function (r) { setTimeout(r, 60); }); } };
  await pass(13);
  ok('it doesn\'t send again right away', sends() === 0, sends());
  await pass(6);
  ok('but does after about 15 minutes, and replaces the last spot', sends() === 1 && spots().length === 1, [sends(), spots()]);
  await c.signal(false);
  await p.click('[data-act=share]');
  await p.clock.runFor(1000);
  await p.close();
  ok('turned off with no signal, the server doesn\'t know yet', spots().length === 1);
  await c.signal(true);
  p = await c.open(home + '?k=' + PAT);
  await p.waitForTimeout(500);
  ok('the next time there\'s signal, the spot is erased', !spots().length && !(await isOn()));
  if (process.env.SHOTS) { await p.locator('#home-share').scrollIntoViewIfNeeded(); await p.screenshot({ path: process.env.SHOTS + '/share-off.png' }); }
  s.run('Date.now = realNow'); s.expire();
  await p.close();

  // ---- a new version
  web.version = 'v2'; web.extra = '\nwindow.NEW_VERSION = true;';
  p = await c.open(home + '?k=' + PAT);
  const isNew = function (name) { return p.waitForFunction(function (n) { return window[n] === true; }, name, { timeout: 6000 }).then(function () { return true; }, function () { return false; }); };
  ok('a new version shows the first time the app is opened', await isNew('NEW_VERSION'));
  web.version = 'v3'; web.extra += '\nwindow.NEWER_VERSION = true;';
  await p.waitForTimeout(500);
  await p.click('[data-act=nav][data-view=roster]');
  await p.click('[data-act=refresh]');
  await p.waitForFunction(async function () { return (await caches.keys()).includes('chaperone-v3'); });
  await p.waitForTimeout(800);
  ok('it doesn\'t reload under someone using another screen', await p.evaluate(function () { return !window.NEWER_VERSION; }));
  await p.click('[data-act=nav][data-view=home]');
  await p.click('[data-act=refresh]');
  ok('tapping refresh on Home brings it in', await isNew('NEWER_VERSION'));
  await p.waitForTimeout(700);
  await p.close();
  await c.signal(false);
  p = await c.open(home + '?k=' + PAT);
  ok('a new version arrives, and works with no signal', await p.evaluate(function () { return window.NEW_VERSION === true; }) && await text(p, '#me-name') === 'Pat Example');
  const copies = await p.evaluate(async function () { return (await caches.keys()).sort().join(); });
  ok('old copies are cleaned up', copies === 'chaperone-v3,games-v3', copies);
  await p.close();
  await c.close();

  // ---- the old address
  s = makeServer();
  ok('without APP_URL there is no link to send, and the old address gives none', s.link() === '' && /ask the trip leader/.test(s.page({ k: PAT })) && !s.page({ k: PAT }).includes(PAT));
  s.props.APP_URL = 'https://example.github.io/app/chaperone/';
  ok('emails use the hosted page', /Saved on this phone\./.test(s.email('x')) && s.link() === s.props.APP_URL);
  ok('and the old address points there, key included', s.page({ k: PAT }).includes('href="' + s.props.APP_URL + '?k=' + PAT + '"'));

  await browser.close();
  site.close();
  console.log(bad ? bad + ' FAILED' : 'All passed');
  process.exit(bad ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
