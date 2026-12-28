/*
 * What the tickers on the student and chaperone Home screens say, and when.
 * Both apps use this file, and it needs no signal. The apps only decide how it looks.
 *
 * To change the words, edit the lists below. Keep each message under 100 characters
 * (npm test checks). This repo is public: no student info, trip dates or schedule here.
 */
(function () {
  'use strict';

  // ------------------------------------------------------------ the words

  // One line per trip day, Monday to Thursday.
  const HELLO = {
    student: [
      'Good morning! Yes, it really is this early. Next stop: Washington, DC!',
      'Good morning, DC! Comfy shoes, water bottle, room key. Got all three?',
      'Good morning! It\'s day 3. Your feet may have questions. Breakfast has answers.',
      'Good morning! Last day. Check under the bed, in the shower and behind the curtain.'
    ],
    chaperone: [
      'Good morning, and thank you for doing this. Coffee is encouraged.',
      'Good morning! Busy day ahead. Stay hydrated!',
      'Good morning! It\'s day 3, and they still have more energy than we do.',
      'Good morning! Last day. Double check outlets and fridges!'
    ]
  };
  const NIGHT = {
    student: [
      'Day 1 is done! Text your parents good night and then get some sleep. Good night!',
      'Good night! Charge your phone and get some sleep.',
      'Last night in DC! Charge your phone and pack what you can. Good night!',
      'Almost home! Thank your chaperones and bus driver.'
    ],
    chaperone: [
      'Day 1 is done. Charge your phone, and thank you.',
      'Day 2 is done. Rest those feet.',
      'Last night in DC. Charge your phone, and remind your rooms to pack.',
      'Almost home. Thank you for making this trip happen.'
    ]
  };
  const LATE = {
    student: 'It\'s late! Tomorrow you will be glad if you go to sleep now.',
    chaperone: 'Hope your hallway is quiet.'
  };
  const TIPS = {
    student: [
      'Don\'t forget your water bottle! Pack light for walking around.',
      'Tap refresh while you\'re on wifi, and today\'s plan is saved on your phone.'
    ],
    chaperone: [
      'No signal? Your taps wait on your phone and send themselves later.',
      'Tap refresh while you\'re on wifi, before you head out for the day.'
    ]
  };
  const PACKING = [
    'Packing tip: bring shoes you\'ve already broken in. You\'ll walk a lot.',
    'Packing tip: a portable charger makes you very popular.',
    'Packing tip: DC can be hot, and it can pour. Plan for both.'
  ];
  const QUIET_TIP = 'This is a place to be quiet. Put your phone away and take your time.';
  const HOME_AGAIN = 'Welcome home! Thanks for a great trip.';

  /*
   * Stops, matched to the itinerary's Item column. The first match wins.
   * name: how the ticker says it. facts: true things about it. lines: just for fun.
   * quiet: somber places. While students are there, scores and jokes stay off the ticker.
   */
  const STOPS = [
    { match: /holocaust/i, name: 'the Holocaust Museum', quiet: true, facts: [
      'In the Hall of Remembrance, an eternal flame burns, and visitors may light candles.'
    ] },
    { match: /african american/i, name: 'the African American History Museum', facts: [
      'The building\'s shape was inspired by three-tiered crowns in Yoruban art from West Africa.',
      'Look for Chuck Berry\'s bright red 1973 Cadillac in the music gallery.',
      'This museum opened in September 2016. You\'re older than it is!'
    ] },
    { match: /memorials tour|arlington|pentagon memorial|9\/11|iwo jima|marine corps|air force memorial/i, name: 'the memorials', quiet: true, facts: [
      'The Pentagon Memorial has 184 benches, one for each person killed there on 9/11.',
      'At the Tomb of the Unknown Soldier, the guard takes 21 steps, then faces it for 21 seconds.',
      'The figures on the Marine Corps War Memorial are 32 feet tall. Its flag flies day and night.',
      'The tallest spire of the Air Force Memorial is 270 feet high.'
    ] },
    { match: /sightseeing|monument|lincoln|jefferson|world war|wwii|\bmlk\b|king memorial/i, name: 'the monuments', facts: [
      'The Lincoln Memorial has 36 columns, one for each state when Lincoln died.',
      'Find the typo! Lincoln\'s speech on the north wall got an E where an F should be.',
      'The Washington Monument changes color partway up. The marble came from different quarries.',
      'The World War II Memorial has 4,048 gold stars. Each stands for 100 Americans who died.',
      'The King Memorial\'s Stone of Hope is named for a line in his "I Have a Dream" speech.'
    ] },
    { match: /capitol/i, name: 'the US Capitol', facts: [
      'The Capitol dome weighs almost 9 million pounds. It\'s made of cast iron.',
      'The statue on top of the dome is named Freedom. She\'s 19 and a half feet tall.',
      'Look up in the Rotunda! Some figures painted 180 feet above you are 15 feet tall.'
    ] },
    { match: /ford.?s theat/i, name: 'Ford\'s Theatre', facts: [
      'Lincoln was shot here, then died in a small back bedroom across the street.',
      'Look for the 34-foot tower of books about Lincoln. It has more than 15,000 of them.',
      'The museum has the small pistol John Wilkes Booth used.'
    ] },
    { match: /white house/i, name: 'the White House', facts: [
      'The White House has 132 rooms, 28 fireplaces and 35 bathrooms.'
    ] },
    { match: /smithsonian|air (and|&) space|natural history|american history/i, name: 'the Smithsonian', facts: [
      'James Smithson left his fortune to start the Smithsonian. He never visited the U.S.',
      'At Air and Space, you can touch a piece of the Moon. Apollo 17 brought it back in 1972.',
      'The Hope Diamond, now at Natural History, arrived by mail in a plain brown package.',
      'The real Star-Spangled Banner is at American History. It\'s 30 by 34 feet!',
      'The Wright brothers\' 1903 Flyer is at Air and Space. It made the first successful flight.'
    ] },
    { match: /alexandria|old town|ghost/i, name: 'Old Town Alexandria', facts: [
      'Old Town\'s Spite House is only 7 and a half feet wide. Could you live there?',
      'George Washington helped survey Alexandria when he was a teenager.',
      'Alexandria was founded in 1749. That\'s 27 years before the Declaration of Independence.'
    ] },
    { match: /dave (and|&) buster/i, name: 'Dave & Buster\'s', lines: [
      'Which bus has the best gamers? Time to find out.'
    ] },
    { match: /dance/i, name: 'the dance party', lines: [
      'Warm up those dance moves. Yes, chaperones too.'
    ] }
  ];
  // Used when nothing on the itinerary matches.
  const DC_FACTS = [
    'The White House has 132 rooms, 28 fireplaces and 35 bathrooms.',
    'The US Capitol has 540 rooms and 658 windows.'
  ];

  const GAMES = { Artsy: 'Artsy Idler', Artifact: 'Artifact Investigator', Trivia: 'DC Trivia', Wordly_Easy: 'Wordly Easy', Wordly_Medium: 'Wordly Medium', Wordly_Hard: 'Wordly Hard' };

  /*
   * What plays at each time of day: [from this hour, the messages in order].
   * "plan" is what's on now and what's next. "score" takes turns between players and buses.
   */
  const DAY = [
    [0, ['late', 'plan', 'weather']],
    [4, ['hello', 'weather', 'plan', 'fact', 'tip']],
    [10, ['plan', 'fact', 'weather', 'score']],
    [15, ['plan', 'players', 'buses', 'fact', 'weather']],
    [21, ['night', 'weather', 'recap', 'players', 'buses', 'tomorrow']]
  ];
  const QUIET = ['plan', 'fact', 'quiet', 'weather'];
  const BEFORE = ['countdown', 'weather', 'fact', 'players', 'buses', 'packing'];
  const AFTER = ['home', 'weather', 'players', 'buses'];

  // ------------------------------------------------------------ the itinerary

  // Hours after midnight. Checked in order, so "Afternoon" isn't taken for "noon".
  const WORDS = [[/morning/i, 9], [/after\s*noon/i, 13.5], [/noon|mid-?day/i, 12], [/evening/i, 18], [/night/i, 21]];

  function parseTime(text) {
    const m = String(text || '').match(/(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m/i);
    if (m) return { at: (Number(m[1]) % 12) + (/p/i.test(m[3]) ? 12 : 0) + Number(m[2] || 0) / 60, exact: true };
    for (let i = 0; i < WORDS.length; i++) if (WORDS[i][0].test(text)) return { at: WORDS[i][1], exact: false };
    return null;
  }

  function busOk(field, mine) {
    const buses = String(field == null ? '' : field).match(/\d+/g);
    const my = String(mine == null ? '' : mine).match(/\d+/);
    return !buses || !my || buses.indexOf(my[0]) !== -1;
  }

  function stopFor(item) {
    return STOPS.filter(function (s) { return s.match.test(item); })[0] || null;
  }

  /** One day's events for one bus, with the hours each one runs. Vague times keep the sheet's order. */
  function schedule(events, day, bus) {
    let last = 0;
    const list = [];
    events.forEach(function (e) {
      if (e.day !== day || !busOk(e.bus, bus)) return;
      const t = parseTime(e.time);
      if (!t) return;
      const start = t.exact ? t.at : Math.max(t.at, last + 0.25);
      last = start;
      list.push({ event: e, time: e.time, vague: !t.exact, item: e.item, start: start, longest: t.exact ? 3 : 5, stop: stopFor(e.item) });
    });
    list.sort(function (a, b) { return a.start - b.start; });
    list.forEach(function (e, i) {
      e.end = Math.min(e.start + e.longest, i + 1 < list.length ? list[i + 1].start : 24);
    });
    return list;
  }

  /** When each of a day's events starts and ends, for the chaperone app's Itinerary. Two that start together both last until the next one. */
  function times(events, day, bus) {
    const list = schedule(events, day, bus);
    return list.map(function (e) {
      const after = list.filter(function (x) { return x.start > e.start; })[0];
      return { event: e.event, start: e.start, end: Math.min(e.start + e.longest, after ? after.start : 24) };
    });
  }

  // ------------------------------------------------------------ putting it together

  const pick = function (list, turn) { return list[turn % list.length]; };
  const daysBetween = function (a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000); };

  function listOf(names) {
    return names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
  }
  function stopNames(list) {
    const names = [];
    list.forEach(function (e) { if (e.stop && names.indexOf(e.stop.name) === -1) names.push(e.stop.name); });
    return names;
  }

  function scoreText(game, n) {
    if (game.indexOf('Wordly') === 0) return ''; // an average number of guesses, where less is better
    const units = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'k']].filter(function (u) { return n >= u[0]; })[0];
    const short = units ? (Math.floor(n / units[0] * 10) / 10) + units[1] : String(Math.round(n));
    return game === 'Artsy' ? '$' + short : short + ' pts';
  }

  /**
   * The messages to show now, in order.
   *   audience   'student' or 'chaperone'
   *   date       today, as yyyy-mm-dd        hour   hours after midnight, like 13.5
   *   tripStart  yyyy-mm-dd, or ''           days   how many days the trip lasts (4)
   *   tripDay    0 for the first day. Give it only to override the dates; -1 means not on the trip.
   *   events     [{ day: 0, time: '9:00 AM', item: '', bus: 'All' }]        bus   this person's bus
   *   scores     [{ game: 'Trivia', players: ['First place', ...], buses: [{ bus: '1', score: 40 }] }]
   *   scoresNote like 'as of 2:15 PM', when the scores aren't new
   *   turn       goes up by one each time around, to change the fact and the game
   * Each message has a kind, and a plan's time can be ''. 'weather' only marks where the app's own weather goes.
   */
  function build(o) {
    const turn = o.turn || 0;
    const events = o.events || [];
    const scores = o.scores || [];
    const until = o.tripStart ? daysBetween(o.date, o.tripStart) : null;
    let day = o.tripDay;
    if (day == null) day = until == null ? -1 : -until;
    const last = (o.days || 4) - 1;
    const onTrip = day >= 0 && day <= last;

    const today = onTrip ? schedule(events, day, o.bus) : [];
    const now = today.filter(function (e) { return o.hour >= e.start && o.hour < e.end; })[0];
    const next = today.filter(function (e) { return e.start > o.hour; });
    const done = today.filter(function (e) { return e.end <= o.hour; });
    const quiet = !!(now && now.stop && now.stop.quiet);

    // A place worth a fact: where they are, else the next one, else one from today or the trip.
    function factFrom() {
      let near = [now].concat(next).filter(function (e) { return e && e.stop; }).slice(0, 1).map(function (e) { return e.stop; });
      if (!near.length) {
        const all = onTrip ? today : events.map(function (e) { return { stop: stopFor(e.item) }; });
        near = all.map(function (e) { return e.stop; }).filter(function (s, i, a) { return s && !s.quiet && s.facts && a.indexOf(s) === i; });
      }
      const pool = [];
      near.forEach(function (s) {
        (s.facts || s.lines).forEach(function (f) { pool.push({ kind: 'fact', label: s.name.replace(/^the /, ''), text: f }); });
      });
      if (!pool.length) DC_FACTS.forEach(function (f) { pool.push({ kind: 'fact', label: 'Did you know?', text: f }); });
      return pick(pool, turn);
    }
    function scoresFrom(kind) {
      const list = scores.filter(function (s) { return GAMES[s.game] && s[kind] && s[kind].length; });
      if (!list.length) return null;
      const s = pick(list, turn);
      const title = GAMES[s.game] + (kind === 'buses' ? ' bus leaders' : ' leaders');
      return {
        kind: kind, game: s.game, label: title, note: o.scoresNote || '',
        places: s[kind].slice(0, 3).map(function (x) {
          return kind === 'buses' ? { name: 'Bus ' + x.bus, score: scoreText(s.game, x.score) } : { name: x, score: '' };
        })
      };
    }

    const make = {
      weather: function () { return { kind: 'weather' }; },
      hello: function () { return { kind: 'hello', text: pick(HELLO[o.audience], day) }; },
      night: function () { return { kind: 'night', text: day === last ? NIGHT[o.audience][3] : pick(NIGHT[o.audience], day) }; },
      late: function () { return { kind: 'night', text: LATE[o.audience] }; },
      tip: function () { return { kind: 'tip', text: pick(TIPS[o.audience], turn) }; },
      quiet: function () { return { kind: 'quiet', text: QUIET_TIP }; },
      packing: function () { return until > 0 && until <= 21 ? { kind: 'tip', text: pick(PACKING, turn) } : null; },
      home: function () { return { kind: 'hello', text: HOME_AGAIN }; },
      countdown: function () {
        if (!(until > 0)) return null;
        return { kind: 'countdown', text: until === 1 ? 'DC is tomorrow! Set an alarm. Then set another one.' : until + ' days until DC!' };
      },
      plan: function () {
        const plan = (now ? [now] : []).concat(next).slice(0, 2);
        return plan.map(function (e, i) {
          // "Now: Smithsonians", not "Now: Morning, Smithsonians". And not "Evening, Evening tour".
          const time = e.vague && (e === now || e.item.toLowerCase().indexOf(e.time.toLowerCase()) === 0) ? '' : e.time;
          return { kind: 'plan', state: e === now ? 'now' : i === 0 || plan[0] === now ? 'next' : 'later', day: day, time: time, item: e.item };
        });
      },
      recap: function () {
        const names = stopNames(done);
        return names.length ? { kind: 'recap', label: 'Today', text: 'We visited ' + listOf(names) + '.' } : null;
      },
      tomorrow: function () {
        const list = day < last ? schedule(events, day + 1, o.bus) : [];
        if (!list.length) return null;
        const names = stopNames(list).slice(0, 3);
        return { kind: 'tomorrow', label: 'Tomorrow', text: list[0].time + ', ' + list[0].item + '.' + (names.length ? ' Then ' + listOf(names) + '.' : '') };
      },
      fact: factFrom,
      players: function () { return scoresFrom('players'); },
      buses: function () { return scoresFrom('buses'); },
      score: function () { return turn % 2 ? scoresFrom('buses') || scoresFrom('players') : scoresFrom('players') || scoresFrom('buses'); }
    };

    let names;
    if (quiet) names = QUIET;
    else if (onTrip) names = DAY.filter(function (d) { return o.hour >= d[0]; }).pop()[1];
    else names = day > last ? AFTER : BEFORE;
    return [].concat.apply([], names.map(function (n) { return make[n](); })).filter(Boolean);
  }

  /** How long a message stays up, in milliseconds, so there's time to read it. */
  function readingTime(text) { return Math.min(9000, Math.max(5000, 2000 + String(text).length * 60)); }

  const api = { build: build, times: times, readingTime: readingTime };
  if (typeof module !== 'undefined') module.exports = Object.assign(api, { words: { HELLO, NIGHT, LATE, TIPS, PACKING, QUIET_TIP, HOME_AGAIN, STOPS, DC_FACTS } });
  else window.TripTicker = api;
})();
