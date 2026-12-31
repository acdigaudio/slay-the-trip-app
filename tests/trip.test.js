/*
 * Checks Trip.js (the Settings tab of the Dashboard spreadsheet) and the games' backup of the
 * roster, with the real server code: when it's right, and when
 * it breaks. Run: node tests/trip.test.js
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const helpers = require('./helpers');

const REPO = process.env.SERVER_REPO || path.join(__dirname, '..', '..', 'slay-the-trip');
let bad = 0;
const ok = function (name, pass, extra) {
  console.log((pass ? 'ok   ' : 'FAIL ') + name + (pass || extra === undefined ? '' : ' ' + JSON.stringify(extra)));
  if (!pass) bad++;
};
const sorted = function (x) { return x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().map(function (k) { return [k, x[k]]; }) : x; };
const same = function (a, b) { return JSON.stringify(sorted(a)) === JSON.stringify(sorted(b)); };
const url = function (n) { return 'https://script.google.com/macros/s/' + n + '/exec'; };
const GAMES = ['ArtifactInvestigator', 'ArtsyIdler', 'DCTrivia', 'HMS2DC', 'Wordly'];

const full = function () {
  return [['Setting', 'Value', 'What it does'], ['Trip start date', new Date('2027-06-07T04:00:00Z'), ''], ['Trip days', 4, ''], ['trip on', 'No', ''], ['Demo day', 'tuesday', ''],
    ['Support email', 'Help@example.org', ''], ['Artsy Idler address', url('ART') + '?x=1', ''], ['Artifact Investigator address', '', ''], ['DC Trivia address', url('TRIVIA'), ''], ['Wordly address', url('WORDLY'), ''], ['The DC Trail address', url('TRAIL'), '']];
};
/** An app, with every problem it notes in s.noted. */
function start(app, roster, tabs, props) {
  const s = helpers.makeServer(app, tabs || {}, props || {}, { ROSTER: roster });
  s.noted = [];
  if (app !== 'Dashboard') s.ctx.problem_ = function (where, what, type) { s.noted.push([where, String(what && what.message || what), type]); };
  s.settings = function (age) { return JSON.parse(JSON.stringify(s.run('tripSettings_(' + (age === undefined ? '' : age) + ')'))); };
  return s;
}

// ---- the files that have to match
const read = function (app, file) { return fs.readFileSync(path.join(REPO, app, file), 'utf8'); };
ok('Trip.js is the same in every app', GAMES.concat('Chaperone', 'Student').every(function (a) { return read(a, 'Trip.js') === read('Dashboard', 'Trip.js'); }));
ok('Players.js is the same in every game', GAMES.every(function (a) { return read(a, 'Players.js') === read('Wordly', 'Players.js'); }));

{
  const run = function (app, js) { return helpers.makeServer(app, {}, {}, {}).run(js); };
  const boards = run('Student', 'SCORE_SHEETS');
  ok('the settings are in the dashboard\'s spreadsheet', run('Student', 'TRIP_SHEET_ID === HEALTH_SHEET_ID'));
  ok('each game saves scores where the leaderboards look', [['DCTrivia', 'Trivia'], ['ArtifactInvestigator', 'Artifact'], ['HMS2DC', 'Trail']].every(function (g) { return run(g[0], 'GAME_SHEET_ID') === boards[g[1]]; }));
}

// ---- reading the settings
const roster = {};
let s = start('Student', roster);
ok('with no tab and no copy yet there are no settings, and it\'s a problem', same(s.settings(), {}) && /no Settings tab/.test(s.noted[0][1]), s.noted);
s.mem.clear(); s.noted.length = 0;
roster.Settings = full();
const right = { start: '2027-06-07', days: 4, on: false, demoDay: 'Tuesday', support: 'help@example.org', Artsy: url('ART'), Trivia: url('TRIVIA'), Wordly: url('WORDLY'), HMS2DC: url('TRAIL') };
ok('every kind of setting is read, and a blank one is left out', same(s.settings(0), right), s.settings(0));
ok('with nothing to report', !s.noted.length, s.noted);

roster.Settings[1][1] = 'June 7th'; roster.Settings[2][1] = 40; roster.Settings[3][1] = '#REF!'; roster.Settings[4][1] = ''; roster.Settings.pop();
ok('values that make no sense, or a missing row, keep the last good ones', same(s.settings(0), Object.assign({}, right, { demoDay: '' })), s.settings(0));
ok('and each is reported', ['Trip start date', 'Trip days', 'Trip on', 'The DC Trail address'].every(function (r) { return s.noted.some(function (n) { return n[1].includes('"' + r + '"'); }); }), s.noted);

const last = s.settings();
roster.Settings[4][1] = 'friday';
ok('a copy is used while it\'s new', same(s.settings(), last));
s.noted.length = 0;
s.mem.clear(); // by breakfast the cache is empty
delete roster.Settings;
ok('a tab that\'s gone doesn\'t lose the settings', same(s.settings(), last) && /no Settings tab/.test(s.noted[0][1]), s.noted);
s.settings(0);
ok('and isn\'t read again for a minute', s.noted.length === 1, s.noted);
s.mem.clear();
s.ctx.SpreadsheetApp.openById = function () { throw new Error('Service Spreadsheets timed out'); };
ok('nor does a spreadsheet that won\'t open', same(s.settings(), last));

roster.Settings = full(); roster.Settings[1][1] = '2/30/2027';
s = start('Student', roster);
ok('a bad date with no earlier one is left out', !('start' in s.settings()) && s.settings().days === 4);
roster.Settings[1][1] = '6/7/27';
ok('a date typed as text works', s.settings(0).start === '2027-06-07');

// ---- backups
s.ctx.big = { a: 'é'.repeat(20000), b: '"'.repeat(3000) };
s.run("keepBackup_('x', big)");
ok('a big backup is split, and comes back whole', Object.keys(s.props).filter(function (k) { return /^BACKUP_x_/.test(k); }).length > 3 && same(s.run("readBackup_('x')"), s.ctx.big));
s.run("keepBackup_('x', { a: 1 })");
ok('a smaller one leaves no old parts behind', same(Object.keys(s.props).filter(function (k) { return /^BACKUP_x/.test(k); }).sort(), ['BACKUP_x', 'BACKUP_x_0']) && s.run("readBackup_('x')").a === 1);
s.props.BACKUP_x_0 = '{"a":2}';
ok('a damaged one isn\'t used', s.run("readBackup_('x')") === null);

// ---- the apps use them, and nothing else
const old = { Settings: [['trip_active', true], ['Demo Day', 'Monday'], ['Trip Start Date', new Date('2026-06-01T04:00:00Z')]] };
const props = { Artsy: url('OLDART'), Artifact: url('OLDARTIFACT'), SUPPORT_EMAIL: 'old@example.org' };
const student = function (r) { const x = start('Student', r, old, Object.assign({}, props)); return [x.run('getSystemSettings_(true)'), x.run('gameUrls_()')]; };
let got = student({ Settings: full() });
ok('the student app uses the trip\'s settings', got[0].tripStart === '2027-06-07' && got[0].tripActive === false && got[0].demoDay === 'Tuesday' && got[1].Artsy === url('ART'), got);
{
  const day = function (n) { return new Date(Date.now() + n * 864e5).toLocaleDateString('en-US', { timeZone: 'America/New_York' }); };
  const on = function (start) { const r = { Settings: full() }; r.Settings[1][1] = start; return student(r)[0]; }; // Trip on is No and the demo day is Tuesday
  ok('on the trip\'s days, titles unlock and the demo day is ignored, whatever the two switches say', [0, -1, -3].every(function (n) { const x = on(day(n)); return x.tripActive === true && x.demoDay === ''; }), [on(day(0)), on(day(-3))]);
  ok('the day before and the day after, the switches count', [1, -4].every(function (n) { const x = on(day(n)); return x.tripActive === false && x.demoDay === 'Tuesday'; }), [on(day(1)), on(day(-4))]);
}
ok('a blank address is blank, whatever the script properties say', got[1].Artifact === '', got[1]);
got = student({});
ok('the student portal\'s old Settings tab isn\'t read', got[0].tripStart === '' && got[0].tripActive === true && got[0].demoDay === '' && got[1].Artsy === '', got);

const chaperone = function (r) {
  const x = start('Chaperone', r, { Config: [['Setting', 'Value'], ['Trip Start Date', '6/1/2026'], ['Trip days', '9'], ['Message', 'Hello'], ['Slot: Snack', '2:30 PM']] }, Object.assign({}, props));
  return [x.run('readConfig_(SpreadsheetApp.getActiveSpreadsheet(), function () {})'), x.run('readTripSwitch_()'), x.run('gameUrls_()')];
};
const withDays = { Settings: full() }; withDays.Settings[2][1] = 5;
got = chaperone(withDays);
ok('so does the chaperone app', got[0].startIso === '2027-06-07' && got[0].days === 5 && got[1].active === false && got[1].demoDay === 'Tuesday' && got[2].Artsy === url('ART'), got);
ok('messages and med times still come from its Config tab', got[0].msgs.join() === 'Hello' && got[0].slotStarts.SNACK === 870, got[0]);
got = chaperone({});
ok('but not the old dates', got[0].startIso === '' && got[0].days === 4 && got[1].active === true && got[1].demoDay === '' && got[2].Artsy === '', got);

// ---- the games' roster
const ONE = '1'.repeat(32), NEW = '3'.repeat(32), PAT = '9'.repeat(32);
const play = crypto.createHash('sha256').update('play:' + PAT).digest('hex').slice(0, 32);
const people = function () { return { Students: [['Student Name', 'Email', 'Key'], ['Test One', 'one@example.org', ONE]], Chaperones: [['Name', 'Email', 'Key'], ['Pat Example', 'pat@example.org', PAT]] }; };
const why = function (x, key) { try { return x.ctx.requirePlayer_(key).name; } catch (e) { return (e.expected ? '' : 'UNEXPECTED ') + e.message; } };
const NOT_LOADING = /^The list of players isn't loading right now/;
const list = people();
s = start('Wordly', list);
ok('students and chaperones can play', why(s, ONE) === 'Test One' && why(s, play) === 'Pat Example' && !s.noted.length, s.noted);
ok('a wrong link is still refused, and noted', /^Open this game from your portal/.test(why(s, NEW)) && s.noted.length === 1 && s.noted[0][2] === 'Bad link', s.noted);

const broken = function (change) { s.mem.clear(); s.noted.length = 0; Object.assign(list, people()); change(); };
broken(function () { list.Chaperones = [['#REF!']]; });
ok('a broken Chaperones tab doesn\'t lock chaperones out', why(s, play) === 'Pat Example' && why(s, ONE) === 'Test One');
ok('and it\'s reported', s.noted.length === 1 && s.noted[0][0] === 'Read the list of players' && /Chaperones/.test(s.noted[0][1]), s.noted);
ok('someone it doesn\'t know is told to try again, not that their link is bad', NOT_LOADING.test(why(s, NEW)) && s.noted.every(function (n) { return n[2] !== 'Bad link'; }), s.noted);
broken(function () { list.Students = [['#REF!']]; });
ok('nor does a broken Students tab lock students out', why(s, ONE) === 'Test One' && why(s, play) === 'Pat Example');
broken(function () { list.Students.length = 1; });
ok('nor an empty one', why(s, ONE) === 'Test One');
broken(function () { delete list.Students; delete list.Chaperones; });
ok('nor a roster with nothing in it', why(s, ONE) === 'Test One' && why(s, play) === 'Pat Example');
broken(function () { list.Students = [['Student Name', 'Email', 'Key'], ['Test New', 'new@example.org', NEW]]; });
ok('someone taken off a working roster is off the backup too', /^Open this game/.test(why(s, ONE)) && why(s, NEW) === 'Test New' && !JSON.stringify(s.props).includes('one@example.org'));

s = start('Wordly', { Students: [['#REF!']] });
ok('with no backup at all, players are told it isn\'t loading', NOT_LOADING.test(why(s, ONE)), why(s, ONE));

// ---- a crowd at breakfast: only one reads the sheet
s = start('Wordly', people());
let reads = 0;
const real = s.ctx.SpreadsheetApp.openById;
s.ctx.SpreadsheetApp.openById = function (id) {
  if (id === s.run('PEOPLE_SHEETS.sorter') && ++reads === 1) for (let i = 0; i < 5; i++) crowd.push(why(s, ONE)); // these arrive while the first is still reading
  return real(id);
};
let crowd = [];
s.run('readPlayers_(true)');
reads = 0; crowd = [];
const age = function (min) { const c = JSON.parse(s.mem.get('players2')); c.at -= min * 60000; s.mem.set('players2', JSON.stringify(c)); };
age(11);
ok('one phone reads an old list again while the others use the copy', why(s, ONE) === 'Test One' && crowd.length === 5 && crowd.every(function (n) { return n === 'Test One'; }) && reads === 1, { reads: reads, crowd: crowd });
s.mem.delete('players2'); reads = 0; crowd = [];
ok('or the backup, when there\'s no copy', why(s, ONE) === 'Test One' && crowd.every(function (n) { return n === 'Test One'; }) && reads === 1, { reads: reads, crowd: crowd });
age(5); s.mem.set('players_busy', '1'); s.noted.length = 0;
ok('someone new during a read is told to try again', NOT_LOADING.test(why(s, NEW)) && !s.noted.length, s.noted);

console.log(bad ? bad + ' FAILED' : 'All passed');
process.exit(bad ? 1 : 0);
