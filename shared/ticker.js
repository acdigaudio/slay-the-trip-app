/*
 * What the tickers on the student and chaperone Home screens say, and when.
 * Both apps use this file, and it needs no signal. The apps only decide how it looks.
 *
 * To change the words, edit the lists below. Keep each message under 100 characters
 * (npm test checks). This repo is public: no student info, trip dates or schedule here.
 * Messages for a certain date, and Mr. DiGaudio's live line, come from the Ticker tab in the
 * Monumental Dashboard spreadsheet instead.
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

  /*
   * For long bus rides. The answer comes the next time around, and has to make sense by itself.
   * Keep these out of DC Trivia and any other quiz in the apps.
   */
  const RIDDLES = [
    ['I have cities but no houses, and rivers but no water. What am I?', 'A map! It has cities but no houses, and rivers but no water.'],
    ['The more you take, the more you leave behind. What are they?', 'Footsteps! The more you take, the more you leave behind. Check your step count tonight.'],
    ['What gets wetter the more it dries?', 'A towel! It gets wetter the more it dries.'],
    ['What can travel all over the world while staying in one corner?', 'A stamp! It travels the world in the corner of an envelope.'],
    ['What goes up but never comes down?', 'Your age! It only goes up.'],
    ['What has a neck but no head?', 'A bottle! It has a neck but no head. Is yours full of water?'],
    ['What has keys but can\'t open a single lock?', 'A piano! It has 88 keys, and none of them open a lock.'],
    ['What belongs to you, but other people use it more than you do?', 'Your name! Other people say it more than you do.'],
    ['Which building in any town has the most stories?', 'The library! It has the most stories. DC has the biggest library in the world.'],
    ['What is full of holes but still holds water?', 'A sponge! It\'s full of holes and still holds water.'],
    ['What has teeth but never bites?', 'A comb! It has teeth, but it never bites.'],
    ['What can you catch but never throw?', 'A cold! You can catch it, but you can\'t throw it. Wash your hands.']
  ];
  const CHOICES = [
    'Moon rock or Hope Diamond? You can only keep one. Discuss.',
    'Live in the White House or live at the zoo? Discuss.',
    'President for a day or astronaut for a day? You have to pick.',
    'Window seat or aisle seat? Defend your answer.',
    'Pet mammoth or pet dodo? Think about the cleanup.',
    'Your face on the $1 bill or carved into a mountain?',
    'Time travel to 1776 or to 2276? You can only bring one snack.',
    'Pizza every day or tacos every day? No switching.',
    'Fly like the Wright brothers or sail like the Pilgrims?',
    'Lunch with Abigail Adams or lunch with Ben Franklin? Who\'s funnier?',
    'Ride to DC on a horse or in a stagecoach? It takes more than a week.',
    'Sleep in a museum or sleep in the Capitol? Bring a flashlight.'
  ];
  const TRUTHS = [
    ['One is false: the Capitol dome is iron, Lincoln has 36 columns, DC is a state.', 'DC isn\'t a state. The Capitol dome really is made of iron.'],
    ['One is false: the White House has 35 bathrooms, 28 fireplaces and a roller coaster.', 'No roller coaster at the White House. It does have a bowling alley!'],
    ['One is false: in DC you can touch a Moon rock, see the Hope Diamond and climb a volcano.', 'There\'s no volcano in DC. The Moon rock is at Air and Space.'],
    ['One is false: Hanover is older than the US, so is Alexandria, and DC is older than both.', 'DC is the youngest. Hanover is from 1727, Alexandria is from 1749, and DC is from 1790.'],
    ['One is false: DC has its own flag, its own quarter and its own king.', 'DC has no king. Its quarter came out in 2009, with Duke Ellington on it.']
  ];
  // In turn: a riddle, a this or that, a riddle, two truths and a lie, and so on.
  const FUN = [];
  for (let i = 0; i < RIDDLES.length; i++) {
    FUN.push(['Riddle', RIDDLES[i][0], 'Riddle answer', RIDDLES[i][1]]);
    if (i % 2) FUN.push(['Two truths and a lie', TRUTHS[(i - 1) / 2 % TRUTHS.length][0], 'The lie was...', TRUTHS[(i - 1) / 2 % TRUTHS.length][1]]);
    else FUN.push(['This or that', CHOICES[i], 'This or that', CHOICES[i + 1]]);
  }

  const WORDLY_GOAL = 1000; // puzzles all the buses solve together

  const GAMES = { Artsy: 'Artsy Idler', Artifact: 'Artifact Investigator', Trivia: 'DC Trivia', Wordly_Easy: 'Wordly Easy', Wordly_Medium: 'Wordly Medium', Wordly_Hard: 'Wordly Hard' };

  /*
   * What plays at each time of day: [from this hour, the messages in order]. The live line always goes first.
   *   plan    what's on now and what's next
   *   fact    takes turns between the day's messages from the Ticker tab, rain or sunset, and a fact about the stop
   *   score   takes turns between "buses" and the top players
   *   buses   the top buses, the rivalries and the Bus Cup, one at a time
   *   fun     riddles, this or that, and two truths and a lie
   *   tip     becomes "fun" on the bus, or the rain chance on a wet day
   *   recap   takes turns with the moon
   * A slot with nothing to say is left out.
   */
  const DAY = [
    [0, ['late', 'plan', 'weather']],
    [4, ['hello', 'weather', 'plan', 'fact', 'tip', 'alert']],
    [10, ['plan', 'score', 'fun', 'fact', 'weather', 'alert']],
    [21, ['night', 'weather', 'recap', 'players', 'buses', 'tomorrow']]
  ];
  const QUIET = ['plan', 'fact', 'quiet', 'weather', 'alert']; // no scores, jokes or messages from the tab, apart from the live line
  const BEFORE = ['countdown', 'weather', 'fact', 'players', 'buses', 'packing'];
  const AFTER = ['home', 'today', 'weather', 'players', 'buses'];
  const RIDE = /depart|\bbus(es)?\b|travel|\bride\b/i; // on the bus until the next thing on the itinerary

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

  /** When each of a day's events starts and ends, for the Itinerary in both apps. Two that start together both last until the next one. */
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

  /** A crescent, a half moon and so on, or '' when there's none to see in the evening. Good to about a day. */
  function moonOn(date) {
    const month = 29.530588;
    const age = ((Date.parse(date + 'T01:00:00Z') + 86400000 - Date.UTC(2000, 0, 6, 18, 14)) / 86400000) % month; // at about 9 PM in DC, since a new moon
    return age < 1.5 ? '' : age < 6.4 ? 'crescent' : age < 8.4 ? 'half' : age < 13.3 ? 'nearly full' : age < 16.3 ? 'full' : '';
  }

  // What to add to the address when asking Open-Meteo for the weather in DC, for rain and sunset
  const SKY = '&daily=sunset,precipitation_probability_max&timezone=America%2FNew_York&forecast_days=1';

  /** What build needs to know about today's sky, from Open-Meteo's answer. Null if it isn't all there. */
  function skyFrom(answer) {
    const d = (answer && answer.daily) || {}, now = (answer && answer.current_weather) || {};
    const sunset = /T(\d+):(\d+)/.exec(d.sunset && d.sunset[0]);
    if (!sunset || !d.time) return null;
    return { day: d.time[0], sunset: Number(sunset[1]) + sunset[2] / 60, rain: (d.precipitation_probability_max || [])[0] || 0, cloudy: now.weathercode >= 3 };
  }

  function clockText(hour) {
    const m = Math.round(hour * 60);
    return ((Math.floor(m / 60) + 11) % 12 + 1) + ':' + String(m % 60).padStart(2, '0');
  }

  function addDays(date, n) { return new Date(Date.parse(date + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10); }

  /**
   * One line for each bus rivalry the scores allow, all of them true right now. Nobody is named for losing.
   *   o   the same as for build      step  goes up now and then, to change the game
   */
  function rivalries(o, step, lastDay) {
    const stats = o.stats || {};
    const today = stats.day === o.date ? stats.buses || [] : []; // yesterday's "today" is wrong
    const boards = {};
    (o.scores || []).forEach(function (s) { if (GAMES[s.game] && (s.buses || []).length) boards[s.game] = s.buses; });
    const mine = (String(o.bus == null ? '' : o.bus).match(/\d+/) || [''])[0];
    const isMine = function (b) { return !!mine && String(b.bus) === mine; };
    const say = function (text, label) { return { kind: 'rival', label: label || 'Bus rivalry', note: o.scoresNote || '', text: text }; };
    const count = function (n, one) { return n + ' ' + one + (n === 1 ? '' : 's'); };
    /** The one bus with the most, or null for a tie or none. */
    const top = function (list, field) {
      const most = list.slice().sort(function (a, b) { return b[field] - a[field]; });
      return most.length && most[0][field] > 0 && !(most[1] && most[1][field] === most[0][field]) ? most[0] : null;
    };
    const cup = stats.cup || { places: [], games: [] };

    const lines = {
      cup: function () {
        const list = cup.places;
        // The bus with the fewest points isn't listed, so no bus is last
        const shown = list.slice(0, Math.min(3, list.length - 1)).filter(function (b) { return b.points > 0; });
        return shown.length ? say(shown.map(function (b) { return 'Bus ' + b.bus + ' has ' + b.points; }).join(', ') + '.', 'Bus Cup') : null;
      },
      chase: function () {
        const close = ['Trivia', 'Artsy', 'Artifact'].map(function (game) {
          const list = boards[game] || [];
          let best = null;
          for (let i = 1; i < list.length; i++) {
            const gap = list[i - 1].score - list[i].score;
            const own = isMine(list[i]) || isMine(list[i - 1]);
            if (!best || (own && !best.own) || (own === best.own && gap < best.gap)) best = { game: game, gap: gap, ahead: list[i - 1], behind: list[i], own: own };
          }
          return best;
        }).filter(Boolean);
        if (!close.length) return null;
        const c = pick(close, step), name = GAMES[c.game], money = c.game === 'Artsy';
        const every = { Trivia: 'Every question', Artifact: 'Every artifact', Artsy: 'Every sale' }[c.game] + ' counts!';
        if (!c.gap) return say('Bus ' + c.ahead.bus + ' and Bus ' + c.behind.bus + ' are tied in ' + name + '. ' + every);
        if (!money && c.gap <= 3) return say(count(c.gap, 'point') + (c.gap === 1 ? ' separates' : ' separate') + ' Bus ' + c.ahead.bus + ' and Bus ' + c.behind.bus + ' in ' + name + '. ' + every);
        return say('Bus ' + c.behind.bus + ' needs ' + (money ? scoreText('Artsy', c.gap) : c.gap.toLocaleString('en-US') + ' points') + ' to catch Bus ' + c.ahead.bus + ' in ' + name + '.');
      },
      board: function () { return null; }, // the top buses in one game, from build
      turnout: function () {
        const b = today.filter(function (x) { return x.size && x.played / x.size >= 0.25; }).sort(function (x, y) { return y.played / y.size - x.played / x.size; })[0];
        if (!b) return null;
        return say(b.played === b.size ? 'All ' + b.size + ' on Bus ' + b.bus + ' have played today!'
          : b.played + ' of ' + b.size + ' on Bus ' + b.bus + ' have played today. Can they get all ' + b.size + '?');
      },
      words: function () {
        const levels = ['Wordly_Hard', 'Wordly_Medium', 'Wordly_Easy'].filter(function (g) { return boards[g]; });
        if (!levels.length) return null;
        const game = pick(levels, step), b = boards[game][0];
        return say('Bus ' + b.bus + ' solves ' + GAMES[game] + ' in ' + (Math.round(b.score * 10) / 10) + ' guesses. Can ' + (isMine(b) ? 'any' : 'your') + ' bus beat that?');
      },
      hot: function () {
        const b = top(today, 'trivia');
        return b && say('Bus ' + b.bus + ' earned ' + count(b.trivia, 'trivia point') + ' today. Nobody earned more.');
      },
      versus: function () {
        const buses = cup.places.map(function (b) { return String(b.bus); }).sort();
        const me = mine && buses.indexOf(mine) !== -1 ? mine : buses[0];
        const others = buses.filter(function (b) { return b !== me; });
        if (!others.length) return null;
        const them = pick(others, step);
        let a = 0, b = 0, near = null;
        cup.games.forEach(function (g) {
          const x = g.buses[me], y = g.buses[them];
          if (x === undefined || y === undefined) return;
          const more = g.lower ? y - x : x - y; // above 0 when "me" is ahead
          if (more > 0) a++; else if (more < 0) b++;
          const gap = Math.abs(more) / (Math.max(Math.abs(x), Math.abs(y)) || 1);
          if (!near || gap < near.gap) near = { gap: gap, name: g.game === 'Wordly' ? 'Wordly' : GAMES[g.game] };
        });
        if (!a && !b) return null;
        const pair = 'Bus ' + me + ' vs. Bus ' + them + ': ';
        if (a === b) return say(pair + 'ahead in ' + count(a, 'game') + ' each. ' + near.name + ' could break the tie.');
        return say(pair + 'Bus ' + (a > b ? me : them) + ' is ahead in ' + Math.max(a, b) + ' of ' + cup.games.length + ' games.');
      },
      kind: function () {
        const b = top(stats.buses || [], 'likes');
        return b && b.likes > 1 ? say('Bus ' + b.bus + ' has liked ' + b.likes.toLocaleString('en-US') + ' pieces of other people\'s art. Kindest bus on the trip!') : null;
      },
      goal: function () {
        const n = stats.solved || 0;
        if (!n) return null;
        const start = 'All buses together: ' + n.toLocaleString('en-US') + ' Wordly puzzles solved. ', goal = WORDLY_GOAL.toLocaleString('en-US');
        return say(start + (n >= WORDLY_GOAL ? 'We passed ' + goal + '!' : 'Can we reach ' + goal + (lastDay ? ' today?' : ' by Thursday?')), 'Whole-trip goal');
      },
      perfect: function () {
        const all = today.reduce(function (sum, b) { return sum + b.perfect; }, 0);
        const b = top(today, 'perfect');
        if (all < 2) return null;
        return say(all + ' perfect trivia scores today' + (!b ? '. Nice work!' : b.perfect === all ? ', all from Bus ' + b.bus + '!' : ', and ' + b.perfect + ' came from Bus ' + b.bus + '.'));
      }
    };
    return Object.keys(lines).map(function (k) { return k === 'board' ? 'board' : lines[k](); }).filter(Boolean);
  }

  /** Once the cup is over, the winner. */
  function champion(stats) {
    const cup = stats && stats.cup;
    if (!cup || !cup.final || !cup.places.length || !cup.places[0].points) return null;
    const won = cup.places.filter(function (b) { return b.points === cup.places[0].points; }).map(function (b) { return 'Bus ' + b.bus; });
    return { kind: 'champion', label: 'Bus Cup', text: won.length === 1 ? won[0] + ' wins the Bus Cup with ' + cup.places[0].points + ' points! What a week.' : listOf(won) + ' share the Bus Cup! What a week.' };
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
   *   stats      what the buses have done, and the Bus Cup. See busStats_ in Boards.js in slay-the-trip.
   *   lines      rows of the Ticker tab: [{ live, on: '06-08' or '', label, text, who }]. See Ticker.js in slay-the-trip.
   *   sky        today's { day: yyyy-mm-dd, sunset: 20.5, rain: 70, cloudy } or null
   *   alerts     for chaperones: [{ day, park, text }]
   *   turn       goes up by one each time around, to change the fact and the game. Start with firstTurn().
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
    const latest = today.filter(function (e) { return e.start <= o.hour; }).pop();
    const riding = !!latest && RIDE.test(latest.item);
    const half = Math.floor(turn / 2), odd = turn % 2 === 1;

    // The day's messages. A demo day shows that day's.
    const factDay = (o.tripStart && onTrip ? addDays(o.tripStart, day) : o.date).slice(5);
    const lines = (o.lines || []).filter(function (l) { return !l.who || l.who === o.audience; });
    const live = lines.filter(function (l) { return l.live; }).map(function (l) { return { kind: 'live', label: l.label, text: l.text }; });
    const dated = lines.filter(function (l) { return !l.live && (l.on ? l.on === factDay : onTrip); }).map(function (l) { return { kind: 'today', label: l.label, text: l.text }; });
    const sky = o.sky && o.sky.day === o.date ? o.sky : {};
    const rain = sky.rain >= 50 && o.hour >= 4 && o.hour < 18 ? { kind: 'rain', text: Math.round(sky.rain) + '% chance of rain today. Poncho time!' } : null;
    const sunset = sky.sunset && o.hour >= 15 && o.hour < sky.sunset ? { kind: 'sunset', text: 'Sunset is at ' + clockText(sky.sunset) + ' tonight.' } : null;
    function moon() {
      const shape = o.hour >= 20.5 && o.hour < 23 && !sky.cloudy ? moonOn(o.date) : '';
      return shape ? { kind: 'moon', text: 'There\'s a ' + shape + ' moon tonight. Can you find it' + (day === last ? '?' : ' over the monuments?') } : null;
    }
    function fun() {
      const f = pick(FUN, half);
      return { kind: 'fun', label: f[odd ? 2 : 0], text: f[odd ? 3 : 1] };
    }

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
      const extra = quiet ? [] : dated.concat(rain || [], sunset || [], onTrip && moon() || []);
      if (!extra.length) return pick(pool, turn);
      return odd ? pick(pool, half) : pick(extra, half);
    }
    function scoresFrom(kind, step) {
      const list = scores.filter(function (s) { return GAMES[s.game] && s[kind] && s[kind].length; });
      if (!list.length) return null;
      const s = pick(list, step);
      const title = GAMES[s.game] + (kind === 'buses' ? ' bus leaders' : ' leaders');
      return {
        kind: kind, game: s.game, label: title, note: o.scoresNote || '',
        places: s[kind].slice(0, 3).map(function (x) {
          return kind === 'buses' ? { name: 'Bus ' + x.bus, score: scoreText(s.game, x.score) } : { name: x, score: '' };
        })
      };
    }
    /** The champion, or one of the rivalries. The top buses in one game take a turn too. */
    function busNews() {
      const won = champion(o.stats);
      if (won) return won;
      const step = Math.floor(half / 10); // there are 10 kinds, so the game changes once they've all had a turn
      const list = rivalries(o, step, day === last).map(function (x) { return x === 'board' ? scoresFrom('buses', step) : x; }).filter(Boolean);
      return list.length ? pick(list, half) : null;
    }

    const make = {
      weather: function () { return { kind: 'weather' }; },
      hello: function () { return { kind: 'hello', text: pick(HELLO[o.audience], day) }; },
      night: function () { return { kind: 'night', text: day === last ? NIGHT[o.audience][3] : pick(NIGHT[o.audience], day) }; },
      late: function () { return { kind: 'night', text: LATE[o.audience] }; },
      tip: function () { return rain && !odd ? rain : riding ? fun() : { kind: 'tip', text: pick(TIPS[o.audience], turn) }; },
      fun: fun,
      today: function () { return dated.length ? pick(dated, turn) : null; },
      alert: function () {
        const list = o.audience === 'chaperone' ? (o.alerts || []).filter(function (a) { return a.day === o.date; }) : [];
        const a = list.length ? pick(list, turn) : null;
        return a && { kind: 'alert', label: a.park, text: a.text };
      },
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
        const names = stopNames(done), sky = odd && moon();
        if (sky) return sky;
        return names.length ? { kind: 'recap', label: 'Today', text: 'We visited ' + listOf(names) + '.' } : null;
      },
      tomorrow: function () {
        const list = day < last ? schedule(events, day + 1, o.bus) : [];
        if (!list.length) return null;
        const names = stopNames(list).slice(0, 3);
        return { kind: 'tomorrow', label: 'Tomorrow', text: list[0].time + ', ' + list[0].item + '.' + (names.length ? ' Then ' + listOf(names) + '.' : '') };
      },
      fact: factFrom,
      players: function () { return scoresFrom('players', half); },
      buses: busNews,
      score: function () { return odd ? scoresFrom('players', half) || busNews() : busNews() || scoresFrom('players', half); }
    };

    let names;
    if (quiet) names = QUIET;
    else if (onTrip) names = DAY.filter(function (d) { return o.hour >= d[0]; }).pop()[1];
    else names = day > last ? AFTER : BEFORE;
    return live.concat.apply(live, names.map(function (n) { return make[n](); })).filter(Boolean);
  }

  /** Where to start counting turns: a different place each time the app opens, and never on an answer. ms: the time now. */
  function firstTurn(ms) { return 2 * (Math.floor(ms / 60000) % 5040); }

  /** How long a message stays up, in milliseconds, so there's time to read it. */
  function readingTime(text) { return Math.min(9000, Math.max(5000, 2000 + String(text).length * 60)); }

  const api = { build: build, times: times, readingTime: readingTime, firstTurn: firstTurn, SKY: SKY, skyFrom: skyFrom };
  if (typeof module !== 'undefined') module.exports = Object.assign(api, { words: { HELLO, NIGHT, LATE, TIPS, PACKING, QUIET_TIP, HOME_AGAIN, STOPS, DC_FACTS, RIDDLES, CHOICES, TRUTHS } });
  else window.TripTicker = api;
})();
