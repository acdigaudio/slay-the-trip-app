/*
 * Opens the chaperone app in a real browser, against the real server code
 * (Chaperone/Code.js) running on a made-up spreadsheet, and cuts the signal.
 *   npm test                                   server code in ../slay-the-trip
 *   SERVER_CODE=path/to/Code.js npm test       server code somewhere else
 */
const fs = require('fs');
const http = require('http');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const CODE = process.env.SERVER_CODE || path.join(ROOT, '..', 'slay-the-trip', 'Chaperone', 'Code.js');
const EXEC = 'https://script.google.com/macros/s/TEST/exec';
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
    Students: [['Student Name', 'Gender', 'Room #', 'Bus #', 'Chaperone', 'Allergy/Food Restriction', 'Medications'],
      ['Test Student One', 'F', '101', '1', 'Pat Example', 'Peanuts', 'TRUE'],
      ['Test Student Two', 'F', '101', '1', 'Pat Example', '', 'FALSE'],
      ['Zoë Test', 'M', '102', '2', 'Sam Example', '', 'FALSE']],
    Chaperones: [['Name', 'Email', 'Key', 'Role', 'Bus #', 'Phone'],
      ['Pat Example', 'pat@example.org', PAT, 'Nurse', '1', '555-0100'],
      ['Sam Example', 'sam@example.org', SAM, 'Chaperone', '2', '555-0101']],
    Medications: [['Student Name', 'Medication', 'Dose', 'Time'], ['Test Student One', 'Testamine', '5 mg', 'PRN']],
    'Emergency Contacts': [['Name', 'Phone Number'], ['Front Desk', '555-0199']],
    Itinerary: [['Date', 'Time', 'Item', 'Notes', 'Address', 'Bus #'], ['6/1/2027', '9:00 AM', 'Zoo', '', '', 'All']],
    Config: [['Setting', 'Value'], ['Trip Start Date', '6/1/2027']]
  };
  const sheetOf = function (name) {
    const g = function () { return tabs[name]; };
    const s = {
      getName: function () { return name; },
      getLastRow: function () { return g().length; },
      getLastColumn: function () { return g().length ? g()[0].length : 0; },
      setFrozenRows: function () {},
      appendRow: function (r) { g().push(r); },
      getRange: function (r, c, h, w) {
        const get = function () { return g().slice(r - 1, r - 1 + h).map(function (x) { return x.slice(c - 1, c - 1 + w); }); };
        const range = {
          getValues: get,
          getDisplayValues: function () { return get().map(function (x) { return x.map(String); }); },
          setValues: function (v) { v.forEach(function (row, i) { g()[r - 1 + i] = g()[r - 1 + i] || []; row.forEach(function (x, j) { g()[r - 1 + i][c - 1 + j] = x; }); }); return range; },
          setFontWeight: function () { return range; }
        };
        return range;
      },
      getDataRange: function () { return s.getRange(1, 1, g().length, s.getLastColumn()); }
    };
    return s;
  };
  const book = {
    getSpreadsheetTimeZone: function () { return 'America/New_York'; },
    getSheetByName: function (n) { return tabs[n] ? sheetOf(n) : null; },
    insertSheet: function (n) { tabs[n] = []; return sheetOf(n); }
  };
  const mem = new Map();
  const cache = {
    get: function (k) { return mem.has(k) ? mem.get(k) : null; },
    put: function (k, v) { mem.set(k, v); },
    putAll: function (o) { Object.keys(o).forEach(function (k) { mem.set(k, o[k]); }); },
    getAll: function (ks) { const o = {}; ks.forEach(function (k) { if (mem.has(k)) o[k] = mem.get(k); }); return o; },
    removeAll: function (ks) { ks.forEach(function (k) { mem.delete(k); }); }
  };
  const props = { Trivia: 'https://script.google.com/macros/s/GAME/exec' };
  const html = function (text) { const o = { getContent: function () { return text; }, setTitle: function () { return o; }, addMetaTag: function () { return o; } }; return o; };
  const ctx = vm.createContext({
    console: { log: function () {}, warn: function () {}, error: function () {} },
    SpreadsheetApp: { getActiveSpreadsheet: function () { return book; }, flush: function () {} },
    CacheService: { getScriptCache: function () { return cache; } },
    LockService: { getScriptLock: function () { return { tryLock: function () { return true; }, waitLock: function () {}, releaseLock: function () {} }; } },
    PropertiesService: { getScriptProperties: function () { return { getProperties: function () { return props; }, getProperty: function (k) { return props[k] || null; } }; } },
    HtmlService: { createHtmlOutput: html },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: function (t) { return { setMimeType: function () { return { text: t }; } }; } },
    Session: { getScriptTimeZone: function () { return 'America/New_York'; } },
    Utilities: {
      DigestAlgorithm: { MD5: 'md5' }, Charset: { UTF_8: 'utf8' },
      computeDigest: function (a, s) { return Array.from(crypto.createHash('md5').update(s).digest()).map(function (b) { return b > 127 ? b - 256 : b; }); },
      getUuid: function () { return crypto.randomUUID(); },
      formatDate: function (d, tz, f) {
        const s = new Date(d).toLocaleDateString('en-CA', { timeZone: tz });
        return f === 'yyyy' ? s.slice(0, 4) : s;
      }
    }
  });
  vm.runInContext(fs.readFileSync(CODE, 'utf8'), ctx);
  return {
    tabs: tabs, props: props, mem: mem, posts: 0,
    post: function (body) { this.posts++; return ctx.doPost({ postData: { contents: body } }).text; },
    page: function (key) { return ctx.doGet({ parameter: { k: key } }).getContent(); },
    email: function (link) { return ctx.welcomeEmailHtml_('Pat', link, 'Nurse'); },
    link: function () { return ctx.webAppUrl_(); },
    expire: function () { const p = JSON.parse(mem.get('b_ptr')); p.at -= 600000; mem.set('b_ptr', JSON.stringify(p)); mem.delete('b_failed'); }
  };
}

// ---------------------------------------------------------------- the hosted page, like GitHub Pages
const web = { version: 'v1', extra: '' };
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };
const site = http.createServer(function (q, a) {
  let p = q.url.split('?')[0];
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(ROOT, path.normalize(p));
  if (!fs.existsSync(file)) { a.statusCode = 404; a.end(); return; }
  let body = fs.readFileSync(file);
  if (p.endsWith('config.js')) body = "window.PORTAL_SERVER = '" + EXEC + "';";
  if (p.endsWith('sw.js')) body = String(body).replace("VERSION = 'dev'", "VERSION = '" + web.version + "'");
  if (p.endsWith('app.js')) body = String(body) + web.extra;
  a.setHeader('content-type', TYPES[p.split('.').pop()] + '; charset=utf-8');
  a.setHeader('cache-control', 'max-age=600');
  a.end(body);
});

(async function () {
  await new Promise(function (r) { site.listen(0, r); });
  const home = 'http://localhost:' + site.address().port + '/chaperone/';
  const browser = await chromium.launch();
  const phone = async function (server) {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 } });
    c.down = false; c.portal = false; c.wait = 0;
    await c.route(function (u) { return u.hostname !== 'localhost'; }, async function (r) {
      const u = r.request().url();
      if (u === EXEC && c.wait) await new Promise(function (go) { setTimeout(go, c.wait); });
      if (c.down) return r.abort();
      if (u === EXEC && c.portal) return r.fulfill({ contentType: 'text/html', headers: { 'access-control-allow-origin': '*' }, body: '<h1>Hotel wifi</h1>' });
      if (u === EXEC) return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: server.post(r.request().postData()) });
      if (/GAME/.test(u)) return r.fulfill({ contentType: 'text/html', body: '<p>Game here</p>' });
      if (/hawk-wings/.test(u)) return r.fulfill({ contentType: 'image/png', body: fs.readFileSync(path.join(ROOT, 'chaperone/icon-192.png')) });
      return r.abort();
    });
    c.signal = async function (on) { c.down = !on; await c.setOffline(!on); };
    c.open = async function (url) {
      const p = await c.newPage();
      p.on('pageerror', function (e) { ok('no page errors', false, e.message); });
      p.on('console', function (m) { if (/Content Security Policy/.test(m.text())) ok('nothing blocked by the page rules', false, m.text()); });
      await p.goto(url, { waitUntil: 'load' });
      await p.waitForTimeout(700);
      return p;
    };
    return c;
  };
  const text = function (p, sel) { return p.locator(sel).innerText(); };
  const cred = function (p) { return p.evaluate(function () { const c = localStorage.getItem('dcportal4:cred'); return c && JSON.parse(c).k; }); };

  // ---- first open, then no signal
  let s = makeServer();
  let c = await phone(s);
  let p = await c.open(home + '?k=' + PAT);
  ok('opens with the trip data', await text(p, '#me-name') === 'Pat Example');
  await p.waitForFunction(function () { return /Opens without signal/.test(document.getElementById('home-offline').textContent); }, null, { timeout: 8000 }).catch(function () {});
  ok('says it is saved', /Opens without signal/.test(await text(p, '#home-offline')), await text(p, '#home-offline'));
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/online.png', fullPage: true });
  await p.waitForTimeout(500);
  await p.close();

  await c.signal(false);
  p = await c.open(home + '?k=' + PAT);
  ok('reopens with no signal', await text(p, '#me-name') === 'Pat Example');
  ok('says it is offline', /Offline/.test(await text(p, '#status-text')), await text(p, '#status-text'));
  ok('font and logo are there with no signal', await p.evaluate(async function () {
    await document.fonts.ready;
    return document.fonts.check('16px "Plus Jakarta Sans"') && document.querySelector('header img').naturalWidth > 0;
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

  // ---- games
  await p.evaluate(function () { document.querySelector('[data-act=games-open]').click(); });
  ok('only games with an address are listed', await p.locator('[data-act=game]').count() === 1);
  await p.click('[data-act=game]');
  await p.waitForTimeout(500);
  ok('a game opens inside the app', /Game here/.test(await p.frameLocator('#game-frame').locator('body').innerText()));
  await p.close();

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

  // ---- a new version
  web.version = 'v2'; web.extra = '\nwindow.NEW_VERSION = true;';
  p = await c.open(home + '?k=' + PAT);
  await p.waitForTimeout(1500);
  await p.close();
  await c.signal(false);
  p = await c.open(home + '?k=' + PAT);
  ok('a new version arrives by the next open, and works with no signal', await p.evaluate(function () { return window.NEW_VERSION === true; }) && await text(p, '#me-name') === 'Pat Example');
  ok('old copies are cleaned up', await p.evaluate(async function () { return (await caches.keys()).sort().join(); }) === 'chaperone-pictures,chaperone-v2');
  await p.close();
  await c.close();

  // ---- the old address
  s = makeServer();
  ok('emails keep the old address until APP_URL is set', /warm-up/.test(s.email('x')) && s.link() === '');
  s.props.APP_URL = 'https://example.github.io/app/chaperone/';
  ok('then emails use the hosted one', /Opens without signal/.test(s.email('x')) && s.link() === s.props.APP_URL);
  ok('and the old address points there, key included', s.page(PAT).includes('href="' + s.props.APP_URL + '?k=' + PAT + '"'));

  await browser.close();
  site.close();
  console.log(bad ? bad + ' FAILED' : 'All passed');
  process.exit(bad ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
