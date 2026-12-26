/*
 * Checks what the ticker says at each time of day (shared/ticker.js), on a made-up trip.
 * With SHOW=1 it prints the messages for the whole trip, to read through.
 */
const T = require('../shared/ticker.js');

let bad = 0;
const ok = function (name, pass, extra) {
  console.log((pass ? 'ok   ' : 'FAIL ') + name + (pass || extra === undefined ? '' : ' ' + JSON.stringify(extra)));
  if (!pass) bad++;
};

const E = function (day, time, item, bus) { return { day: day, time: time, item: item, bus: bus || 'All' }; };
const EVENTS = [
  E(0, '5:30 AM', 'Buses Depart'), E(0, '12:30 PM', 'Lunch'), E(0, '6:00 PM', 'Dinner', '1'), E(0, '7:00 PM', 'Dinner', '2'),
  E(0, 'Evening', 'Evening guided sightseeing tour'), E(0, '10:00 PM', 'Check into hotel'),
  E(1, '7:00 AM', 'Hotel Breakfast'), E(1, '8:30 AM', 'Depart hotel', '1, 2'), E(1, '10:30 AM', 'US Capitol guided tour', '1'),
  E(1, '10:50 AM', 'US Capitol guided tour', 2), E(1, 'Noon', 'Lunch'), E(1, '1:15 PM', 'Holocaust Museum'), E(1, '6:00 PM', 'Dinner @ Dave & Busters'), E(1, '8:30 PM', 'Old Town Alexandria Ghost Tour'),
  E(2, '7:30 AM', 'Hotel Breakfast'), E(2, 'Morning', 'Smithsonians'), E(2, '11:15 AM', 'African American Smithsonian'), E(2, '1:00 PM', 'Boxed Lunch'), E(2, 'Afternoon', 'Memorials tour'), E(2, '6:30 PM', 'Farm Dance Party'),
  E(3, '7:30 AM', 'Hotel Breakfast'), E(3, '9:30 AM', 'Ford\'s Theatre'), E(3, 'Midday', 'Lunch'), E(3, '1:00 PM', 'Depart for home'), E(3, '11:00 PM', 'Arrive at school')
];
const SCORES = [
  { game: 'Trivia', players: ['Ann', 'Bo', 'Cy', 'Di'], buses: [{ bus: '2', score: 1240 }, { bus: '1', score: 90 }] },
  { game: 'Wordly_Easy', players: ['Di'], buses: [{ bus: '1', score: 3.5 }] },
  { game: 'Artsy', players: [], buses: [] }
];
const at = function (day, hour, more) {
  return T.build(Object.assign({ audience: 'student', date: '2030-06-0' + (3 + day), tripStart: '2030-06-03', hour: hour, events: EVENTS, bus: '1', scores: SCORES, turn: 0 }, more));
};
const kinds = function (list) { return list.map(function (m) { return m.kind; }).join(' '); };
const one = function (list, kind) { return list.filter(function (m) { return m.kind === kind; })[0]; };
const line = function (m) { return m.kind === 'plan' ? (m.state + ': ' + m.time).trim() + ' ' + m.item : m.places ? m.label + ': ' + m.places.map(function (p) { return (p.name + ' ' + p.score).trim(); }).join(', ') : (m.label ? m.label + ': ' : '') + (m.text || ''); };

// ---- the words
const texts = [];
(function collect(v) { if (typeof v === 'string') texts.push(v); else if (v && typeof v === 'object' && !(v instanceof RegExp)) Object.values(v).forEach(collect); })(T.words);
const long = texts.filter(function (t) { return t.length > 100; });
ok('every message is under 100 characters', !long.length, long);
ok('there is a line for each trip day', ['student', 'chaperone'].every(function (a) { return T.words.HELLO[a].length === 4 && T.words.NIGHT[a].length === 4; }));

// ---- the time of day
ok('breakfast', kinds(at(1, 7.2)) === 'hello weather plan plan fact tip', kinds(at(1, 7.2)));
ok('between stops', kinds(at(1, 12.2)) === 'plan plan fact weather players', kinds(at(1, 12.2)));
ok('afternoon', kinds(at(3, 15.5)) === 'plan plan players buses fact weather', kinds(at(3, 15.5)));
ok('evening, with a fact for an evening tour', kinds(at(0, 19.5)) === 'plan plan players buses fact weather' && one(at(0, 19.5), 'fact').label === 'monuments', at(0, 19.5));
ok('night', kinds(at(1, 23.5)) === 'night weather recap players buses tomorrow', kinds(at(1, 23.5)));
ok('the last night has no tomorrow', !one(at(3, 23.5), 'tomorrow') && /Almost home/.test(one(at(3, 23.5), 'night').text));
let most = 0; let least = 99;
for (let d = 0; d < 4; d++) for (let h = 4; h < 24; h += 0.25) { const n = at(d, h).length; most = Math.max(most, n); least = Math.min(least, n); }
ok('4 to 6 messages all day', least >= 4 && most <= 6, [least, most]);

// ---- the itinerary
const plan = function (list) { return list.filter(function (m) { return m.kind === 'plan'; }).map(line).join(' | '); };
ok('now and next', plan(at(1, 11)) === 'now: 10:30 AM US Capitol guided tour | next: Noon Lunch', plan(at(1, 11)));
ok('next and later, before the day starts', plan(at(1, 5)) === 'next: 7:00 AM Hotel Breakfast | later: 8:30 AM Depart hotel', plan(at(1, 5)));
ok('only this person\'s bus', !/7:00 PM/.test(plan(at(0, 17.9))) && /10:50/.test(plan(at(1, 11, { bus: 2 }))));
ok('an evening tour comes after a 6 PM dinner', plan(at(0, 18.1)) === 'now: 6:00 PM Dinner | next: Evening guided sightseeing tour', plan(at(0, 18.1)));
ok('"Afternoon" isn\'t noon, and "Midday" is', plan(at(2, 13.1)) === 'now: 1:00 PM Boxed Lunch | next: Afternoon Memorials tour' && /now: Lunch/.test(plan(at(3, 12.5))), plan(at(2, 13.1)));
ok('a fact about where they are', one(at(1, 11), 'fact').label === 'US Capitol');
ok('or about what\'s next', one(at(1, 9), 'fact').label === 'US Capitol');
ok('the African American museum isn\'t just "the Smithsonian"', one(at(2, 11.5), 'fact').label === 'African American History Museum');
ok('the fact changes each time around', one(at(1, 11), 'fact').text !== one(at(1, 11, { turn: 1 }), 'fact').text);
ok('the recap lists finished stops', one(at(1, 21.2), 'recap').text === 'We visited the US Capitol, the Holocaust Museum and Dave & Buster\'s.', one(at(1, 21.2), 'recap'));
ok('tomorrow says when it starts', one(at(0, 23), 'tomorrow').text === '7:00 AM, Hotel Breakfast. Then the US Capitol, the Holocaust Museum and Dave & Buster\'s.', one(at(0, 23), 'tomorrow').text);

// ---- somber places
const somber = at(1, 13.5);
ok('no scores or jokes at the Holocaust Museum', kinds(somber) === 'plan plan fact quiet weather', kinds(somber));
ok('or at the memorials', kinds(at(2, 15)) === 'plan plan fact quiet weather', kinds(at(2, 15)));

// ---- scores
ok('top three players', line(one(at(1, 19), 'players')) === 'DC Trivia leaders: Ann, Bo, Cy', line(one(at(1, 19), 'players')));
ok('bus totals', line(one(at(1, 19), 'buses')) === 'DC Trivia bus leaders: Bus 2 1.2k pts, Bus 1 90 pts', line(one(at(1, 19), 'buses')));
ok('the game changes, and Wordly shows only places', line(one(at(1, 19, { turn: 1 }), 'buses')) === 'Wordly Easy bus leaders: Bus 1');
ok('no scores yet is fine', !/players|buses/.test(kinds(at(1, 19, { scores: [] }))));

// ---- before, after, and no dates
const before = at(0, 12, { date: '2030-05-22' });
ok('counts down before the trip', one(before, 'countdown').text === '12 days until DC!' && !one(before, 'plan') && one(before, 'tip'), before.map(line));
ok('packing tips wait until it\'s close', !one(at(0, 12, { date: '2030-02-01' }), 'tip'));
ok('welcome home after', /Welcome home/.test(at(0, 12, { date: '2030-06-08' })[0].text));
ok('no date, no trip: just weather, a fact and scores', kinds(at(1, 12, { tripStart: '', tripDay: -1 })) === 'weather fact players buses');
ok('Demo Day beats the dates', one(at(0, 7.2, { date: '2030-02-01', tripDay: 1 }), 'hello').text === T.words.HELLO.student[1]);
ok('an empty itinerary still works', kinds(at(1, 12, { events: [] })) === 'fact weather players');

if (process.env.SHOW) {
  ['student', 'chaperone'].forEach(function (a) {
    for (let d = 0; d < 4; d++) [7.2, 12.2, 15.5, 19, 23].forEach(function (h) {
      console.log('\n' + a + ', day ' + (d + 1) + ', ' + h);
      at(d, h, { audience: a, turn: d }).forEach(function (m) { console.log('  ' + (line(m) || '(weather)')); });
    });
  });
}
console.log(bad ? bad + ' FAILED' : 'All passed');
process.exit(bad ? 1 : 0);
