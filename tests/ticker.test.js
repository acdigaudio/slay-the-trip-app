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
const STATS = {
  day: '2030-06-04', solved: 640,
  buses: [
    { bus: '1', size: 47, played: 41, trivia: 40, perfect: 5, likes: 20 }, { bus: '2', size: 40, played: 12, trivia: 61, perfect: 3, likes: 84 },
    { bus: '3', size: 44, played: 0, trivia: 0, perfect: 1, likes: 0 }
  ],
  cup: {
    final: false, places: [{ bus: '2', points: 11 }, { bus: '1', points: 9 }, { bus: '3', points: 4 }],
    games: [{ game: 'Trivia', buses: { 1: 4, 2: 5, 3: 1 } }, { game: 'Artsy', buses: { 1: 50, 2: 900, 3: 0 } }, { game: 'Artifact', buses: { 1: 9, 2: 3, 3: 1 } }, { game: 'Wordly', lower: true, buses: { 1: 3.5, 2: 4.2, 3: 5 } }]
  }
};
const LINES = [
  { on: '06-04', label: 'On this day in 1959', text: 'Mail by missile.' }, { on: '06-05', label: 'On this day in 1973', text: 'A horse.' },
  { on: '', label: 'Hanover', text: 'Old.' }, { on: '', label: 'Staff', text: 'Coffee.', who: 'chaperone' }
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

ok('every riddle and lie has its answer', T.words.RIDDLES.concat(T.words.TRUTHS).every(function (r) { return r.length === 2 && r[0] && r[1]; }));

// ---- the time of day
ok('breakfast', kinds(at(1, 7.2)) === 'hello weather plan plan fact tip', kinds(at(1, 7.2)));
ok('between stops', kinds(at(1, 12.2)) === 'plan plan rival fun fact weather', kinds(at(1, 12.2)));
ok('afternoon', kinds(at(3, 15.5)) === 'plan plan rival fun fact weather', kinds(at(3, 15.5)));
ok('evening, with a fact for an evening tour', kinds(at(0, 19.5)) === 'plan plan rival fun fact weather' && one(at(0, 19.5), 'fact').label === 'monuments', at(0, 19.5));
ok('night', kinds(at(1, 23.5)) === 'night weather recap players rival tomorrow', kinds(at(1, 23.5)));
ok('the last night has no tomorrow', !one(at(3, 23.5), 'tomorrow') && /Almost home/.test(one(at(3, 23.5), 'night').text));
let most = 0; let least = 99;
const FULL = { stats: STATS, lines: LINES, sky: { day: '2030-06-04', sunset: 20.5, rain: 70 } };
for (let d = 0; d < 4; d++) for (let h = 4; h < 24; h += 0.25) for (let t = 0; t < 4; t++) [{ turn: t }, Object.assign({ turn: t }, FULL)].forEach(function (more) { const n = at(d, h, more).length; most = Math.max(most, n); least = Math.min(least, n); });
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
ok('players and buses take turns', kinds(at(1, 19, { turn: 1 })) === 'plan plan players fun fact weather', kinds(at(1, 19, { turn: 1 })));
ok('top three players', line(one(at(1, 22), 'players')) === 'DC Trivia leaders: Ann, Bo, Cy', line(one(at(1, 22), 'players')));
/** Everything the bus slot says over many turns. */
const news = function (more, day, hour) { const all = []; for (let t = 0; t < 400; t += 2) { const m = at(day === undefined ? 1 : day, hour || 19, Object.assign({ turn: t }, more)).filter(function (x) { return /^(buses|rival|champion)$/.test(x.kind); })[0]; if (m && all.indexOf(line(m)) === -1) all.push(line(m)); } return all; };
const says = function (list, text) { return list.indexOf(text) !== -1; };
const plain = news();
ok('bus totals', says(plain, 'DC Trivia bus leaders: Bus 2 1.2k pts, Bus 1 90 pts'), plain);
ok('the game changes, and Wordly shows only places', says(plain, 'Wordly Easy bus leaders: Bus 1'), plain);

// ---- bus rivalries
const all = news({ stats: STATS });
[
  ['the chase', 'Bus rivalry: Bus 1 needs 1,150 points to catch Bus 2 in DC Trivia.'],
  ['word nerds, for the bus that\'s ahead', 'Bus rivalry: Bus 1 solves Wordly Easy in 3.5 guesses. Can any bus beat that?'],
  ['head to head, tied', 'Bus rivalry: Bus 1 vs. Bus 2: ahead in 2 games each. Wordly could break the tie.'],
  ['head to head, not tied', 'Bus rivalry: Bus 1 vs. Bus 3: Bus 1 is ahead in 4 of 4 games.'],
  ['the Bus Cup leaves out the bus with the fewest points', 'Bus Cup: Bus 2 has 11, Bus 1 has 9.'],
  ['turnout', 'Bus rivalry: 41 of 47 on Bus 1 have played today. Can they get all 47?'],
  ['the hot bus', 'Bus rivalry: Bus 2 earned 61 trivia points today. Nobody earned more.'],
  ['the kindest bus', 'Bus rivalry: Bus 2 has liked 84 pieces of other people\'s art. Kindest bus on the trip!'],
  ['perfect days', 'Bus rivalry: 9 perfect trivia scores today, and 5 came from Bus 1.'],
  ['the whole-trip goal', 'Whole-trip goal: All buses together: 640 Wordly puzzles solved. Can we reach 1,000 by Thursday?']
].forEach(function (r) { ok(r[0], says(all, r[1]), all); });
ok('and nothing else', all.length === 12, all);
const race = function (a, b, game) { return news({ scores: [{ game: game || 'Trivia', players: [], buses: [{ bus: '1', score: a }, { bus: '4', score: b }] }] })[0]; };
ok('a photo finish', race(43, 40) === 'Bus rivalry: 3 points separate Bus 1 and Bus 4 in DC Trivia. Every question counts!', race(43, 40));
ok('one point apart', race(41, 40) === 'Bus rivalry: 1 point separates Bus 1 and Bus 4 in DC Trivia. Every question counts!');
ok('a tie', race(40, 40, 'Artifact') === 'Bus rivalry: Bus 1 and Bus 4 are tied in Artifact Investigator. Every artifact counts!');
ok('art is money', race(9.5e6, 9.1e6, 'Artsy') === 'Bus rivalry: Bus 4 needs $400k to catch Bus 1 in Artsy Idler.', race(9.5e6, 9.1e6, 'Artsy'));
const stale = news({ stats: Object.assign({}, STATS, { day: '2030-06-03' }) });
ok('yesterday\'s "today" isn\'t shown', !/ today/.test(stale.join()) && /liked 84/.test(stale.join()), stale);
ok('someone with no bus sees them too', news({ stats: STATS, bus: '' }).length > 8);
const tied = Object.assign({}, STATS, { buses: STATS.buses.map(function (b) { return Object.assign({}, b, { trivia: 5, likes: 5, perfect: 1 }); }) });
ok('a tie for the most names no bus', !/Nobody earned|Kindest/.test(news({ stats: tied }).join()) && /3 perfect trivia scores today\. Nice/.test(news({ stats: tied }).join()), news({ stats: tied }));
const done = function (places) { return { stats: Object.assign({}, STATS, { cup: { final: true, places: places, games: [] } }) }; };
ok('the champion, on the last night', news(done(STATS.cup.places), 3, 22).join() === 'Bus Cup: Bus 2 wins the Bus Cup with 11 points! What a week.', news(done(STATS.cup.places), 3, 22));
ok('a shared cup', /Bus 1 and Bus 2 share the Bus Cup!/.test(news(done([{ bus: '1', points: 9 }, { bus: '2', points: 9 }, { bus: '3', points: 1 }]), 3, 22).join()));
ok('still the champion after the trip', /wins the Bus Cup/.test(at(0, 12, Object.assign({ date: '2030-06-08' }, done(STATS.cup.places))).map(line).join()));
const wide = news({ bus: '4', scoresNote: 'as of Wed 12:45 PM', scores: ['Trivia', 'Artsy', 'Artifact', 'Wordly_Medium'].map(function (g) { return { game: g, players: [], buses: [{ bus: '3', score: 99999 }, { bus: '4', score: 1111 }] }; }),
  stats: { day: '2030-06-04', solved: 2160, buses: [{ bus: '3', size: 50, played: 49, trivia: 480, perfect: 48, likes: 12345 }, { bus: '4', size: 50, played: 10, trivia: 470, perfect: 47, likes: 9 }],
    cup: { places: [1, 2, 3, 4].map(function (b) { return { bus: String(b), points: 16 - b }; }), games: [{ game: 'Artifact', buses: { 1: 1, 2: 3, 3: 5, 4: 1 } }, { game: 'Trivia', buses: { 1: 9, 2: 1, 3: 1, 4: 5 } }] } } });
ok('even big numbers fit', wide.length > 8 && wide.every(function (t) { return t.replace(/^[^:]*: /, '').length <= 100; }), wide);

// ---- the Ticker tab, and the live line
const pool = function (day, hour, more) { const all = []; for (let t = 0; t < 40; t++) at(day, hour, Object.assign({ turn: t }, more)).forEach(function (m) { if (/today|live|rain|sunset|moon|alert/.test(m.kind) && all.indexOf(line(m)) === -1) all.push(line(m)); }); return all.sort().join(' | '); };
ok('the day\'s messages, and the ones for any day', pool(1, 11, { lines: LINES }) === 'Hanover: Old. | On this day in 1959: Mail by missile.', pool(1, 11, { lines: LINES }));
ok('chaperones have their own', /Coffee/.test(pool(1, 11, { lines: LINES, audience: 'chaperone' })));
ok('a demo day shows that day\'s', /A horse/.test(pool(0, 11, { lines: LINES, date: '2030-02-01', tripDay: 2 })));
ok('before the trip, only ones for that date', pool(0, 11, { lines: LINES, date: '2030-02-01' }) === '');
ok('the stop\'s own facts still show', [0, 1, 2, 3].some(function (t) { return one(at(1, 11, { lines: LINES, turn: t }), 'fact'); }));
const LIVE = { lines: LINES.concat({ live: true, on: '', label: 'From the front', text: 'Bus by 2:15!' }) };
ok('the live line comes first, every time around', [0, 1, 2].every(function (t) { return line(at(1, 11, Object.assign({ turn: t }, LIVE))[0]) === 'From the front: Bus by 2:15!'; }));
ok('at quiet stops only the live line shows', pool(1, 13.5, Object.assign({ sky: FULL.sky, stats: STATS }, LIVE)) === 'From the front: Bus by 2:15!', pool(1, 13.5, Object.assign({ sky: FULL.sky }, LIVE)));

// ---- riddles
const riddle = function (t, more) { return one(at(1, 12.2, Object.assign({ turn: t }, more)), 'fun'); };
ok('the answer comes the next time around', riddle(0).label === 'Riddle' && riddle(1).label === 'Riddle answer' && riddle(1).text === T.words.RIDDLES[0][1]);
let paired = true; const labels = new Set(), told = new Set();
for (let t = 0; t < 400; t += 2) { const q = riddle(t), a = riddle(t + 1); labels.add(q.label); told.add(q.text); told.add(a.text); if ((q.label === 'Riddle') !== (a.label === 'Riddle answer') || (q.label === 'Two truths and a lie') !== (a.label === 'The lie was...')) paired = false; }
ok('all of them get a turn, with the right answers, however many there are', !told.has(undefined) && paired && labels.size === 3 && told.size === T.words.RIDDLES.length * 2 + T.words.CHOICES.length + T.words.TRUTHS.length * 2, [Array.from(labels), told.size]);
ok('the app never opens on an answer', [0, 61000, 1e12 + 59999, 1.9e12].every(function (ms) { return T.firstTurn(ms) % 2 === 0; }) && T.firstTurn(0) !== T.firstTurn(60000));
ok('riddles on the morning ride, and tips at breakfast', one(at(0, 7), 'fun') && !one(at(0, 7), 'tip') && !one(at(1, 7.2), 'fun'), at(0, 7));

// ---- the sky
const SKY = function (more) { return { sky: Object.assign({ day: '2030-06-04', sunset: 20.53, rain: 70 }, more) }; };
ok('rain in the morning', line(one(at(1, 7.2, SKY()), 'rain')) === '70% chance of rain today. Poncho time!');
ok('only if it\'s likely, and today', !/rain/.test(pool(1, 11, SKY({ rain: 40 })) + pool(1, 11, SKY({ day: '2030-06-03' }))));
ok('sunset in the afternoon', /Sunset is at 8:32 tonight\./.test(pool(1, 17, SKY())) && !/Sunset/.test(pool(1, 11, SKY()) + pool(1, 20.6, SKY())), pool(1, 17, SKY()));
// New moon June 1, 2030 (06:21 UTC); first quarter June 9; full June 15
ok('the moon has the right shape', T.build && /crescent moon tonight/.test(pool(2, 21.2)) && !/moon/.test(pool(2, 15) + pool(2, 23.5) + pool(2, 21.2, { sky: { day: '2030-06-05', cloudy: true } })), pool(2, 21.2));
ok('no moon to see just after a new one', !/moon/.test(pool(0, 21.2, { date: '2030-06-01', tripStart: '2030-06-01' })));

// ---- park alerts
const PARK = { alerts: [{ day: '2030-06-04', park: 'Washington Monument', text: 'The elevator is closed.' }, { day: '2030-06-03', park: 'Old', text: 'Old.' }] };
ok('chaperones see today\'s park alerts, students don\'t', pool(1, 11, Object.assign({ audience: 'chaperone' }, PARK)) === 'Washington Monument: The elevator is closed.' && pool(1, 11, PARK) === '', pool(1, 11, Object.assign({ audience: 'chaperone' }, PARK)));
ok('no scores yet is fine', !/players|buses|rival/.test(kinds(at(1, 19, { scores: [] }))));

// ---- before, after, and no dates
const before = at(0, 12, { date: '2030-05-22' });
ok('counts down before the trip', one(before, 'countdown').text === '12 days until DC!' && !one(before, 'plan') && one(before, 'tip'), before.map(line));
ok('packing tips wait until it\'s close', !one(at(0, 12, { date: '2030-02-01' }), 'tip'));
ok('welcome home after', /Welcome home/.test(at(0, 12, { date: '2030-06-08' })[0].text));
ok('no date, no trip: just weather, a fact and scores', kinds(at(1, 12, { tripStart: '', tripDay: -1 })) === 'weather fact players rival');
ok('Demo Day beats the dates', one(at(0, 7.2, { date: '2030-02-01', tripDay: 1 }), 'hello').text === T.words.HELLO.student[1]);
ok('an empty itinerary still works', kinds(at(1, 12, { events: [] })) === 'rival fun fact weather');

if (process.env.SHOW) {
  ['student', 'chaperone'].forEach(function (a) {
    for (let d = 0; d < 4; d++) [7.2, 12.2, 15.5, 19, 23].forEach(function (h) {
      console.log('\n' + a + ', day ' + (d + 1) + ', ' + h);
      at(d, h, Object.assign({ audience: a, turn: d }, FULL)).forEach(function (m) { console.log('  ' + (line(m) || '(weather)')); });
    });
  });
}
console.log(bad ? bad + ' FAILED' : 'All passed');
process.exit(bad ? 1 : 0);
