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
  s.addBook(s.run('PEOPLE_SHEETS.sorter'), {
    Girls: [['Student Name', 'Email', 'Key']].concat(students.map(function (n) { return [n, mail(n), '9'.repeat(32)]; })), Boys: [['Student Name', 'Email', 'Key']]
  });
  s.addBook(s.run('PEOPLE_SHEETS.portal'), {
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

/** The buttons and the map, with the real scripts of the apps they talk to. */
async function buttons(browser) {
  const key = function (n) { return String(n).repeat(32); };
  const tabs = {};
  const s = makeServer(tabs);
  ok('the dashboard changes keys in the same spreadsheets the apps read', s.run('KEY_BOOKS.sorter.id === PEOPLE_SHEETS.sorter && KEY_BOOKS.chaperones.id === PEOPLE_SHEETS.portal'));
  const DASH = s.run("KEY_BOOKS"), HEALTH_ID = '1ZXJyS85b5PnCk8H1N7qQIVSKX5wVRAwz7Hv2Rv9q0Js';
  const girls = [['Student Name', 'Email', 'Room #', 'Key'], ['Ana Example', 'ana@example.org', '101', key(1)], ['Zoë Example', 'zoe@example.org', '101', key(2)]];
  const boys = [['Key', 'Student Name', 'Email'], [key(3), 'Ben Example', 'ben@example.org'], [key(3), 'Eli Example', 'eli@example.org']];
  const survey = [['Student Name', 'Gender', 'Email', 'Key', 'Submitted'], ['Ben Example', 'M', 'ben@example.org', key(3), true], ['Zoë Example', 'F', 'zoe@example.org', key(2), true]];
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }).split('-');
  const chaperones = [['Name', 'Email', 'Role', 'Bus Override', 'Key'], ['Pat Example', 'pat@example.org', 'Nurse', '1', key(8)], ['Sam Example', 'sam@example.org', 'Chaperone', '1', key(7)], ['Kim Example', 'kim@example.org', 'Chaperone', '2', key(6)]];
  const portalTabs = { Students: [['Student Name', 'Email', 'Key']].concat(girls.slice(1).map(function (r) { return [r[0], r[1], r[3]]; })) };
  s.addBook(DASH.sorter.id, { Girls: girls, Boys: boys });
  s.addBook(DASH.survey.id, { 'Student Data': survey });
  s.addBook(DASH.chaperones.id, { Chaperones: chaperones });
  const url = function (n) { return 'https://script.google.com/macros/s/' + n + '/exec'; };
  Object.assign(s.props, { Student: url('STUDENT'), Chaperone: url('CHAPERONE') });
  const book = {}; book[HEALTH_ID] = tabs;
  const apps = {
    STUDENT: helpers.makeServer('Student', portalTabs, { APP_URL: 'https://app.test/student/' }, book),
    CHAPERONE: helpers.makeServer('Chaperone', {
      Chaperones: chaperones, Students: [['Student Name', 'Chaperone', 'Bus #', 'Room #']],
      Config: [['Setting', 'Value'], ['Trip Start Date', Number(today[1]) + '/' + Number(today[2]) + '/' + today[0]]], Itinerary: [['Date', 'Time', 'Bus', 'Item']]
    }, { APP_URL: 'https://app.test/chaperone/' }, book),
    WORDLY: helpers.makeServer('Wordly', {}, {}, book)
  };
  const sent = [];
  const answer = function (q) {
    const app = apps[/s\/(\w+)\/exec/.exec(q.url)[1]];
    if (q.method === 'post') sent.push({ app: app, text: q.payload });
    const text = q.method !== 'post' ? '{"ok":true}' : app ? app.post(q.payload) : '{"ok":false,"msg":"Unknown request."}'; // Artsy Idler isn't updated yet
    return { getContentText: function () { return text; }, getResponseCode: function () { return 200; } };
  };
  s.ctx.UrlFetchApp = { fetch: function (u) { return answer({ url: u }); }, fetchAll: function (list) { return list.map(function (q) { return /sw\.js/.test(q.url) ? { getContentText: function () { return ''; } } : answer(q); }); } };
  s.ctx.Utilities.base64Encode = function (b) { return Buffer.from(b).toString('base64'); };
  const pins = [];
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEklEQVR4nGPcvHY1AwMDEwMDAwAR0QH3m1sJ5wAAAABJRU5ErkJggg==', 'base64');
  const map = { setSize: function () { return map; }, setCenter: function () { return map; }, setZoom: function () { return map; }, setMarkerStyle: function (a, c, l) { pins.push(l); return map; }, addMarker: function () { return map; }, getBlob: function () { return { getBytes: function () { return png; } }; } };
  s.ctx.Maps = { newStaticMap: function () { return map; }, StaticMap: { MarkerSize: { MID: 'mid' } } };

  // Three phones share: two on bus 1, one on bus 2 from too long ago
  const share = function (k, lat, min) { return JSON.parse(apps.CHAPERONE.post(JSON.stringify({ cred: { k: k }, req: { spot: { lat: lat, lng: -77.03, at: now - min * 60000 } } }))); };
  ok('chaperones\' phones can share a spot today', share(key(8), 38.891, 20).spot === true && share(key(7), 38.897, 3).spot === true && share(key(6), 38.9, 170).spot === true);
  apps.CHAPERONE.mem.forEach(function (v, k) { if (/^spot_/.test(k) && /"bus":"2"/.test(v)) apps.CHAPERONE.mem.set(k, v.replace(/"at":\d+/, '"at":' + (now - 200 * 60000))); });

  const p = await open(browser, s);
  const main = function () { return p.locator('main').innerText(); };
  let text = await main();
  ok('the map lists each bus, with its newest spot', /Bus 1\s*3 minutes ago, from 2 phones/.test(text) && /Bus 2\s*No spot yet/.test(text) && pins.join() === '1', [text.slice(0, 900), pins]);
  ok('and links to it', /query=38\.897,-77\.03$/.test(await p.locator('a', { hasText: 'Open in Maps' }).first().getAttribute('href')));
  ok('the map never says whose phone', !/Pat|Sam|Kim/.test(JSON.stringify(s.ctx.getBusMap())));

  // An ordinary day, long before the trip
  const mem = apps.CHAPERONE.mem, kept = new Map(mem);
  Array.from(mem.keys()).filter(function (k) { return /^spot_/.test(k); }).forEach(function (k) { mem.delete(k); });
  mem.set('b_ptr', mem.get('b_ptr').replace(/"days":\[[^\]]*\]/, '"days":[]'));
  await p.click('#refresh');
  ok('with no spots, the map still shows and says when pins come', await p.waitForFunction(function () { return /Pins will show here on trip days/.test(document.body.innerText); }, null, { timeout: 5000 }).then(function () { return true; }, function () { return false; }) && await p.locator('img.map').count() === 1 && /Bus 1\s*No spot yet/.test(await main()), (await main()).slice(0, 700));
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/dashboard-nospots.png' });
  await p.waitForFunction(function () { return document.getElementById('refresh').textContent === 'Refresh'; });
  const post = apps.CHAPERONE.post;
  apps.CHAPERONE.post = function () { return '<h1>Busy</h1>'; };
  await p.click('#refresh');
  ok('and when the chaperone app is down, it says why', await p.waitForFunction(function () { return /didn't say where the buses are: No answer/.test(document.body.innerText); }, null, { timeout: 5000 }).then(function () { return true; }, function () { return false; }) && await p.locator('img.map').count() === 1);
  await p.waitForFunction(function () { return document.getElementById('refresh').textContent === 'Refresh'; });
  apps.CHAPERONE.post = post;
  mem.clear(); kept.forEach(function (v, k) { mem.set(k, v); });

  const find = async function (name) { await p.fill('#search', name); return p.locator('.line', { hasText: name }).last(); };
  const says = async function (re, ms) { return p.waitForFunction(function (src) { return new RegExp(src).test(document.querySelector('main').innerText); }, re.source, { timeout: ms || 5000 }).then(function () { return true; }, function () { return false; }); };
  let row = await find('Ana Example');
  await row.locator('button', { hasText: 'Send link' }).click();
  ok('it asks before sending', await says(/It goes to ana@example\.org/) && !apps.STUDENT.mail.length);
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/dashboard-buttons.png', fullPage: true });
  await p.locator('button', { hasText: 'Cancel' }).click();
  ok('Cancel sends nothing', !apps.STUDENT.mail.length && await p.locator('.ask').count() === 0);
  await row.locator('button', { hasText: 'Send link' }).click();
  await p.locator('button', { hasText: 'Yes, send it' }).click();
  ok('sends a student their link', await says(/Sent to ana@example\.org/) && apps.STUDENT.mail.length === 1 && apps.STUDENT.mail[0].to === 'ana@example.org' && apps.STUDENT.mail[0].htmlBody.includes('student/?k=' + key(1)), apps.STUDENT.mail);
  await p.locator('.ask button', { hasText: 'OK' }).click();

  await p.clock.install();
  row = await find('Zoë Example');
  await row.locator('button', { hasText: 'Replace link' }).click();
  if (process.env.SHOTS) await p.locator('.ask').screenshot({ path: process.env.SHOTS + '/dashboard-replace.png' });
  await p.locator('button', { hasText: 'Yes, replace it' }).click();
  ok('replacing waits until the portal has the new key', await says(/Key replaced\. Waiting for the student portal/) && apps.STUDENT.mail.length === 1);
  const fresh = girls[2][3];
  ok('the key changes in the Sorter and the Survey, for that student only', fresh !== key(2) && /^[a-z0-9]{32}$/.test(fresh) && survey[2][3] === fresh && survey[1][3] === key(3) && girls[1][3] === key(1));
  portalTabs.Students[2][2] = fresh; // the import catches up
  await p.clock.fastForward(21000);
  ok('then the new link goes out', await says(/Done\. The new link is on its way to zoe@example\.org/) && apps.STUDENT.mail[1].htmlBody.includes('?k=' + fresh), await main());
  const load = function (k) { return JSON.parse(apps.STUDENT.post(JSON.stringify({ cred: { k: k }, fn: 'logLogin' }))).ok; };
  ok('the old link stops working right away', !load(key(2)) && load(fresh));
  await p.locator('.ask button', { hasText: 'OK' }).click();

  row = await find('Ben Example');
  await row.locator('button', { hasText: 'Replace link' }).click();
  await p.locator('button', { hasText: 'Yes, replace it' }).click();
  ok('two people with one key is left alone', await says(/Nothing was changed\. Someone else in the Sorter has the same key/) && boys[1][0] === key(3));
  await p.locator('.ask button', { hasText: 'OK' }).click();

  row = await find('Pat Example');
  await row.locator('button', { hasText: 'Replace link' }).click();
  ok('it warns what a chaperone\'s old phone will do', await says(/erases its saved trip data/));
  await p.locator('button', { hasText: 'Yes, replace it' }).click();
  ok('replaces a chaperone\'s link', await says(/on its way to pat@example\.org/) && chaperones[1][4] !== key(8) && apps.CHAPERONE.mail[0].htmlBody.includes('?k=' + chaperones[1][4]), await main());
  ok('and the old one is refused, so that phone erases its copy', share(key(8), 38.9, 1).code === 'AUTH');
  await p.locator('.ask button', { hasText: 'OK' }).click();

  const game = function (n) { return p.locator('.tiles .card', { hasText: n }); };
  await game('Wordly').locator('button').click();
  ok('pauses a game in the game and both apps', await says(/Paused since/) && ['WORDLY', 'STUDENT', 'CHAPERONE'].every(function (a) { return apps[a].props.PAUSED_GAMES === 'Wordly'; }), await game('Wordly').innerText());
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/dashboard-paused.png', fullPage: true });
  await game('Artsy').locator('button').click();
  ok('says which app a pause didn\'t reach', await says(/Didn't reach Artsy Idler \(Needs its new version deployed\)/) && apps.STUDENT.props.PAUSED_GAMES === 'Wordly,Artsy');
  await game('Wordly').locator('button', { hasText: 'Unpause' }).click();
  await p.waitForFunction(function () { return Array.from(document.querySelectorAll('.tiles .card')).some(function (c) { return /Wordly/.test(c.innerText) && /\nPause$/.test(c.innerText.trim()); }); });
  ok('unpauses one and leaves the other', apps.WORDLY.props.PAUSED_GAMES === '' && apps.CHAPERONE.props.PAUSED_GAMES === 'Artsy');
  ok('nothing runs off the side with everything open', await p.evaluate(function () { return document.documentElement.scrollWidth <= innerWidth; }));

  // The apps answer anyone on the internet
  const count = apps.STUDENT.mail.length;
  const last = sent.filter(function (o) { return o.app === apps.STUDENT && /sendLink/.test(o.text); }).pop().text;
  const refused = function (t) { const a = JSON.parse(apps.STUDENT.post(t)); return a.order === true && a.ok === false && /isn't from the dashboard/.test(a.msg); };
  ok('an order can\'t be used twice', refused(last));
  ok('or changed, or made up', refused(last.replace('zoe@', 'eve@')) && refused('{"order":"sendLink","args":{}}') && apps.STUDENT.mail.length === count);
  const text2 = '{"order":"pause","args":{"game":"Trivia","on":true}}';
  tabs.Orders[1] = [s.ctx.orderMark_(text2), new Date(Date.now() - 6 * 60000)];
  ok('or used late', refused(text2));
  for (let i = 0; i < 25; i++) s.ctx.getBusMap();
  ok('the Orders tab stays short', tabs.Orders.length === 21, tabs.Orders.length);
  const written = JSON.stringify([tabs['Button Log'], tabs.Orders]);
  ok('each button is logged, with no keys', tabs['Button Log'].length === 9 && ![key(1), key(2), fresh, key(8), chaperones[1][4]].some(function (k) { return written.includes(k); }), tabs['Button Log']);
  ok('nor do keys reach the page', ![fresh, chaperones[1][4]].some(function (k) { return JSON.stringify(s.ctx.getDashboard()).includes(k); }));
  s.user = 'someone@example.org';
  ok('nobody else can press the buttons', ['sendLink', 'replaceKey', 'pauseGame', 'getBusMap'].every(function (f) { try { s.ctx[f]({}); return false; } catch (e) { return /only for its owner/.test(e.message); } }));
  const same = ['Chaperone', 'Student', 'DCTrivia', 'Wordly', 'ArtsyIdler', 'ArtifactInvestigator', 'HMS2DC'].map(function (a) { return fs.readFileSync(path.join(REPO, a, 'Orders.js'), 'utf8'); });
  ok('Orders.js is the same in every app', same.every(function (x) { return x === same[0]; }));
  await p.close();
}

/** The trip settings card, and the button that makes the tab. */
async function settings(browser) {
  const s = makeServer({});
  const roster = {};
  const portal = { Settings: [['trip_active', false], ['Demo Day', 'monday'], ['Trip Start Date', new Date('2027-06-07T04:00:00Z')]] };
  s.addBook(s.rosterId, roster);
  s.addBook(s.run('STUDENT_SHEET_ID'), portal);
  const p = await open(browser, s);
  const card = p.locator('h2', { hasText: 'Trip settings' }).locator('+ .card');
  ok('offers to make the Settings tab', /no Settings tab yet/.test(await card.innerText()));
  await card.locator('button').click();
  await p.waitForFunction(function () { return /The settings look right/.test(document.body.innerText); }, null, { timeout: 5000 }).catch(function () {});
  const value = function (row) { return (roster.Settings || []).filter(function (r) { return r[0] === row; }).map(function (r) { return r[1]; })[0]; };
  ok('it starts with what the apps used', value('Trip start date') === '6/7/2027' && value('Trip days') === 4 && value('Trip on') === 'No' && value('Demo day') === 'Monday' && value('Support email') === '' && /ARTSY\/exec/.test(value('Artsy Idler address')), roster);
  ok('and the card says it looks right', /The settings look right/.test(await card.innerText()), await card.innerText());
  if (process.env.SHOTS) await card.screenshot({ path: process.env.SHOTS + '/settings.png' });

  roster.Settings.forEach(function (r) { if (r[0] === 'Trip start date') r[1] = '6/8/2027'; if (r[0] === 'Trip on') r[1] = 'maybe'; });
  s.ctx.makeSettings();
  ok('pressing it again changes nothing', value('Trip start date') === '6/8/2027');
  await p.locator('#refresh').click();
  await p.waitForFunction(function () { return /isn't a Monday/.test(document.body.innerText); }, null, { timeout: 5000 }).catch(function () {});
  ok('it says what\'s wrong', /isn't a Monday/.test(await card.innerText()) && /"Trip on" can't be used/.test(await card.innerText()), await card.innerText());
  s.user = 'someone@example.org';
  ok('nobody else can make the tab', (function () { try { s.ctx.makeSettings(); return false; } catch (e) { return /only for its owner/.test(e.message); } })());
  await p.close();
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
  ok('an empty spreadsheet and a missing roster still open', /student and chaperone lists aren't loading/.test(await p.locator('main').innerText()));
  await p.close();

  await buttons(browser);
  await settings(browser);

  await browser.close();
  console.log(bad ? bad + ' FAILED' : 'All passed');
  process.exit(bad ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
