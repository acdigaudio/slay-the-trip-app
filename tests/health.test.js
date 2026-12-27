/*
 * Checks what the apps tell the Monumental Dashboard (Health.js in slay-the-trip,
 * shared/health.js here): problems, run times and who was last seen, and that a
 * broken dashboard spreadsheet never breaks an app.
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const helpers = require('./helpers');
const { site } = helpers;

const ONE = '1'.repeat(32);
const TWO = '2'.repeat(32);
const PAT = 'a'.repeat(32);
const REPO = process.env.SERVER_REPO || path.join(__dirname, '..', '..', 'slay-the-trip');
let bad = 0;
const ok = function (name, pass, extra) {
  console.log((pass ? 'ok   ' : 'FAIL ') + name + (pass || extra === undefined ? '' : ' ' + JSON.stringify(extra)));
  if (!pass) bad++;
};

/** An app with an empty dashboard spreadsheet: s.dash holds its tabs. s.write() writes what's waiting. */
function start(app, tabs, props, others) {
  const dash = {};
  const s = helpers.makeServer(app, tabs, props || {}, others);
  s.dash = dash;
  s.dashId = s.run('HEALTH_SHEET_ID');
  s.addBook(s.dashId, dash);
  s.write = function () { ['h_rest', 'h_hurry', 'h_asked', 'h_busy'].forEach(function (k) { s.mem.delete(k); }); return s.ctx.doGet({ parameter: { health: '1' } }); };
  s.rows = function (tab) { return (dash[tab] || []).slice(1); };
  return s;
}
function chaperone() {
  return start('Chaperone', {
    Students: [['Student Name', 'Gender', 'Room #', 'Bus #'], ['Test Student One', 'F', '101', '1']],
    Chaperones: [['Name', 'Email', 'Key', 'Role'], ['Pat Example', 'pat@example.org', PAT, 'Nurse']],
    Itinerary: [['Date', 'Time', 'Item'], ['6/1/2027', '9:00 AM', 'Zoo']],
    Config: [['Setting', 'Value'], ['Trip Start Date', '6/1/2027']]
  });
}
function game(app) {
  return start(app, {}, { PLAYER_SHEET_ID: 'ROSTER' }, { ROSTER: {
    Students: [['Student Name', 'Email', 'Key'], ['Test One', 'one@example.org', ONE], ['Test Two', 'two@example.org', TWO]],
    Chaperones: [['Name', 'Email', 'Key'], ['Pat Example', 'pat@example.org', PAT]]
  } });
}

(async function () {
  // ---- every app has the same Health.js
  const apps = ['ArtifactInvestigator', 'ArtsyIdler', 'Chaperone', 'DCTrivia', 'HMS2DC', 'Sorter', 'Student', 'Survey', 'Wordly'];
  const copies = apps.map(function (a) { return fs.readFileSync(path.join(REPO, a, 'Health.js'), 'utf8'); });
  ok('Health.js is the same in every app', copies.every(function (c) { return c === copies[0]; }));

  // ---- a game
  let s = game('Wordly');
  const save = function (key, level) { return s.ctx.saveWinToSheet(key, level, 3); };
  ok('a score still saves', save(ONE, 'easy').success === true && s.tabs.Scores.length === 2);
  ok('the first note is written right away', s.rows('Seen: Wordly').length === 1 && s.rows('Seen: Wordly')[0][0] === 'Test One', s.dash);
  save(TWO, 'easy'); save(ONE, 'hard'); save(ONE, 'medium');
  ok('later notes wait, so the spreadsheet is left alone', s.rows('Seen: Wordly').length === 1 && s.rows('Run Times').length === 1);
  s.write();
  ok('then everyone is written together, one row each', s.rows('Seen: Wordly').length === 2, s.rows('Seen: Wordly'));
  const runs = s.rows('Run Times').filter(function (r) { return r[2] === 'Save a score'; });
  ok('every run is counted', runs.reduce(function (n, r) { return n + r[3]; }, 0) === 4 && runs.every(function (r) { return r[6] === 0; }), runs);

  // ---- problems
  s = game('Wordly');
  save(ONE, 'easy'); // uses up the first write
  s.ctx.openTable_ = function () { throw new Error('Sheet is broken for bob@example.org ' + ONE); };
  ok('the player gets the usual answer', save(ONE, 'hard').success === false);
  save(TWO, 'hard'); save(TWO, 'hard');
  s.write();
  let p = s.rows('Problems');
  ok('the same problem is one row, with how many times and who', p.length === 1 && p[0][5] === 3 && p[0][6] === 2 && p[0][7].split(', ').sort().join() === 'Test One,Test Two', p);
  ok('no keys or emails in a problem', p[0] && !/@|1111/.test(p[0].join(' ')) && /\(email\) \(key\)/.test(p[0][4]), p[0]);
  ok('a problem the app caught counts as a failed run', s.rows('Run Times').some(function (r) { return r[6] === 3; }), s.rows('Run Times'));

  s = game('DCTrivia');
  let said = '';
  try { s.ctx.getUserStatus('Monday', 'f'.repeat(32)); } catch (e) { said = e.message; }
  s.write();
  p = s.rows('Problems');
  ok('an unknown link is noted once and still refused', /from your portal/.test(said) && p.length === 1 && p[0][2] === 'Bad link', [said, p]);

  // ---- a broken dashboard spreadsheet
  s = game('Wordly');
  const real = s.ctx.SpreadsheetApp.openById;
  s.ctx.SpreadsheetApp.openById = function (id) { if (id === s.dashId) throw new Error('no access'); return real(id); };
  ok('the app works when the dashboard sheet is broken', save(ONE, 'easy').success === true);
  s.ctx.SpreadsheetApp.openById = real;
  s.write();
  ok('and nothing was lost', s.rows('Seen: Wordly').length === 1 && s.rows('Run Times')[0][3] === 1, s.dash);

  // ---- reports from a page inside Apps Script
  s = game('Wordly');
  s.ctx.reportProblem('f'.repeat(32), 'made up', 'x');
  s.ctx.reportProblem(ONE, '=HYPERLINK("x")', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) Version/26.1 Mobile/15E148 Safari/604.1');
  s.write();
  p = s.rows('Problems').filter(function (r) { return r[2] === 'Phone error'; });
  ok('only people on the list can report', p.length === 1 && p[0][7] === 'Test One', p);
  ok('a report can\'t be a formula, and names the phone', p[0] && p[0][4][0] === "'" && p[0][8] === 'iPhone, Safari 26', p[0]);

  // ---- the health check
  const answer = JSON.parse(s.write().text);
  ok('the health check answers', answer.ok === true && answer.app === 'Wordly' && Object.keys(answer).length === 3, answer);

  // ---- the chaperone app, on a phone
  await new Promise(function (r) { site.listen(0, r); });
  const browser = await chromium.launch();
  s = chaperone();
  const c = await helpers.phone(browser, s, ok);
  let page = await c.open('http://localhost:' + site.address().port + '/chaperone/?k=' + PAT);
  await page.waitForFunction(function () { return /Opens without signal/.test(document.getElementById('home-offline').textContent); }, null, { timeout: 8000 }).catch(function () {});
  await c.signal(false);
  await page.evaluate(function () { window.Health.note('On the screen', new Error('It broke in the museum')); window.Health.note('On the screen', new Error('It broke in the museum')); });
  await page.close();
  await c.signal(true);
  page = await c.open('http://localhost:' + site.address().port + '/chaperone/?k=' + PAT);
  await page.evaluate(function () { return window.DCP.sync({}); });
  await page.waitForTimeout(300);
  s.write();
  p = s.rows('Problems').filter(function (r) { return /museum/.test(r[4]); });
  ok('a problem with no signal arrives later, once', p.length === 1 && p[0][5] === 1 && p[0][7] === 'Pat Example', s.rows('Problems'));
  const pat = s.rows('Seen: Chaperone')[0];
  ok('the chaperone was seen, with the app saved and nothing waiting', pat && pat[0] === 'Pat Example' && pat[2] === 'Nurse' && pat[6] === 'v1' && pat[7] === 'Yes' && pat[8] === 0, pat);
  ok('the phone forgets a problem once it\'s sent', await page.evaluate(function () { return window.Health.report().problems.length; }) === 0);
  s.ctx.doPost({ postData: { contents: JSON.stringify({ cred: { k: PAT }, req: { outbox: [], health: { waiting: 3 } } }) } });
  s.write();
  ok('taps stuck on a phone show up', s.rows('Seen: Chaperone')[0][8] === 3, s.rows('Seen: Chaperone'));

  s = chaperone();
  s.ctx.doPost({ postData: { contents: JSON.stringify({ cred: { k: PAT }, req: { health: null, outbox: [] } }) } });
  s.write();
  ok('sending taps someone left on a shared phone doesn\'t count as seeing them', s.rows('Seen: Chaperone').length === 0 && s.rows('Run Times').length > 0, s.dash);

  // ---- the page reporter, which each game puts in its <head>
  s = game('Wordly');
  page = await browser.newPage();
  await page.setContent('<html><head><script>window.got = []; window.google = { script: { run: { withFailureHandler: function () { return { reportProblem: function (k, w) { window.got.push([k, w]); } }; } } } };</script>' + s.run('healthPage_("' + ONE + '")') + '</head><body></body></html>');
  await page.evaluate(function () { for (let i = 0; i < 2; i++) setTimeout(function () { null.x; }, 0); Promise.reject(new Error('later')); return new Promise(function (r) { setTimeout(r, 200); }); });
  const got = await page.evaluate(function () { return window.got; });
  ok('a game reports each error on the screen once', got.length === 2 && got.every(function (g) { return g[0] === ONE; }), got);

  await browser.close();
  site.close();
  console.log(bad ? bad + ' FAILED' : 'All passed');
  process.exit(bad ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
