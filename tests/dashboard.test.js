/*
 * Opens the Monumental Dashboard (Dashboard/ in slay-the-trip) in a real browser,
 * with its real server code reading made-up tabs. Set SHOTS to a folder for pictures.
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const helpers = require('./helpers');

const REPO = process.env.SERVER_REPO || path.join(__dirname, '..', '..', 'slay-the-trip');
let bad = 0;
const ok = function (name, pass, extra) {
  console.log((pass ? 'ok   ' : 'FAIL ') + name + (pass || extra === undefined ? '' : ' ' + JSON.stringify(extra)));
  if (!pass) bad++;
};

const now = Date.now();
const back = function (min) { return new Date(now - min * 60000); };
const SEEN = ['Name', 'Email', 'Role', 'First Seen', 'Last Seen', 'Phone', 'Version', 'Saved on Phone', 'Waiting to Send'];
const students = ['Ana Example', 'Ben Example', 'Cam Example', 'Dee Example', 'Eli Example', 'Fay Example'];
const mail = function (n) { return n.split(' ')[0].toLowerCase() + '@example.org'; };

function makeServer(tabs) {
  const s = helpers.makeServer('Dashboard', tabs, { Artsy: 'https://script.google.com/macros/s/ARTSY/exec', Wordly: 'https://script.google.com/macros/s/WORDLY/exec' });
  s.addBook(s.run('ROSTER_SHEET_ID'), {
    Students: [['Student Name', 'Email', 'Key']].concat(students.map(function (n) { return [n, mail(n), '9'.repeat(32)]; })),
    Chaperones: [['Name', 'Email', 'Key'], ['Pat Example', 'pat@example.org', '8'.repeat(32)], ['Sam Example', 'sam@example.org', '7'.repeat(32)]]
  });
  s.user = 'owner@example.org';
  s.ctx.Session = {
    getScriptTimeZone: function () { return 'America/New_York'; },
    getEffectiveUser: function () { return { getEmail: function () { return 'owner@example.org'; } }; },
    getActiveUser: function () { return { getEmail: function () { return s.user; } }; }
  };
  s.ctx.Utilities.parseDate = function () { return new Date(now - 6 * 3600000); }; // "today" started 6 hours ago
  s.ctx.UrlFetchApp = {
    fetch: function (url) {
      if (/WORDLY/.test(url)) return { getContentText: function () { return '<h1>Sorry</h1>'; }, getResponseCode: function () { return 500; } };
      return { getContentText: function () { return '{"ok":true}'; }, getResponseCode: function () { return 200; } };
    },
    fetchAll: function (list) { return list.map(function () { return { getContentText: function () { return "const VERSION = 'new1';"; } }; }); }
  };
  return s;
}

async function open(browser, s) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  page.on('pageerror', function (e) { ok('no page errors', false, e.message); });
  await page.exposeFunction('serve', function (fn, args) { return JSON.stringify(s.ctx[fn].apply(null, args)); });
  await page.addInitScript(function () {
    const run = function (yes, no) {
      return new Proxy({}, { get: function (t, k) {
        if (k === 'withSuccessHandler') return function (f) { return run(f, no); };
        if (k === 'withFailureHandler') return function (f) { return run(yes, f); };
        return function () { window.serve(k, Array.from(arguments)).then(function (r) { yes(r === undefined ? undefined : JSON.parse(r)); }, no); };
      } });
    };
    window.google = { script: { run: run() } };
  });
  const html = fs.readFileSync(path.join(REPO, 'Dashboard', 'Index.html'), 'utf8').replace(/<\?= appName \?>/g, 'Monumental Dashboard');
  await page.route('http://dash.test/', function (r) { r.fulfill({ contentType: 'text/html', body: html }); });
  await page.goto('http://dash.test/');
  await page.waitForFunction(function () { return document.getElementById('refresh').textContent === 'Refresh'; });
  return page;
}

(async function () {
  const browser = await chromium.launch();
  const tabs = {
    Problems: [['Time', 'App', 'Type', 'Where', 'What Happened', 'Times', 'People', 'Names', 'Phone', 'Version', 'Fixed'],
      [back(50), 'Wordly', 'App error', 'Save a score', 'Sheet <b>is</b> busy', 3, 2, 'Ana Example, Ben Example', '', '', ''],
      [back(20), 'Wordly', 'App error', 'Save a score', 'Sheet <b>is</b> busy', 2, 2, 'Ben Example, Cam Example', '', '', ''],
      [back(30), 'Student', 'Phone error', 'On the screen', 'x is undefined', 1, 1, 'Dee Example', 'iPhone, Safari 26', 'old0', ''],
      [back(60), 'DC Trivia', 'App error', 'Save a score', 'Already handled', 1, 1, 'Ana Example', '', '', back(10)],
      [back(60 * 24 * 30), 'DC Trivia', 'App error', 'Save a score', 'Long ago', 1, 1, 'Ana Example', '', '', '']],
    'Run Times': [['Time', 'App', 'Job', 'Runs', 'Average Seconds', 'Slowest Seconds', 'Failed'],
      [back(20), 'Wordly', 'Save a score', 10, 1, 4, 5], [back(10), 'Wordly', 'Save a score', 10, 3, 12.5, 0], [back(60 * 24), 'Wordly', 'Save a score', 99, 9, 99, 99]],
    'Seen: Student': [SEEN].concat(students.slice(0, 4).map(function (n, i) { return [n, mail(n), 'Student', back(9000), back(i === 3 ? 1500 : 30 + i), 'iPhone, Safari 26', i ? 'new1' : 'old0', i === 1 ? 'No' : 'Yes', 0]; }),
      [['Gone Example', 'gone@example.org', 'Student', back(9000), back(5), '', '', 'Yes', 0]]),
    'Seen: Chaperone': [SEEN, ['Pat Example', 'pat@example.org', 'Nurse', back(9000), back(15), 'Android, Chrome 140', 'new1', 'Yes', 2]],
    'Seen: Wordly': [SEEN, ['Ana Example', 'ana@example.org', 'Student', back(9000), back(3), '', '', '', '']]
  };
  let s = makeServer(tabs);
  let p = await open(browser, s);
  const text = await p.locator('main').innerText();
  ok('counts who is ready, from the roster', /3 of 6/.test(text), text.slice(0, 300));
  ok('someone off the roster is left out', !/Gone Example/.test(text));
  ok('chaperones not yet active come first', /1 of 2 active today\s+Sam Example\s+Not yet today/.test(text), text);
  ok('the same problem is one card, added together', (text.match(/Wordly: Save a score/g) || []).length === 1 && /3 people, 5 times/.test(text), text);
  ok('text from the sheet is never code', /Sheet <b>is<\/b> busy/.test(text));
  ok('fixed and old problems are gone', !/Already handled|Long ago/.test(text));
  ok('an app that fails is called out', /Wordly isn't answering/.test(text) && /Something's broken\. 4 things need a look/.test(text), text.slice(0, 200));
  ok('stuck taps are shown, with no medication details', /2 updates stuck on Pat Example's phone/.test(text));
  ok('keys never reach the page', !/(\d)\1{31}/.test(JSON.stringify(s.ctx.getDashboard())));
  const run = s.ctx.getDashboard().runs.Wordly['Save a score'];
  ok('run times are today\'s, averaged', run.runs === 20 && run.total === 40 && run.slowest === 12.5 && run.failed === 5, run);
  ok('nothing runs off the side', await p.evaluate(function () { return document.documentElement.scrollWidth <= innerWidth; }));
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/dashboard.png', fullPage: true });

  await p.fill('#search', 'ana');
  ok('finds a person', /Ana Example[\s\S]*older version of the app/.test(await p.locator('main').innerText()));

  tabs.Problems.push([new Date(now + 60000), 'Wordly', 'App error', 'Save a score', 'Sheet <b>is</b> busy', 1, 1, 'Eli Example', '', '', '']);
  await p.locator('.card', { hasText: 'Wordly: Save a score' }).locator('button').click();
  await p.waitForFunction(function () { return !/Wordly: Save a score\s+Sheet/.test(document.body.innerText); });
  ok('Mark fixed marks both rows, but not one that came later', tabs.Problems[1][10] && tabs.Problems[2][10] && !tabs.Problems[3][10] && !tabs.Problems[6][10], tabs.Problems);

  s.user = 'someone@example.org';
  ok('nobody else can use it', ['getDashboard', 'checkApp', 'markFixed', 'doGet'].every(function (f) { try { s.ctx[f]({}); return false; } catch (e) { return /only for its owner/.test(e.message); } }));
  await p.close();

  s = makeServer({});
  s.ctx.SpreadsheetApp.openById = function () { throw new Error('no'); };
  p = await open(browser, s);
  ok('an empty spreadsheet and a missing roster still open', /Trip Roster isn't loading/.test(await p.locator('main').innerText()));

  await browser.close();
  console.log(bad ? bad + ' FAILED' : 'All passed');
  process.exit(bad ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
