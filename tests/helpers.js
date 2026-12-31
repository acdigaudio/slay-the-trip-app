/*
 * Shared by the app tests: a pretend Google (sheets, cache, properties) that runs
 * the real server code, the hosted page as GitHub Pages would serve it, and phones
 * whose signal can be cut.
 */
const fs = require('fs');
const http = require('http');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const EXEC = 'https://script.google.com/macros/s/TEST/exec';

/** tabs: { name: rows }. props: script properties. others: { id: tabs }, more spreadsheets. The code is read from slay-the-trip, next to this repo. */
function makeServer(app, tabs, props, others) {
  const code = path.join(process.env.SERVER_REPO || path.join(ROOT, '..', 'slay-the-trip'), app);
  const bookOf = function (tabs) {
    const sheetOf = function (name) {
      const g = function () { return tabs[name]; };
      const s = {
        getName: function () { return name; },
        getSheetId: function () { return Object.keys(tabs).indexOf(name); },
        getLastRow: function () { let n = g().length; while (n && g()[n - 1].every(function (x) { return x === '' || x === undefined || x === null; })) n--; return n; }, // like Google, only rows with something in them count
        getMaxRows: function () { return 1000; },
        getMaxColumns: function () { return 40; },
        getLastColumn: function () { return g().reduce(function (most, r) { return Math.max(most, r.length); }, 0); },
        setFrozenRows: function () {},
        setColumnWidth: function () { return s; },
        appendRow: function (r) { g().splice(s.getLastRow(), 0, r); },
        getRange: function (r, c, h, w) {
          const get = function () { return g().slice(r - 1, r - 1 + h).map(function (x) { return x.slice(c - 1, c - 1 + w); }); };
          const range = {
            getValues: get,
            getValue: function () { return g()[r - 1][c - 1]; },
            setValue: function (v) { g()[r - 1][c - 1] = v; },
            clearContent: function () { get().forEach(function (row, i) { row.forEach(function (x, j) { g()[r - 1 + i][c - 1 + j] = ''; }); }); return range; },
            getFormula: function () { return ''; },
            getFormulas: function () { return get().map(function (x) { return x.map(function (v) { return /^=/.test(v) ? v : ''; }); }); }, // here, a formula is text that starts with =
            getDisplayValues: function () { return get().map(function (x) { return x.map(String); }); },
            setValues: function (v) { v.forEach(function (row, i) { g()[r - 1 + i] = g()[r - 1 + i] || []; row.forEach(function (x, j) { g()[r - 1 + i][c - 1 + j] = x; }); }); return range; },
            setFontWeight: function () { return range; }
          };
          return range;
        },
        getDataRange: function () { return s.getRange(1, 1, Math.max(s.getLastRow(), 1), s.getLastColumn()); }
      };
      return s;
    };
    return {
      getSpreadsheetTimeZone: function () { return 'America/New_York'; },
      getSheetByName: function (n) { return tabs[n] ? sheetOf(n) : null; },
      insertSheet: function (n) { tabs[n] = []; return sheetOf(n); },
      getSheets: function () { return Object.keys(tabs).map(sheetOf); },
      deleteSheet: function (sheet) { delete tabs[sheet.getName()]; }
    };
  };
  const book = bookOf(tabs);
  const books = {};
  Object.keys(others || {}).forEach(function (id) { books[id] = bookOf(others[id]); });
  const mail = [];
  const mem = new Map();
  const cache = {
    get: function (k) { return mem.has(k) ? mem.get(k) : null; },
    put: function (k, v) { if (String(v).length > 100000) throw new Error('Argument too large: value'); mem.set(k, v); }, // Google's limit
    putAll: function (o) { Object.keys(o).forEach(function (k) { cache.put(k, o[k]); }); },
    getAll: function (ks) { const o = {}; ks.forEach(function (k) { if (mem.has(k)) o[k] = mem.get(k); }); return o; },
    remove: function (k) { mem.delete(k); },
    removeAll: function (ks) { ks.forEach(function (k) { mem.delete(k); }); }
  };
  const html = function (text) { const o = { getContent: function () { return text; }, setTitle: function () { return o; }, addMetaTag: function () { return o; }, setXFrameOptionsMode: function () { return o; } }; return o; };
  const ctx = vm.createContext({
    console: { log: function () {}, warn: function () {}, error: function () {} },
    SpreadsheetApp: { getActiveSpreadsheet: function () { return book; }, openById: function (id) { if (!books[id]) throw new Error('no such sheet'); return books[id]; }, flush: function () {} },
    CacheService: { getScriptCache: function () { return cache; } },
    LockService: { getScriptLock: function () { return { tryLock: function () { return true; }, waitLock: function () {}, releaseLock: function () {} }; } },
    PropertiesService: { getScriptProperties: function () { return { getProperties: function () { return props; }, getProperty: function (k) { return props[k] || null; }, setProperty: function (k, v) { props[k] = String(v); }, deleteProperty: function (k) { delete props[k]; } }; } },
    HtmlService: { createHtmlOutput: html, XFrameOptionsMode: { ALLOWALL: 1 } },
    MailApp: { sendEmail: function (m) { mail.push(m); }, getRemainingDailyQuota: function () { return 1500; } },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: function (t) { return { setMimeType: function () { return { text: t }; } }; } },
    Session: { getScriptTimeZone: function () { return 'America/New_York'; } },
    UrlFetchApp: { fetchAll: function () { throw new Error('no outside sites here'); } },
    Utilities: {
      sleep: function () {},
      DigestAlgorithm: { MD5: 'md5', SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: function (a, s) { return Array.from(crypto.createHash(a).update(s).digest()).map(function (b) { return b > 127 ? b - 256 : b; }); },
      getUuid: function () { return crypto.randomUUID(); },
      formatDate: function (d, tz, f) {
        const s = new Date(d).toLocaleDateString('en-CA', { timeZone: tz });
        if (f === 'H') return String(Number(new Date(d).toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit' }).slice(0, 2)));
        return f === 'yyyy' ? s.slice(0, 4) : s;
      }
    }
  });
  // Every script file in the app's folder shares one scope, as in Apps Script
  fs.readdirSync(code).filter(function (f) { return f.endsWith('.js'); })
    .forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(code, f), 'utf8'), ctx); });
  // The Sorter and the Chaperone Portal, unless a test adds its own: made from the app's tabs, or from ROSTER for a game
  const from = (others || {}).ROSTER || tabs;
  const students = function (boys) {
    return function () {
      const rows = from.Students, g = rows && rows[0].indexOf('Gender');
      return rows && rows.filter(function (r, i) { return i === 0 || (g >= 0 && r[g] === 'M') === boys; });
    };
  };
  const live = function (gets) { const t = {}; Object.keys(gets).forEach(function (n) { Object.defineProperty(t, n, { get: gets[n] }); }); return bookOf(t); };
  // The trip settings, in the dashboard's spreadsheet: 'ROSTER' in others, or one whose Settings tab says what's in s.trip, such as { start: '6/7/2027', on: 'Yes' }
  const trip = {};
  const rosterId = vm.runInContext("typeof TRIP_SHEET_ID === 'string' ? TRIP_SHEET_ID : ''", ctx);
  const tripTabs = (others || {})[rosterId] || {}; // more tabs for it, such as Ticker
  const settings = function () { return vm.runInContext('TRIP_SETTINGS', ctx).map(function (r) { return [r.row, trip[r.key] || '']; }); };
  if (rosterId) books[rosterId] = books.ROSTER || bookOf(new Proxy(tripTabs, { get: function (t, n) { return n === 'Settings' && !t[n] ? settings() : t[n]; } }));
  const people = vm.runInContext("typeof PEOPLE_SHEETS === 'object' ? PEOPLE_SHEETS : null", ctx);
  if (people && !books[people.sorter]) books[people.sorter] = live({ Girls: students(false), Boys: students(true) });
  if (people && !books[people.portal]) books[people.portal] = live({ Chaperones: function () { return from.Chaperones; }, Itinerary: function () { return tabs.Itinerary; }, Bestow_Title: function () { return tabs.Bestow_Title; } });
  return {
    tabs: tabs, props: props, rosterId: rosterId, trip: trip, tripTabs: tripTabs, mem: mem, ctx: ctx, mail: mail, posts: [],
    addBook: function (id, tabs) { books[id] = bookOf(tabs); },
    dropBook: function (id) { delete books[id]; },
    run: function (js) { return vm.runInContext(js, ctx); },
    newRun: function () { vm.runInContext("if (typeof scoreRowsRead_ !== 'undefined') scoreRowsRead_ = {}", ctx); }, // Google forgets variables between requests
    post: function (body) { this.newRun(); this.posts.push(body); return ctx.doPost({ postData: { contents: body } }).text; },
    page: function (params) { return ctx.doGet({ parameter: params }).getContent(); }
  };
}

/** Puts scores in the games' spreadsheets. rows: [email, game, points, level or title, games played, name]. The points of several games go in the first. */
function addScores(s, rows) {
  const tabs = { Trivia: [], Artsy: [], Artifact: [], Wordly: [], Trail: [] };
  rows.forEach(function (r) {
    for (let i = 0; i < (r[4] || 1); i++) tabs[r[1]].push(['2027-06-0' + (i + 1) + 'T14:00:00Z', r[5] || '', r[0], i ? 0 : r[2], r[1] === 'Artsy' ? r[3] : '', r[1] === 'Wordly' ? r[3] : '']);
  });
  Object.keys(tabs).forEach(function (g) {
    s.addBook(s.run('SCORE_SHEETS.' + g), { Scores: [['Time', 'Name', 'Email', 'Score', 'Title', 'Difficulty']].concat(tabs[g]) });
  });
  s.newRun();
}

// ---------------------------------------------------------------- the hosted page, like GitHub Pages
const web = { version: 'v1', extra: '' };
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', svg: 'image/svg+xml', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };
const site = http.createServer(function (q, a) {
  let p = q.url.split('?')[0];
  if (p.endsWith('/')) p += 'index.html';
  if (/\/(ticker|health|games|portal)\.js$/.test(p)) p = '/shared/' + p.split('/').pop(); // the publish workflow copies them into each app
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


async function phone(browser, server, ok) {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 } });
  c.stall = null; // requests with this in them never get an answer
  c.down = false; c.portal = false; c.wait = 0;
  c.servers = {}; // more scripts, by address, such as the games'
  c.weather = null; // answers for the weather, such as { temperature: 71.6, weathercode: 0 }
  c.daily = undefined; // and for sunset and rain, such as { time: ['2030-06-03'], sunset: ['2030-06-03T20:31'], precipitation_probability_max: [70] }
  c.photos = null; // answers for the museums' photos
  await c.route(function (u) { return u.hostname !== 'localhost'; }, async function (r) {
    const u = r.request().url();
    if (u === EXEC && c.wait) await new Promise(function (go) { setTimeout(go, c.wait); });
    if (c.down) return r.abort();
    if (c.stall && u === EXEC && c.stall.test(r.request().postData())) return;
    if (u === EXEC && c.portal) return r.fulfill({ contentType: 'text/html', headers: { 'access-control-allow-origin': '*' }, body: '<h1>Hotel wifi</h1>' });
    if (u === EXEC) return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: server.post(r.request().postData()) });
    if (c.servers[u] && r.request().method() === 'POST') return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: c.servers[u].post(r.request().postData()) });
    if (c.weather && /^https:\/\/api\.open-meteo\.com\//.test(u)) return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ current_weather: c.weather, daily: c.daily }) });
    if (c.photos && /ids\.si\.edu/.test(u)) return r.fulfill({ contentType: 'image/svg+xml', body: c.photos(u) });
    return r.abort();
  });
  c.signal = async function (on) { c.down = !on; await c.setOffline(!on); };
  c.open = async function (url, timeout) {
    const p = await c.newPage();
    p.on('pageerror', function (e) { ok('no page errors', false, e.message); });
    p.on('console', function (m) { if (/Content Security Policy/.test(m.text())) ok('nothing blocked by the page rules', false, m.text()); });
    await p.goto(url, { waitUntil: 'load', timeout: timeout || 30000 }).catch(async function (e) { await p.close(); throw e; });
    await p.waitForTimeout(700);
    return p;
  };
  return c;
}

/** Whether the page has every game saved, ready to open with no signal. ids: like ['Trivia']. */
function gamesSaved(p, ids) {
  return p.evaluate(function (ids) {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    try { return ids.every(function (id) { return !!Games.address(id); }); } finally { delete navigator.onLine; }
  }, ids);
}

module.exports = { gamesSaved: gamesSaved, makeServer: makeServer, addScores: addScores, phone: phone, site: site, web: web };
