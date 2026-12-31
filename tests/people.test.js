// Who is on the trip: read straight from the Sorter and the Chaperone Portal, with each app's own last good copy as a backup.
const fs = require('fs'), path = require('path');
const helpers = require('./helpers');
const REPO = process.env.SERVER_REPO || path.join(__dirname, '..', '..', 'slay-the-trip');

let bad = 0;
const ok = function (name, pass, extra) {
  console.log((pass ? 'ok   ' : 'FAIL ') + name + (pass || extra === undefined ? '' : ' ' + JSON.stringify(extra)));
  if (!pass) bad++;
};
const key = function (n) { return String(n).repeat(32); };
const copy = function (rows) { return rows.map(function (r) { return r.slice(); }); };

// The two tabs have their columns in a different order, like the real ones
const GIRLS = [['Student Name', 'Chaperone', 'Room #', 'Bus #', 'Email', 'Allergy/Food Restriction', 'Shirt Size', 'Key'],
  ['Ana Example', 'Pat Example', '101', '1', 'ana@example.org', 'Peanuts', 'M', key(1)], ['Zoë Example', 'pat example', '101', '1', 'zoe@example.org', '', 'L', key(2)]];
const BOYS = [['Student Name', 'Chaperone', 'Room #', 'Bus #', 'Email', 'PIN', 'Allergy/Food Restriction', 'Shirt Size', 'Key'],
  ['Ben Example', 'Sam Example', '102', '2', 'ben@example.org', '1234', 'Bees', 'S', key(3)]];
const CHAPS = [['Name', 'Phone', 'Email', 'Role', 'Bus', 'Bus Override', 'Key'],
  ['Pat Example', '555-0100', 'pat@example.org', 'Nurse', '9', '', key(8)], ['Sam Example', '555-0101', 'sam@example.org', 'Chaperone', '2', '4', key(7)], ['Kim Example', '', 'kim@example.org', 'Chaperone', '3', '', key(6)]];
const forget = function (s) { Object.keys(s.props).forEach(function (k) { if (/^BACKUP_/.test(k)) delete s.props[k]; }); };

function start(app, tabs, others) {
  const s = helpers.makeServer(app, tabs, { APP_URL: 'https://app.test/student/' }, others);
  s.sorter = { Girls: copy(GIRLS), Boys: copy(BOYS) };
  s.portal = { Chaperones: copy(CHAPS) };
  s.addBook(s.run('PEOPLE_SHEETS.sorter'), s.sorter);
  s.addBook(s.run('PEOPLE_SHEETS.portal'), s.portal);
  s.noted = [];
  s.ctx.problem_ = function (where, what) { s.noted.push(where + ': ' + (what && what.message || what)); };
  return s;
}

const APPS = ['Student', 'Chaperone', 'Dashboard', 'Wordly', 'ArtsyIdler', 'ArtifactInvestigator', 'DCTrivia', 'HMS2DC'];
const files = APPS.map(function (a) { return fs.readFileSync(path.join(REPO, a, 'People.js'), 'utf8'); });
ok('People.js is the same in every app', files.every(function (f) { return f === files[0]; }));

// ---- the student app
{
  const tabs = { 'Master Titles': [['Title Name', 'Type', 'Unlock', 'Threshold'], ['Tired', 'Adj', 'Default', ''], ['Student', 'Root', 'Default', '']],
    Log_Titles: [['When', 'Name', 'Adj', 'Root'], ['', 'Zoë Example', 'Brave', 'Owl'], ['', 'zoë example', 'Sleepy', 'Fox']] };
  const s = start('Student', tabs);
  s.call = function (k, fn, args) { return JSON.parse(s.post(JSON.stringify({ cred: { k: k }, fn: fn, args: args }))); };
  const rows = function () { s.noted.length = 0; s.mem.clear(); s.newRun(); try { return s.ctx.getRoster_().data; } catch (e) { return String(e.message); } };
  let r = rows();
  ok('students come from both tabs, whatever the column order', r.slice(1).map(function (x) { return x.slice(0, 6).join(); }).join('|') ===
    'Ana Example,ana@example.org,' + key(1) + ',101,1,Pat Example|Zoë Example,zoe@example.org,' + key(2) + ',101,1,pat example|Ben Example,ben@example.org,' + key(3) + ',102,2,Sam Example' && !s.noted.length, [r, s.noted]);
  ok('no allergies, shirt sizes or PINs come along', !/Peanuts|Bees|Allergy|Shirt|1234/.test(JSON.stringify(r)));
  ok('the last title saved is the one worn, and there\'s one to start with', r[2].slice(6).join(' ') === 'Sleepy Fox' && r[1].slice(6).join(' ') === 'Tired Student', r);
  const buses = function () { s.mem.clear(); return s.ctx.getChaperoneBuses_(); };
  ok('a chaperone\'s bus is the override, then their students\', and never the old Bus column', JSON.stringify(buses()) === '{"pat@example.org":"1","sam@example.org":"4"}', buses());

  s.portal.Bestow_Title = [['Timestamp', 'Given By', 'Student Name', 'Adj or Root', 'Title'], ['', 'Pat', 'Ana Example', 'Adj', 'Heroic'], ['', 'Pat', 'Ben Example', 'Adj', 'Heroic'], ['', 'Sam', 'Ana Example', 'Root', 'Navigator'], ['', '', '', '', '']];
  const titles = function (k) { s.mem.clear(); s.newRun(); return JSON.stringify(s.call(k, 'load').data); };
  ok('titles chaperones gave show up for those students', /Heroic/.test(titles(key(1))) && /Navigator/.test(titles(key(1))) && /Heroic/.test(titles(key(3))));
  const wear = function (k) { s.mem.clear(); return s.call(k, 'saveTitle', { prefix: 'Heroic', root: 'Student' }); };
  ok('and only those students can wear them', wear(key(3)).ok && /unlocked/.test(wear(key(2)).msg), [wear(key(3)), wear(key(2))]);
  s.portal.Bestow_Title.splice(1, 2);
  ok('a title taken back is gone', !/Heroic/.test(titles(key(1))) && /Navigator/.test(titles(key(1))));
  s.portal.Bestow_Title = [['Nope'], ['x']];
  ok('a broken tab of given titles is reported, and the app still opens', JSON.parse(titles(key(1))).student.success && s.noted.some(function (n) { return /titles chaperones gave/.test(n); }), s.noted);
  delete s.portal.Bestow_Title;

  s.sorter.Girls[0][2] = 'Rm';
  r = rows();
  ok('a missing room column leaves rooms blank, not everyone in one room', r[1][3] === '' && r[3][3] === '102' && /no "Room #" column/.test(s.noted[0]), [r, s.noted]);
  s.sorter.Girls[0][2] = 'Room #';
  s.sorter.Girls[0][7] = 'Code';
  tabs.Log_Titles.push(['', 'Ana Example', 'Brave', 'Owl']);
  r = rows();
  ok('a missing Key column uses the last good copy, so nobody looks removed', r.length === 4 && r[1][2] === key(1) && r[3][2] === key(3) && /no "Key" column/.test(s.noted[0]), [r, s.noted]);
  ok('with the titles they wear now', r[1].slice(6).join(' ') === 'Brave Owl', r);
  s.sorter.Girls[0][7] = 'Key';
  const boys = s.sorter.Boys; s.sorter.Boys = [['#REF!']];
  r = rows();
  ok('so does a broken tab, and it\'s reported', r.length === 4 && r[3][0] === 'Ben Example' && s.noted.length === 1, [r, s.noted]);
  ok('the copy has no allergies, shirt sizes or PINs', !/Peanuts|Bees|Shirt|1234/.test(JSON.stringify(s.props)) && /Ben Example/.test(JSON.stringify(s.props)));
  forget(s);
  ok('with no copy yet, half a list is never used', /Boys tab/.test(rows()), rows());
  s.mem.clear(); s.newRun();
  ok('and a phone hears it\'s an error, not that they\'re off the trip', s.call(key(3), 'load').ok === false, s.call(key(3), 'load'));
  s.sorter.Boys = boys.slice(0, 1);
  rows();
  s.sorter.Boys = [['#REF!']];
  ok('someone taken off the trip is off the copy too', !/Ben/.test(JSON.stringify(rows())) && !/Ben/.test(JSON.stringify(s.props)) && rows().length === 3, rows());
  s.sorter.Boys = boys;
}

// ---- the chaperone app
{
  const tabs = { Chaperones: copy(CHAPS), Itinerary: [['Date', 'Time', 'Item', 'Notes', 'Address', 'Bus #']],
    Medications: [['Student Name', 'Medication', 'Dose', 'Time'], ['Ben Example', 'Testamine', '5 mg', 'PRN']], Config: [['Setting', 'Value']] };
  const s = start('Chaperone', tabs, {});
  s.addBook(s.run('PEOPLE_SHEETS.student'), { Log_Titles: [['When', 'Name', 'Adj', 'Root'], ['', 'Ana Example', 'Brave', 'Owl']] });
  const build = function () { s.noted.length = 0; s.mem.clear(); s.newRun(); try { return s.ctx.buildBundle_(); } catch (e) { return String(e.message); } };
  let b = build();
  const kids = function () { return b.bundle.students; };
  ok('Chaperone: students come from the Sorter', kids && b.bundle && kids().map(function (k) { return k.n + ' ' + k.b + ' ' + k.r; }).length === 3 && !s.noted.length, [b, s.noted]);
  ok('Chaperone: with their allergies', /Peanuts/.test(JSON.stringify(b.bundle)) && /Bees/.test(JSON.stringify(b.bundle)));
  ok('Chaperone: but no keys, emails, PINs or shirt sizes', !new RegExp([key(1), key(3), 'ana@', '1234', 'Shirt'].join('|')).test(JSON.stringify(b.bundle)));
  ok('Chaperone: the medication icon follows the Medications tab', kids().map(function (k) { return k.mf; }).join() === 'false,false,true', kids());
  ok('Chaperone: each chaperone\'s bus is worked out the same way', Object.values(b.users).map(function (u) { return u.name + ' ' + u.bus; }).join() === 'Pat Example 1,Sam Example 4,Kim Example ' && !/"over"|"chap"/.test(JSON.stringify(b)), b.users);

  helpers.addScores(s, [['ana@example.org', 'Trivia', 40], ['ben@example.org', 'Trivia', 30]]);
  const board = JSON.stringify(s.ctx.boards_().Trivia);
  ok('Chaperone: leaderboards have the students\' names, buses and titles', /Ana Example/.test(board) && /Brave Owl/.test(board) && /Tired Student/.test(board) && !/@/.test(board), board);

  s.sorter.Boys[0][6] = 'Diet';
  b = build();
  const ben = kids().find(function (k) { return /Ben/.test(k.n); });
  ok('a missing allergy column says so for every student, never "no allergies"', /No Allergy\/Food Restriction column/.test(JSON.stringify(ben)) && /no \\"Allergy\/Food Restriction\\" column/.test(JSON.stringify(b)), [ben, b.bundle.issues]);
  s.sorter.Boys[0][6] = 'Allergy/Food Restriction';
  delete s.sorter.Girls;
  b = build();
  ok('Chaperone: the last good copy fills in if the Sorter breaks, allergies and all', kids().length === 3 && /Peanuts/.test(JSON.stringify(b.bundle)) && /Bees/.test(JSON.stringify(b.bundle)) && !/No Allergy/.test(JSON.stringify(b.bundle)) && /no Girls tab/.test(s.noted[0]), [b, s.noted]);
  ok('Chaperone: and the data check says so', /couldn't be read, so this is the last student list/.test(JSON.stringify(b.bundle.check)), b.bundle.check);
  s.mem.clear(); s.newRun();
  const again = JSON.stringify(s.ctx.boards_().Trivia);
  ok('Chaperone: so do the leaderboards\' names and buses', again === board, again);
  ok('Chaperone: no keys, PINs or shirt sizes in the copies', !new RegExp([key(1), key(3), '1234', 'Shirt'].join('|')).test(JSON.stringify(s.props)));
  forget(s);
  b = build();
  ok('Chaperone: with no copy yet, never half a list', /no Girls tab/.test(b), b);
}

// ---- a game
{
  const s = start('Wordly', {});
  const who = function (k) { const p = s.ctx.findPlayer_(k); return p && p.name + ' ' + p.role; };
  ok('games know students by key, and chaperones only by their play key', who(key(3)) === 'Ben Example Student' && who(s.run("playKey_('" + key(8) + "')")) === 'Pat Example Chaperone' && who(key(8)) === null);
}

console.log(bad ? bad + ' FAILED' : 'All passed');
process.exit(bad ? 1 : 0);
