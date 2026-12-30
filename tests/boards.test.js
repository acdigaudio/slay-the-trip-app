/*
 * Checks what the portals read straight from other spreadsheets (the games' scores and
 * the itinerary), and that sending links to every student can stop and pick up again.
 * Run: node tests/boards.test.js
 */
const helpers = require('./helpers');

let bad = 0;
const ok = function (name, pass, extra) {
  console.log((pass ? 'ok   ' : 'FAIL ') + name + (pass || extra === undefined ? '' : ' ' + JSON.stringify(extra)));
  if (!pass) bad++;
};
const key = function (n) { return String(n).repeat(32); };
const head = ['Time', 'Name', 'Email', 'Score', 'Day', 'Difficulty'];
const row = function (day, email, score, level) { return ['2027-06-0' + day + 'T14:00:00Z', email.split('@')[0], email, score, '', level || '']; };
const BUSES = [['Student Name', 'Email', 'Key', 'Room #', 'Bus #', 'Current Adjective', 'Current Root', 'Chaperone'],
  ['One', 'one@example.org', key(1), '101', '1', 'Tired', 'Student', ''], ['Two', 'two@example.org', key(2), '101', '2', 'Tired', 'Student', ''], ['Three', 'three@example.org', key(3), '102', '2', 'Tired', 'Student', '']];

function start(app) {
  const plan = [['Date', 'Time', 'Bus', 'Item', 'Notes', 'Address'], ['Monday', '9:00 AM', 'All', 'Wake up', '', '']];
  const s = app === 'Student'
    ? helpers.makeServer('Student', { Students: BUSES.map(function (r) { return r.slice(); }), 'Master Titles': [['Title Name', 'Type', 'Unlock', 'Threshold'], ['Tired', 'Adj', '', ''], ['Student', 'Root', '', '']], Log_Titles: [['When']] }, { APP_URL: 'https://app.test/student/' })
    : helpers.makeServer('Chaperone', { Chaperones: [['Name', 'Email', 'Key', 'Role', 'Bus Override'], ['Pat', 'pat@example.org', key(9), 'Nurse', '1']], Students: [['Student Name', 'Chaperone', 'Bus #', 'Room #']], Itinerary: plan }, {});
  if (app === 'Chaperone') s.addBook(s.run('PEOPLE_SHEETS.student'), {});
  s.noted = [];
  s.ctx.problem_ = function (where, what) { s.noted.push(where + ': ' + (what && what.message || what)); };
  s.id = function (game) { return s.run('SCORE_SHEETS.' + game); };
  s.addBook(s.id('Trivia'), { Scores: [head, row(1, 'one@example.org', 6), row(2, 'ONE@example.org ', 4), row(1, 'two@example.org', 9), row(1, '', 50)] });
  s.addBook(s.id('Artifact'), { Scores: [['Time', 'Name', 'Email', 'Score', 'Accuracy'], row(1, 'one@example.org', 4), row(2, 'one@example.org', 15), row(3, 'one@example.org', 7)] });
  s.addBook(s.id('Artsy'), { Scores: [['Time', 'Name', 'Email', 'Score', 'Title'], ['', 'One', 'one@example.org', 5e6, 'Toast'], ['', 'One', 'one@example.org', 7e6, 'Dread']] });
  s.addBook(s.id('Wordly'), { Scores: [head, row(1, 'one@example.org', 4, 'easy'), row(2, 'one@example.org', 'X', 'easy'), row(3, 'one@example.org', 3, 'Easy'), row(1, 'two@example.org', 2, 'easy'), row(1, 'one@example.org', 5, 'hard')] });
  if (app === 'Chaperone') s.addBook(s.run('PEOPLE_SHEETS.sorter'), { Girls: BUSES.slice(0, 2), Boys: [BUSES[0]].concat(BUSES.slice(2)) });
  if (app === 'Student') s.addBook(s.run('PEOPLE_SHEETS.portal'), { Chaperones: [['Name', 'Email', 'Bus Override'], ['Pat', 'pat@example.org', '1']], Itinerary: plan });
  s.boards = function () {
    s.newRun();
    if (app === 'Student') { s.mem.forEach(function (v, k) { if (/copy.*_leaderboards$/.test(k)) { const c = JSON.parse(v); c.at -= 400000; s.mem.set(k, JSON.stringify(c)); } }); s.mem.forEach(function (v, k) { if (/_failed$/.test(k)) s.mem.delete(k); }); return s.ctx.getGameLeaderboards_(); }
    s.mem.delete('scores'); s.mem.delete('scores_busy');
    return s.ctx.boards_();
  };
  return s;
}
const people = function (list) { return list.map(function (p) { return p.name + ' ' + p.bus + ' ' + p.score + ' ' + p.days; }).join(', '); };

// ---- the leaderboards, in both apps
const shown = {};
['Student', 'Chaperone'].forEach(function (app) {
  const s = start(app);
  let b = s.boards();
  shown[app] = b;
  ok(app + ': trivia days are added up', people(b.Trivia) === 'One 1 10 2, Two 2 9 1', b.Trivia);
  ok(app + ': the best artifact score counts', people(b.Artifact) === 'One 1 15 1', b.Artifact);
  ok(app + ': every piece of art counts', b.Artsy.map(function (p) { return p.score; }).join() === '7000000,5000000', b.Artsy);
  ok(app + ': Wordly misses don\'t count, and each level has its own board', people(b.Wordly_Easy) === 'One 1 7 2, Two 2 2 1' && people(b.Wordly_Hard) === 'One 1 5 1' && !b.Wordly_Medium.length, b.Wordly_Easy);
  ok(app + ': bus totals', b.Trivia_Buses.map(function (x) { return x.bus + ':' + x.total; }).join() === '1:10,2:9' && b.Wordly_Easy_Buses[0].bus === '2', b);
  ok(app + ': no emails, and no problems', !/@/.test(JSON.stringify(b)) && !s.noted.length, s.noted);

  const wordly = s.id('Wordly');
  s.run('SCORE_SHEETS.Wordly = "GONE"');
  s.addBook(s.id('Trivia'), { Scores: [head, row(1, 'two@example.org', 30)] });
  b = s.boards();
  ok(app + ': a game that can\'t be read keeps its last boards, and the others move on', people(b.Wordly_Easy) === 'One 1 7 2, Two 2 2 1' && b.Wordly_Easy_Buses.length === 2 && people(b.Trivia) === 'Two 2 30 1', b);
  ok(app + ': and the dashboard hears about it', s.noted.length === 1 && /Read the game scores: Wordly/.test(s.noted[0]), s.noted);
  s.run('SCORE_SHEETS.Wordly = ' + JSON.stringify(wordly));
  s.addBook(wordly, { Scores: [['#REF!']] });
  ok(app + ': a wiped or untouched tab is just empty', s.boards().Wordly_Easy.length === 0);
  s.addBook(wordly, {});
  ok(app + ': and so is a game nobody has played', s.boards().Wordly_Easy.length === 0);
});
ok('both apps show the same players in the same order', ['Trivia', 'Artsy', 'Artifact', 'Wordly_Easy', 'Wordly_Hard'].every(function (g) { return people(shown.Student[g]) === people(shown.Chaperone[g]); }));

let s = start('Student');
Object.keys(s.run('SCORE_SHEETS')).forEach(function (g) { s.run('SCORE_SHEETS.' + g + ' = "GONE"'); });
ok('the student app opens even if no scores can be read', s.ctx.getStudentData_(key(1)).points === 0 && s.boards().Trivia.length === 0);

s = start('Student');
let opens = 0;
const real = s.ctx.SpreadsheetApp.openById;
s.ctx.SpreadsheetApp.openById = function (id) { if (id === s.id('Trivia')) opens++; return real(id); };
s.ctx.warmUpGlobalCaches();
ok('with no trip date the timer reads no scores', opens === 0, opens);
const setNow = function (s, iso) { s.run('var realNow = realNow || Date.now; Date.now = function () { return ' + Date.parse(iso) + '; }; var RealDate = RealDate || Date; Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(Date.now()); } static now() { return ' + Date.parse(iso) + '; } }'); };
s.trip.start = '6/7/2027'; s.trip.days = 4; s.mem.clear(); s.newRun();
s.ctx.warmUpGlobalCaches();
ok('nor on a day that isn\'t part of the trip', opens === 0, opens);
setNow(s, '2027-06-08T03:30:00-04:00'); s.ctx.warmUpGlobalCaches();
ok('nor at night', opens === 0, opens);
setNow(s, '2027-06-10T06:00:00-04:00'); s.ctx.warmUpGlobalCaches();
ok('one run reads each game\'s scores once, for the leaderboards and the titles', opens === 1, opens);

// ---- with the timer running, phones never wait for the sheets
[['Student', function (s) { return s.call ? s.call() : s.ctx.getInitialPayload(key(1)); }], ['Chaperone', function (s) { return s.ctx.sync({ k: key(9) }, { checkData: true, health: null }); }]].forEach(function (a) {
  const s = start(a[0]);
  s.trip.start = '6/7/2027';
  const real = s.ctx.SpreadsheetApp.openById, own = s.ctx.SpreadsheetApp.getActiveSpreadsheet;
  let opened = 0, phones = 0, timer = 0;
  s.ctx.SpreadsheetApp.openById = function (id) { opened++; return real(id); };
  for (let sec = 0; sec < 1800; sec += 20) {
    setNow(s, new Date(Date.parse('2027-06-08T07:00:05-04:00') + sec * 1000).toISOString());
    s.newRun();
    opened = 0;
    if (sec % 60 === 0) { s.ctx.warmUpGlobalCaches(); timer += opened; } else { a[1](s); phones += opened; }
  }
  ok(a[0] + ': the timer reads the sheets, and phones don\'t', phones === 0 && timer > 0, { phones: phones, timer: timer });
  ok(a[0] + ': and not too often', timer <= 30 * 4, timer);
});

// ---- the itinerary
s = start('Student');
const plan = function () { s.mem.clear(); return s.ctx.getItineraryData_().Monday.map(function (x) { return x.event; }).join(); };
s.addBook(s.run('PEOPLE_SHEETS.portal'), { Itinerary: [['Date', 'Time', 'Bus', 'Item', 'Notes', 'Address'], ['Monday', '9:00 AM', 'All', 'From the Chaperone Portal', '', '']] });
ok('the itinerary comes from the Chaperone Portal', plan() === 'From the Chaperone Portal' && !s.noted.length, s.noted);
s.addBook(s.run('PEOPLE_SHEETS.portal'), { Itinerary: [['Date']] });
ok('or the last good copy if that one breaks', plan() === 'From the Chaperone Portal' && /Read the itinerary/.test(s.noted[0]), s.noted);
s.addBook(s.run('PEOPLE_SHEETS.portal'), { Itinerary: [['Day', 'What'], ['Monday', 'Zoo']] });
ok('or loses its columns', plan() === 'From the Chaperone Portal');
Object.keys(s.props).forEach(function (k) { if (/^BACKUP_/.test(k)) delete s.props[k]; });
ok('with no copy yet it\'s empty, not an error', plan() === '');

// ---- sending links to everyone
s = start('Student');
const said = [];
let answer = 'YES', stop = Infinity;
s.ctx.SpreadsheetApp.getUi = function () {
  return { Button: { YES: 'YES', NO: 'NO', CANCEL: 'CANCEL' }, ButtonSet: { YES_NO: 1, YES_NO_CANCEL: 2 },
    alert: function (a, b, set) { said.push(b === undefined ? a : b); return set ? answer : 'OK'; } };
};
s.ctx.MailApp.sendEmail = function (m) { if (s.mail.length >= stop) throw new Error('killed'); s.mail.push(m); };
const send = function (a) { answer = a; said.length = 0; s.mail.length = 0; s.ctx.sendMagicLinks(); return s.mail.map(function (m) { return m.to.split('@')[0]; }).join(); };
stop = 2;
ok('the first time, it emails the list', send('YES') === 'one,two' && /all 3 students/.test(said[0]) && /1 failed to send/.test(said[1]), said);
stop = Infinity;
ok('then only the ones who didn\'t get it', send('YES') === 'three' && /2 of 3 students already got/.test(said[0]), said);
ok('it asks before emailing everyone twice', send('NO') === '' && /already got their link/.test(said[0]), said);
ok('and can', send('YES') === 'one,two,three');
s.tabs.Students[2][2] = key(5);
ok('someone with a new key counts as not sent', send('YES') === 'two', said);
s.tabs.Students[1][2] = key(6);
ok('Cancel sends nothing, No sends to everyone', send('CANCEL') === '' && send('NO') === 'one,two,three');
s.run('startLinksOver_([])');
ok('starting over leaves no blank property, which Google won\'t save', !('LINKS_SENT' in s.props));
s.props.LINKS_SENT = '';
s.ctx.MailApp.getRemainingDailyQuota = function () { return 1; };
ok('it stops at Google\'s daily limit and says so', send('YES') === 'one' && /2 still to send\. Google won't send more/.test(said[1]), said);
s.ctx.MailApp.getRemainingDailyQuota = function () { return 1500; };
ok('and the rest go the next day', send('YES') === 'two,three');
s.props.LINKS_SENT = '';
s.run('var realNow = Date.now, slow = 0; Date.now = function () { return realNow() + (slow += 100000); }');
ok('it stops before Google cuts it off', send('YES') === 'one,two' && /1 still to send\. Google only lets this run/.test(said[1]), said);
s.run('Date.now = realNow');
s.tabs.Students[3][2] = '';
send('YES');
ok('someone with no key is named', /1 skipped because they have no key:\nThree/.test(said[said.length - 1]), said);
ok('no key or email is kept in the record', !/@|(\d)\1{9}/.test(s.props.LINKS_SENT) && s.props.LINKS_SENT.length < 60, s.props.LINKS_SENT);

// ---- sending one link
let typed = '';
s.tabs.Students = BUSES.map(function (r) { return r.slice(); }).concat([['Two Ofus', 'both@example.org', key(6), '103', '1', '', '', ''], ['Ofus Three', 'both@example.org', key(7), '103', '1', '', '', ''], ['Nokey Nan', 'nan@example.org', '', '103', '1', '', '', '']]);
const ui = s.ctx.SpreadsheetApp.getUi();
s.ctx.SpreadsheetApp.getUi = function () {
  return Object.assign({}, ui, { Button: { YES: 'YES', OK: 'OK' }, ButtonSet: { YES_NO: 2, OK_CANCEL: 1, OK: 0 }, prompt: function () { return { getSelectedButton: function () { return 'OK'; }, getResponseText: function () { return typed; } }; } });
};
const one = function (t) { typed = t; answer = 'YES'; said.length = 0; s.mail.length = 0; s.ctx.sendOneLink(); return s.mail.map(function (m) { return m.to + ' ' + /\?k=(\w)/.exec(m.htmlBody)[1]; }).join(); };
ok('one student gets their link by name', one(' ONE ') === 'one@example.org 1' && /Send secure magic link to One/.test(said[0]), said);
ok('or by email', one('Three@Example.org') === 'three@example.org 3', said);
ok('a full name wins over part of another', one('two') === 'two@example.org 2', said);
ok('part of a name is enough if only one fits', one('two of') === 'both@example.org 6', said);
ok('two students who match are both listed, and nothing is sent', one('both@example.org') === '' && /2 students match/.test(said[0]) && /Two Ofus/.test(said[0]) && /Ofus Three/.test(said[0]), said);
ok('a name that isn\'t there says so', one('Nobody') === '' && /no student with the name or email "Nobody"/.test(said[0]), said);
ok('so does a student with no key', one('Nokey Nan') === '' && /no key in the Sorter/.test(said[0]), said);
ok('and typing nothing sends nothing', one('  ') === '');

console.log(bad ? bad + ' FAILED' : 'All passed');
process.exit(bad ? 1 : 0);
