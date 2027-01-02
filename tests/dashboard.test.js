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
  const s = helpers.makeServer('Dashboard', tabs, {});
  Object.assign(s.trip, { start: '6/7/2027', on: 'No', Artsy: 'https://script.google.com/macros/s/ARTSY/exec', Wordly: 'https://script.google.com/macros/s/WORDLY/exec' });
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
      Chaperones: chaperones, Students: [['Student Name', 'Chaperone', 'Bus #', 'Room #', 'Allergy/Food Restriction'], ['Ana Example', '', '1', '101', '']],
      Itinerary: [['Date', 'Time', 'Bus', 'Item']]
    }, { APP_URL: 'https://app.test/chaperone/' }, book),
    WORDLY: helpers.makeServer('Wordly', {}, {}, book)
  };
  apps.CHAPERONE.trip.start = Number(today[1]) + '/' + Number(today[2]) + '/' + today[0];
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

  await p.click('#tab-tools');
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

  await p.click('#tab-today');
  const game = function (n) { return p.locator('.tiles .card', { hasText: n }); };
  await game('Wordly').locator('button').click();
  ok('pauses a game in the game and both apps', await says(/Paused since/) && ['WORDLY', 'STUDENT', 'CHAPERONE'].every(function (a) { return apps[a].props.PAUSED_GAMES === 'Wordly'; }), await game('Wordly').innerText());
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/dashboard-paused.png', fullPage: true });
  await game('Artsy').locator('button').click();
  ok('says which app a pause didn\'t reach', await says(/Didn't reach Artsy Idler \(Needs its new version deployed\)/) && apps.STUDENT.props.PAUSED_GAMES === 'Wordly,Artsy');
  await game('Wordly').locator('button', { hasText: 'Unpause' }).click();
  await p.waitForFunction(function () { return Array.from(document.querySelectorAll('.tiles .card')).some(function (c) { return /Wordly/.test(c.innerText) && /\nPause$/.test(c.innerText.trim()); }); });
  ok('unpauses one and leaves the other', !('PAUSED_GAMES' in apps.WORDLY.props) && apps.CHAPERONE.props.PAUSED_GAMES === 'Artsy');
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

/** The wipe tools, with the real scripts of the student app, the chaperone app and a game. */
async function wiping(browser) {
  const key = function (n) { return String(n).repeat(32); };
  const tabs = { Problems: [['Time', 'App', 'Type', 'Where', 'What Happened', 'Times', 'People', 'Names', 'Phone', 'Version', 'Fixed'], [back(5), 'Wordly', 'App error', 'Save', 'Oops', 1, 1, '', '', '', '']], 'Button Log': [['Time', 'Button', 'For', 'Result']] };
  const s = makeServer(tabs);
  const B = s.run('WIPE_BOOKS');
  const HEALTH_ID = '1ZXJyS85b5PnCk8H1N7qQIVSKX5wVRAwz7Hv2Rv9q0Js';
  const score = function (n) { return [['Time', 'Name', 'Email', 'Score', 'Day', 'Difficulty'], [new Date(), 'Ana Example', 'ana@example.org', n, 'Monday', 'easy']]; };
  const heads = ['Student Name', 'Chaperone', 'Room #', 'Bus #', 'Roomy 1', 'Email', 'Allergy/Food Restriction', 'Shirt Size', 'Choice 1', 'Choice 2', 'Choice 3', 'Choice 4', 'Choice 5', 'Choice 6', 'DNR', 'Key', 'Note'];
  const student = function (n, k) { return [n, 'Pat Example', 'G1', '1', '=ROOMY()', mail(n), 'Peanuts', 'Adult M', 'Zed', '', '', '', '', '', 'Yan', key(k), 'mine']; };
  const run = 'G01_Quick_n2_z0_at2612291000';
  const fill = function () {
    const b = {
      sorter: { Girls: [heads.slice(), student('Ana Example', 1), student('Cam Example', 2)], Boys: [heads.slice(), student('Ben Example', 3)], Overrides: [[], ['Ana Example', 'Cam Example']], 'My notes': [['Keep me'], ['please']] },
      survey: { 'Student Data': [['Student Name', 'Gender', 'Email', 'Key', 'Sent Link', 'Shirt Size', 'Allergy/Food Restrictions', 'Choice 1', 'Choice 2', 'Choice 3', 'Choice 4', 'Choice 5', 'Choice 6', 'DNR', 'Submitted', 'Traveling'],
        ['Ana Example', 'F', 'ana@example.org', key(1), true, 'Adult M', 'Peanuts', 'Zed', '', '', '', '', '', '', true, 'Yes'], ['Cam Example', 'F', 'cam@example.org', key(2), true, '', '', '', '', '', '', '', '', '', false, 'Yes']] },
      portal: { Chaperones: [['Name', 'Email', 'Role', 'Bus Override', 'Key'], ['Pat Example', 'pat@example.org', 'Nurse', '2', key(8)]], Itinerary: [['Date', 'Time', 'Item'], ['6/7/2027', '9:00 AM', 'Bus']],
        Medications: [['Student Name', 'Medication', 'Dose', 'Time', 'Monday'], ['Ana Example', 'Advil', '1', 'AM', 'x']],
        Med_Log: [['Logged At', 'Given At', 'For Date', 'Slot', 'Student Name', 'Medication', 'Dose', 'Given By', 'Role', 'Status', 'Entry ID', 'Undoes Entry'], [new Date(), new Date(), '2027-06-07', 'AM', 'Ana Example', 'Advil', '1', 'Pat Example', 'Nurse', 'Given', 'abcdefgh1', '']],
        Bestow_Title: [['Timestamp', 'Given By', 'Student Name', 'Adj or Root', 'Title', 'Entry ID'], [new Date(), 'Pat Example', 'Ana Example', 'Adj', 'Kind', 'abcdefgh2']] },
      student: { 'Master Titles': [['Title Name', 'Type', 'Unlock', 'Threshold'], ['Sleepy', 'Adj', 'Default', ''], ['Hawk', 'Root', 'Default', '']], Log_Titles: [['Time', 'Name', 'Adjective', 'Root'], [new Date(), 'Ana Example', 'Sleepy', 'Hawk']] },
      Trivia: { Scores: score(5), 'Trivia Questions': [['Day', 'Question'], ['Monday', 'Who?']] }, Artsy: { Scores: score(9), Progress: [['Time', 'Name', 'Email', 'Save Data'], [new Date(), 'Ana Example', 'ana@example.org', '{}']] },
      Artifact: { Scores: score(3) }, Wordly: { Scores: score(2) }, Trail: { Scores: [['Time', 'Name', 'Email', 'Completed']] }
    };
    return b;
  };
  const books = fill();
  const copies = [];
  let failCopy = '';
  const open_ = s.ctx.SpreadsheetApp.openById;
  const active = s.ctx.SpreadsheetApp.getActiveSpreadsheet();
  const copyable = function (book, title, data) {
    book.copy = function (name) {
      if (title === failCopy) throw new Error('Service error: Drive');
      copies.push({ title: title, name: name, data: JSON.parse(JSON.stringify(data)) });
      return { getUrl: function () { return 'https://docs.google.com/spreadsheets/d/COPY' + copies.length + '/edit'; } };
    };
    return book;
  };
  copyable(active, 'dashboard', tabs);
  s.ctx.SpreadsheetApp.getActiveSpreadsheet = function () { return active; };
  s.ctx.SpreadsheetApp.openById = function (id) { const n = Object.keys(books).find(function (x) { return B[x].id === id; }); return n ? copyable(open_(id), n, books[n]) : open_(id); };
  const others = {}; others[HEALTH_ID] = tabs;
  Object.keys(books).forEach(function (n) { s.addBook(B[n].id, books[n]); others[B[n].id] = books[n]; });
  const url = function (n) { return 'https://script.google.com/macros/s/' + n + '/exec'; };
  Object.assign(s.props, { Student: url('STUDENT'), Chaperone: url('CHAPERONE') });
  Object.assign(s.trip, { start: '6/7/2027', on: 'Yes', Artsy: url('ARTSY'), Artifact: url('ARTIFACT'), Trivia: url('TRIVIA'), Wordly: url('WORDLY'), HMS2DC: url('TRAIL') });
  const apps = {
    STUDENT: helpers.makeServer('Student', books.student, { APP_URL: 'https://app.test/student/' }, others),
    CHAPERONE: helpers.makeServer('Chaperone', books.portal, { APP_URL: 'https://app.test/chaperone/' }, others),
    ARTSY: helpers.makeServer('ArtsyIdler', books.Artsy, {}, others), WORDLY: helpers.makeServer('Wordly', books.Wordly, {}, others),
    TRIVIA: helpers.makeServer('DCTrivia', books.Trivia, {}, others), ARTIFACT: helpers.makeServer('ArtifactInvestigator', books.Artifact, {}, others), TRAIL: helpers.makeServer('HMS2DC', books.Trail, {}, others)
  };
  Object.keys(apps).forEach(function (a) { apps[a].trip.start = '6/7/2027'; });
  const down = new Set();
  const answer = function (q) {
    const n = /s\/(\w+)\/exec/.exec(q.url), app = n && apps[n[1]];
    const text = q.method !== 'post' ? '{"ok":true}' : !app || down.has(n[1]) ? '<h1>Busy</h1>' : app.post(q.payload);
    return { getContentText: function () { return text; }, getResponseCode: function () { return 200; } };
  };
  s.ctx.UrlFetchApp = { fetch: function (u) { return answer({ url: u }); }, fetchAll: function (l) { return l.map(answer); } };

  ok('the score sheets are the ones the apps read', ['Trivia', 'Artsy', 'Artifact', 'Wordly', 'Trail'].every(function (g) { return apps.STUDENT.run('SCORE_SHEETS.' + g) === B[g].id; }));
  const runOk = /_n\d+_/.test(run) && s.run('RUN_TAB').test(run) && s.run('RUN_TAB').test('B02_Custom_n66_z0_o15_m0_f71_ar21_ab49_xb8_dnr0_bad0_rp14_rt16_p5_rs1_at2612291002') && !['Girls', 'Boys', 'Overrides', 'Keep Apart', 'My notes', 'G01', 'B1_notes'].some(function (n) { return s.run('RUN_TAB').test(n); });
  ok('only saved runs look like saved runs', runOk);
  books.sorter[run] = [['Student'], ['Ana Example']];

  // Everyone opens their app, so each one has its own copies
  const student1 = function () { return JSON.parse(apps.STUDENT.post(JSON.stringify({ cred: { k: key(1) }, fn: 'load' }))); };
  const chap = function () { return JSON.parse(apps.CHAPERONE.post(JSON.stringify({ cred: { k: key(8) }, req: { checkData: true, boards: true } }))); };
  const wordly = function () { return JSON.parse(apps.WORDLY.post(JSON.stringify({ k: key(1), fn: 'load' }))); };
  ok('before: the apps have the students, rooms and scores', student1().data.student.room === 'G1' && /Peanuts/.test(chap().bundle || JSON.stringify(chap())) && wordly().data.mine.length === 1 && 'BACKUP_roster' in apps.STUDENT.props && 'BACKUP_students' in apps.CHAPERONE.props && 'BACKUP_players' in apps.WORDLY.props, [student1(), chap()]);

  const p = await open(browser, s);
  await p.click('#tab-tools');
  const card = p.locator('.wipe');
  const says = async function (re) { return p.waitForFunction(function (src) { return new RegExp(src).test((document.querySelector('.wipe') || {}).innerText); }, re.source, { timeout: 8000 }).then(function () { return true; }, function () { return false; }); };
  const press = function (text) { return card.locator('button', { hasText: text }).click(); };
  const was = JSON.stringify(books);
  ok('nothing is ticked at first, and there\'s nothing to press', await card.locator('input:checked').count() === 0 && await card.locator('button').isDisabled());
  await p.check('#wipe-students');
  ok('the student list takes the answers and rooms along', await p.isChecked('#wipe-answers') && await p.isDisabled('#wipe-rooms') && !await p.isChecked('#wipe-scores'));
  await p.uncheck('#wipe-students');
  ok('and lets go of them again', await card.locator('input:checked').count() === 0);
  await p.check('#wipe-all');
  ok('Everything ticks every part', await card.locator('input:checked').count() === 8);
  await p.uncheck('#wipe-all');
  if (process.env.SHOTS) await card.screenshot({ path: process.env.SHOTS + '/wipe-pick.png' });

  // The scores alone
  await p.check('#wipe-scores');
  await press('Review');
  ok('it says what\'s there before anything is erased', await says(/4 scores, 1 saved Artsy Idler game/) && JSON.stringify(books) === was, await card.innerText());
  ok('and waits for the word', await card.locator('.danger').isDisabled());
  await p.fill('#wipe-word', 'wip');
  await p.click('#refresh');
  await p.waitForFunction(function () { return document.getElementById('refresh').textContent === 'Refresh'; });
  ok('a refresh doesn\'t lose what was typed', await p.inputValue('#wipe-word') === 'wip' && await card.locator('.danger').isDisabled());
  await p.fill('#wipe-word', 'wipe');
  if (process.env.SHOTS) await card.screenshot({ path: process.env.SHOTS + '/wipe-review.png' });
  await press('Save backups');
  ok('the scores go, and the page links the backups', await says(/Erased\s+Game scores and leaderboards/) && await card.locator('a').count() === 5 && books.Wordly.Scores[1].every(function (x) { return x === ''; }) && books.Artsy.Progress[1].every(function (x) { return x === ''; }), await card.innerText());
  ok('headers, questions and everything else stay', books.Wordly.Scores[0][0] === 'Time' && books.Trivia['Trivia Questions'].length === 2 && ['sorter', 'survey', 'portal', 'student'].every(function (b) { return JSON.stringify(books[b]) === JSON.stringify(JSON.parse(was)[b]); }));
  ok('the backups were made first', copies.length === 5 && copies.find(function (c) { return c.title === 'Wordly'; }).data.Scores[1][3] === 2);
  ok('the game forgets the old scores right away', wordly().data.mine.length === 0);
  ok('but still knows its players', 'BACKUP_players' in apps.WORDLY.props);
  if (process.env.SHOTS) await card.screenshot({ path: process.env.SHOTS + '/wipe-done.png' });
  await press('OK');
  apps.WORDLY.post(JSON.stringify({ k: key(1), fn: 'save', args: { difficulty: 'easy', guesses: 3, at: Date.now() } }));
  ok('a new score goes right under the headers', books.Wordly.Scores[1][3] === 3, books.Wordly.Scores);

  // Things that have to stop it
  const same = JSON.stringify(books);
  const no = function (ids, word) { const r = s.ctx.wipe(ids, word === undefined ? 'WIPE' : word); return r.no && JSON.stringify(books) === same ? r.no : 'IT WIPED ' + JSON.stringify(r); };
  ok('the server checks the word too', /Type WIPE/.test(no(['rooms'], 'yes')) && /Type WIPE/.test(no(['rooms'], '')));
  ok('and what was picked', /Pick/.test(no([])) && /Pick/.test(no(['rooms', 'chaperones'])) && /Pick/.test(no('rooms')));
  failCopy = 'survey';
  ok('no backup, no wipe', /Survey spreadsheet couldn't be copied/.test(no(['students'])));
  failCopy = '';
  down.add('WORDLY');
  ok('an app that doesn\'t answer stops it', /Wordly \(No answer\)/.test(no(['students'])));
  down.clear();
  const forget = apps.CHAPERONE.run('ORDERS').forget;
  delete apps.CHAPERONE.run('ORDERS').forget;
  ok('so does one that hasn\'t been published yet', /Chaperone \(Needs its new version deployed\)/.test(no(['rooms'])));
  apps.CHAPERONE.run('ORDERS').forget = forget;
  books.sorter.Boys[0][2] = 'Rm';
  const same2 = JSON.stringify(books);
  ok('and a column that was renamed', /Boys tab has no "Room Number" column/.test(s.ctx.wipe(['rooms'], 'WIPE').no) && JSON.stringify(books) === same2);
  books.sorter.Boys[0][2] = 'Room #';
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }).split('-');
  s.trip.start = Number(today[1]) + '/' + Number(today[2]) + '/' + today[0];
  ok('on the trip, nothing people are using can go', /day of the trip/.test(no(['logs'])) && /day of the trip/.test(no(['scores', 'students'])) && !s.ctx.checkWipe(['scores']).no);
  s.trip.start = '6/7/2027';
  s.mem.set('wiping', '1');
  ok('nor two at once', /still running/.test(no(['rooms'])));
  s.mem.delete('wiping');
  s.user = 'someone@example.org';
  ok('and nobody else can', ['checkWipe', 'wipe', 'forgetAgain', 'setTripSetting'].every(function (f) { try { s.ctx[f](['scores'], 'WIPE'); return false; } catch (e) { return /only for its owner/.test(e.message); } }));
  s.user = 'owner@example.org';

  // Rooms, then answers
  chap(); student1();
  let r = s.ctx.wipe(['rooms'], 'WIPE');
  const girl = books.sorter.Girls[1];
  ok('rooms: the room, bus and chaperone go, and nothing else', !r.no && !r.failed.length && !r.missed.length && girl.slice(1, 4).join('') === '' && girl[0] === 'Ana Example' && girl[6] === 'Peanuts' && girl[15] === key(1) && books.portal.Chaperones[1].join() === ['Pat Example', 'pat@example.org', 'Nurse', '', key(8)].join() && run in books.sorter, [r, girl]);
  ok('a formula stays', girl[4] === '=ROOMY()');
  ok('phones see it right away', student1().data.student.room === '' || !/G1/.test(JSON.stringify(student1())), student1());
  r = s.ctx.wipe(['answers'], 'WIPE');
  const row = books.survey['Student Data'][1];
  ok('answers: gone from the Survey and the Sorter, and the student can start again', !r.no && row[5] === '' && row[6] === '' && row[14] === '' && row[3] === key(1) && row[4] === true && row[15] === 'Yes' && girl[6] === '' && girl[8] === '' && girl[14] === '' && girl[15] === key(1) && girl[16] === 'mine', [r, row, girl]);
  ok('the allergies are gone from the chaperone app, and from its backup', !/Peanuts/.test(JSON.stringify(chap())) && !/Peanuts/.test(JSON.stringify(apps.CHAPERONE.props)) && !/Peanuts/.test(JSON.stringify(Array.from(apps.CHAPERONE.mem.values()))));

  // Everything
  apps.STUDENT.props.LINKS_SENT = 'abc';
  chap(); student1(); wordly();
  if (await card.locator('button', { hasText: 'Cancel' }).count()) await press('Cancel');
  await p.check('#wipe-all');
  await press('Review');
  await says(/Type WIPE/);
  await p.fill('#wipe-word', 'WIPE');
  await press('Save backups');
  ok('everything goes', await says(/Error log and activity/) && await says(/Erased/) && !/didn't/.test(await card.innerText()), await card.innerText());
  const left = JSON.stringify([books.sorter, books.survey, books.student, books.Trivia.Scores, books.Artsy, books.Artifact, books.Wordly, books.Trail]);
  ok('no student is left in any of them', !/Example|example\.org|(\d)\1{31}/.test(left) && !(run in books.sorter), left);
  ok('the headers, titles to earn, notes, itinerary, medications and chaperones stay', books.sorter.Girls[0].join() === heads.join() && books.student['Master Titles'].length === 3 && books.sorter['My notes'][1][0] === 'please' && books.portal.Itinerary[1][2] === 'Bus' && books.portal.Medications[1][0] === 'Ana Example' && books.portal.Chaperones[1][4] === key(8));
  // Pieces that nothing points to any more are left out. The cache drops them within 6 hours.
  ok('the apps kept no copy of the students', Object.keys(apps).every(function (a) { const all = JSON.stringify([apps[a].props, Array.from(apps[a].mem.entries()).filter(function (e) { return !/^(h_|hms_saved_title|lv_|scores_)/.test(e[0]); })]); return !/Ana Example|ana@example/.test(all) && !('LINKS_SENT' in apps[a].props); }), Object.keys(apps).map(function (a) { return [a, Object.keys(apps[a].props).filter(function (k) { return /Ana Example|ana@example/.test(apps[a].props[k]); }), Array.from(apps[a].mem.keys()).filter(function (k) { return /Ana Example|ana@example/.test(apps[a].mem.get(k)); })]; }));
  ok('an old link gets nothing', !/Ana Example/.test(JSON.stringify(student1())) && !wordly().ok, student1());
  const erases = JSON.parse(apps.CHAPERONE.post(JSON.stringify({ cred: { k: key(8) }, req: { checkData: true } }))).code;
  ok('chaperones\' phones aren\'t told to erase themselves', erases !== 'AUTH', erases);
  const logged = JSON.stringify(tabs['Button Log']);
  ok('the button log says what was wiped, and where the backups are', /Erased: Game scores/.test(logged) && /COPY/.test(logged) && !/(\d)\1{31}/.test(logged) && tabs.Problems[1].every(function (x) { return x === ''; }));
  ok('nothing runs off the side', await p.evaluate(function () { return document.documentElement.scrollWidth <= innerWidth; }));

  // A new list works like the first one did
  books.sorter.Girls[1] = student('Fay Example', 5);
  Object.keys(apps).forEach(function (a) { apps[a].mem.clear(); });
  const fay = JSON.parse(apps.STUDENT.post(JSON.stringify({ cred: { k: key(5) }, fn: 'load' })));
  ok('and a new student list works', fay.ok && fay.data.student.name === 'Fay Example' && chap().ok, fay);
  const parts = await p.evaluate(function () { return PARTS.map(function (x) { return [x.id, x.name, (x.includes || []).join()]; }).sort().join('|'); });
  ok('the page and the script list the same parts', parts === s.run('WIPE_PARTS').map(function (x) { return [x.id, x.name, (x.includes || []).join()]; }).sort().join('|'), parts);
  await p.close();
}

/** The trip settings card. */
async function settings(browser) {
  const s = makeServer({});
  const row = function (n) { return roster.Settings.find(function (r) { return r[0] === n; }); };
  const roster = { Settings: [['Setting', 'Value', 'What it does'], ['Demo day', 'Monday', ''], ['Trip start date', '6/7/2027', ''], ['Trip on', 'Yes', '']].concat(s.run('TRIP_SETTINGS').filter(function (r) { return !['start', 'on', 'demoDay'].includes(r.key); }).map(function (r) { return [r.row, r.key === 'days' ? 4 : '', '']; })) };
  s.addBook(s.rosterId, roster);
  const p = await open(browser, s);
  const until = function (re) { return p.waitForFunction(function (src) { return new RegExp(src).test(document.body.innerText); }, re.source, { timeout: 5000 }).then(function () { return true; }, function () { return false; }); };
  await p.click('#tab-tools');
  const card = p.locator('#trip-settings + .card');
  ok('it shows Trip on and the demo day', /Trip on: Yes/.test(await card.innerText()) && await p.inputValue('#demo-day') === 'Monday');
  if (process.env.SHOTS) await card.screenshot({ path: process.env.SHOTS + '/settings.png' });
  await p.click('#trip-on');
  ok('the switch changes only that cell of the Settings tab', await until(/Trip on: No/) && row('Trip on')[1] === 'No' && row('Demo day')[1] === 'Monday' && row('Trip start date')[1] === '6/7/2027', roster.Settings);
  await p.waitForFunction(function () { return !document.getElementById('demo-day').disabled; });
  await p.selectOption('#demo-day', 'Wednesday');
  ok('the menu changes the demo day', await until(/act as if it's Wednesday/) && row('Demo day')[1] === 'Wednesday');
  await p.waitForFunction(function () { return !document.getElementById('demo-day').disabled; });
  await p.selectOption('#demo-day', '');
  ok('and None clears it', await until(/go by the real day/) && row('Demo day')[1] === '');
  ok('the apps read what the dashboard wrote', JSON.stringify(s.run('tripSettings_(0)')) === JSON.stringify({ start: '2027-06-07', days: 4, on: false, demoDay: '' }), s.run('tripSettings_(0)'));
  ok('nothing else can be written', [['start', '6/8/2027'], ['on', 'Yes'], ['demoDay', 'Friday'], ['demoDay', 'monday'], ['demoDay', '=1']].every(function (a) { try { s.ctx.setTripSetting(a[0], a[1]); return false; } catch (e) { return true; } }));
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }).split('-');
  row('Trip start date')[1] = Number(today[1]) + '/' + Number(today[2]) + '/' + today[0];
  row('Demo day')[1] = 'Tuesday';
  await p.click('#tab-today');
  await p.click('#refresh');
  await p.waitForFunction(function () { return document.getElementById('refresh').textContent === 'Refresh'; });
  ok('on the trip, neither one needs a reminder', !/Demo day is still|Trip on is off/.test(await p.locator('main').innerText()), await p.locator('main').innerText());
  await p.locator('button', { hasText: 'Open trip settings' }).first().click();
  ok('a start date that isn\'t a Monday does, and its button goes there', await p.locator('#trip-on').count() === 1);
  ok('the card says why the first two don\'t matter', await until(/On the trip's days, everything is on/));
  s.addBook(s.rosterId, { Settings: s.run('TRIP_SETTINGS').map(function (r) { return [r.row, s.trip[r.key] || '']; }) });
  s.addBook(s.rosterId, { Settings: s.run('TRIP_SETTINGS').map(function (r) { return [r.row, { start: '6/8/2027', on: 'maybe' }[r.key] || '']; }) });
  await p.locator('#refresh').click();
  await p.waitForFunction(function () { return /isn't a Monday/.test(document.body.innerText); }, null, { timeout: 5000 }).catch(function () {});
  ok('it says what\'s wrong', /isn't a Monday/.test(await card.innerText()) && /"Trip on" can't be used/.test(await card.innerText()), await card.innerText());
  // ---- the Ticker tab
  s.addBook(s.rosterId, roster); s.mem.clear();
  await p.click('button:has-text("Make the Ticker tab")');
  await p.waitForFunction(function () { return /Messages on the Ticker tab/.test(document.body.innerText); }, null, { timeout: 5000 }).catch(function () {});
  const made = roster.Ticker || [];
  ok('a button makes the Ticker tab', made.length === 23 && made[0].join() === 'When,Heading,Message,Who' && made[1][0] === 'Now' && /^\d+\/\d+\/20\d\d$/.test(made[2][0]), made.slice(0, 3));
  ok('every message in it fits, and has a real day', s.ctx.tickerState_().wrong.length === 0 && s.ctx.tickerState_().count === 21, s.ctx.tickerState_());
  made[1][2] = 'Bus 3 sang the whole way'; made[3][0] = 'Tuesday'; made[4][2] = 'x'.repeat(101);
  s.ctx.makeTicker();
  ok('it never writes over the tab', roster.Ticker[1][2] === 'Bus 3 sang the whole way');
  const state = s.ctx.tickerState_();
  ok('it shows the live line, and what\'s wrong', state.live === 'Bus 3 sang the whole way' && state.wrong.length === 2 && /row 4: "Tuesday" isn't a date/.test(state.wrong[0]) && /row 5: the message is 101 characters/.test(state.wrong[1]), state);

  s.addBook(s.rosterId, {});
  await p.locator('#refresh').click();
  await p.waitForFunction(function () { return /has no Settings tab/.test(document.body.innerText); }, null, { timeout: 5000 }).catch(function () {});
  ok('or that the tab is gone', /has no Settings tab/.test(await card.innerText()), await card.innerText());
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
  const chaps = p.locator('details', { hasText: 'See each chaperone' });
  ok('the chaperone list starts folded up, under how many are active', /Chaperones active today\s+1 of 2/.test(text) && !/Sam Example/.test(text), text);
  ok('things that need attention come first', text.indexOf('Needs attention') < text.indexOf('Ready for today'));
  await chaps.locator('summary').click();
  await p.click('#refresh');
  await p.waitForFunction(function () { return document.getElementById('refresh').textContent === 'Refresh'; });
  ok('and stays open through a refresh', await chaps.evaluate(function (d) { return d.open; }));
  ok('chaperones not yet active come first', /^See each chaperone\s+Sam Example\s+Not yet today/.test(await chaps.innerText()), await chaps.innerText());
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

  await p.click('#tab-tools');
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/tools.png', fullPage: true });
  await p.fill('#search', 'ana');
  ok('finds a person', /Ana Example[\s\S]*older version of the app/.test(await p.locator('main').innerText()));

  tabs.Problems.push([new Date(now + 60000), 'Wordly', 'App error', 'Save a score', 'Sheet <b>is</b> busy', 1, 1, 'Eli Example', '', '', '']);
  await p.click('#tab-today');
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
  await wiping(browser);

  await browser.close();
  console.log(bad ? bad + ' FAILED' : 'All passed');
  process.exit(bad ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
