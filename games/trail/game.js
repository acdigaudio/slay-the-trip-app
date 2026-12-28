/* The DC Trail. Its scores are kept by HMS2DC/Code.js in the slay-the-trip repo. */
// ============================================================
// CONFIG / CONTENT POOLS
// ============================================================
const BASE_BUDGET = 50.00;
const BONUS_PER_TRIP = 10.00;
const BONUS_CAP = 50.00;
const LEG_DISTANCE = 480; // miles, one-way Hanover <-> DC (slowed down from 430 for a longer trip)
const DC_TIME_BUDGET = 9.0; // hours in the touring day
const MIN_SITES_REQUIRED = 3;
const POWER_BANK_CHARGES = 3; // charges granted per power bank purchased
const EXHAUSTION_THRESHOLD = 30; // energy % below which site visits feel less rewarding
const EXHAUSTION_MULTIPLIER = 0.6;
const TRIFECTA_BONUS = 12; // bonus morale for visiting 3 sites of the same category
const SAVE_KEY_PREFIX = 'dcTrailSave_'; // localStorage key prefix for the trip in progress

// Single source of truth for store pricing/description — both the Hawk's
// Nest (home) and the DC Supply Stand (tourist markup) render from this,
// so a price change or a mismatched onclick/label typo can't happen.
const STORE_ITEMS = [
  {
    type: 'power',
    homeLabel: 'Extra Power Bank', homeCost: 15, homeDesc: POWER_BANK_CHARGES + ' charges. Saves your phone during battery crises.',
    dcLabel: 'Power Bank', dcCost: 22, dcDesc: POWER_BANK_CHARGES + ' charges.'
  },
  {
    type: 'snacks',
    homeLabel: 'Family Size Doritos', homeCost: 5, homeDesc: '+16 oz of snacks.',
    dcLabel: 'Snack Pack', dcCost: 8, dcDesc: '+16 oz of snacks.'
  },
  {
    type: 'morale',
    homeLabel: 'Noise Canceling Earbuds', homeCost: 20, homeDesc: '+20% Morale buffer.',
    dcLabel: 'Earbuds', dcCost: 28, dcDesc: '+20% Morale buffer.'
  }
];

const PACE_SETTINGS = {
  cautious: { label: 'Cautious', milesMin: 8,  milesMax: 18, moraleDrain: 1 },
  steady:   { label: 'Steady',   milesMin: 14, milesMax: 30, moraleDrain: 3 },
  reckless: { label: 'Reckless', milesMin: 22, milesMax: 42, moraleDrain: 6 }
};

// This repo is public, so teachers' names come from the game's script: TEACHERS in HMS2DC/Code.js.
let teachers = {};
function withNames(text) {
  return text.replace(/\{(\w+)\}/g, function (all, who) { return teachers[who] || 'A teacher'; });
}

const DRIVE_EVENTS = [
  { text: "\uD83D\uDEA8 Traffic jam ahead. Lose morale.", morale: -10 },
  { text: "\uD83C\uDFB5 Someone brought a Bluetooth speaker. Vibes are good.", morale: 5 },
  { text: "You spot a Chick-fil-A from the highway... the bus doesn't stop.", morale: -5 },
  { text: "{trivia} starts a trivia game over the mic.", morale: 8 },
  { text: "Pothole! Your snacks go flying.", morale: -3, snacks: -8 },
  { text: "A sing-along breaks out in the back of the bus.", morale: 10 },
  { text: "The bus AC is struggling. It's getting warm.", morale: -12 },
  { text: "Someone in row 12 is getting carsick.", morale: -6 },
  { text: "Perfect playlist shuffle. No skips.", morale: 6 },
  { text: "You found a stray $5 bill in the seat pocket.", morale: 0, budget: 5 },
  { text: "You found a crumpled $10 bill wedged under the seat.", morale: 0, budget: 10 },
  { text: "Your favorite aunt Venmos you $20!", morale: 6, budget: 20 },
  { text: "Your buddy breaks out a Switch & 2 controllers!.", morale: 10},
  { text: "{leader} puts on a movie. It's cheesy, but entertaining.", morale: 4, snacks: -1 },
  { text: "Rest stop! Everyone piles off for the bathroom.", morale: 4 },
  { text: "Group nap time. Peaceful.", morale: 5 },
  { text: "Someone's playing music without headphones again.", morale: -6 },
  { text: "You cross a state line. Mild excitement.", morale: 2 },
  { text: "Someone starts a rumor the rest stop has a Shake Shack. It does not.", morale: -4 },
  { text: "You win the \"guess how many miles left\" game {miles} started.", morale: 6 },
  { text: "The bus radio catches a song everyone somehow knows the words to.", morale: 7 },
  { text: "You switch seats and catch a really pretty sunset out the window.", morale: 5 },
  { text: "Someone's gum ends up on the seat. Not yours. Still gross.", morale: -4 },
  { text: "{mints} hands out mints. Small victories.", morale: 3, snacks: 1 },
  { text: "Someone's AirPod rolls under three rows of seats. A full rescue mission begins.", morale: 3 },
  { text: "A twenty-minute debate breaks out over whether a hot dog counts as a sandwich. No one wins.", morale: 4 },
  { text: "Your seatmate falls asleep on your shoulder. Kind of sweet, kind of a dead arm.", morale: 4 },
  { text: "Someone dares their friend to mix three snacks into one bite. They immediately regret it.", morale: 5, snacks: -2 },
  { text: "An impression contest of the chaperones breaks out. Risky, but everyone's dying laughing.", morale: 7 },
  { text: "A slow clap sweeps the bus when you finally pass the truck you've been stuck behind for ten minutes.", morale: 6 },
  { text: "Someone's phone autocorrects something embarrassing into the group chat. The bus erupts.", morale: -3 },
  { text: "Your friend insists they can name every state you've passed so far. They cannot.", morale: 2 },
  { text: "A staring contest starts two rows back. It gets weirdly intense.", morale: 3 },
  { text: "Someone's little-sibling energy kicks in and they will not stop narrating the trip out loud.", morale: -4 },
  { text: "You get the exact right window seat at the exact right time. Life is good.", morale: 4 },
  { text: "A rogue chip crumb becomes a whole group project to locate.", morale: -2 },
  { text: "Someone starts ranking every rest stop bathroom you've hit so far. Surprisingly passionate debate.", morale: 2 },
  { text: "The bus driver announces \"one more rest stop\" for the third time. Collective groan.", morale: -3 }
];

const BATTERY_CRISIS_SAVED = [
  "Your phone hits 1% battery... but you plug into a power bank just in time.",
  "Low battery warning! A power bank charge saves your phone (and your sanity).",
  "Your screen flickers, about to die, but the power bank kicks in.",
  "1% battery, full panic, then the power bank saves the group chat update mid-scroll.",
  "Your phone buzzes the battery warning at the worst possible moment. The power bank comes through."
];
const BATTERY_CRISIS_DIED = [
  "Your phone dies completely. No power bank, no music, no updates. Rough.",
  "Dead phone, dead vibes. You stare at the seatback pocket for a while.",
  "Your phone shuts off mid-text. You have zero backup charge. Misery.",
  "Your phone dies mid-selfie. The photo never gets taken. A tragedy.",
  "No power bank, no charge, no updates. You are now living in the actual past."
];
const HUNGER_CRISIS_SAVED = [
  "Your stomach growls loud enough for the row to hear. Snacks save the day.",
  "Hangry alert! You dig into your snack stash just in time.",
  "You're starving, but luckily you packed enough snacks to fix it.",
  "Hangry level: critical. Snacks deployed. Crisis averted.",
  "Your stomach starts speaking in tongues. A snack fixes it just in time."
];
const HUNGER_CRISIS_DIED = [
  "You're starving and completely out of snacks. Someone's chips smell like torture.",
  "No snacks left. Your stomach is staging a full protest.",
  "You're hangry with nothing to eat. This bus ride just got longer.",
  "Zero snacks, zero mercy. Your stomach files a formal complaint.",
  "You're so hungry you start reading the vending machine snack labels like a menu."
];

const DC_SITE_POOL = [
  { id: 'capitol', name: "U.S. Capitol", time: 1.5, moraleRange: [10, 15], souvenirChance: 0.15, category: 'historic',
    text: "You tour the Capitol rotunda and crane your neck at the dome." },
  { id: 'whouse', name: "The White House", time: 1, moraleRange: [8, 12], souvenirChance: 0.15, category: 'historic',
    text: "You manage to get a decent group shot in front of the White House." },
  { id: 'scourt', name: "Supreme Court Building", time: 1, moraleRange: [7, 11], souvenirChance: 0.15, category: 'historic',
    text: "The highest court in the land (except for the basketball court on the 5th floor)." },
  { id: 'airspace', name: "Air & Space Museum", time: 2, moraleRange: [15, 20], souvenirChance: 0.4, category: 'museum',
    text: "Real rockets. Real moon rocks. Worth the hype." },
  { id: 'natural', name: "Natural History Museum", time: 1.5, moraleRange: [10, 15], souvenirChance: 0.4, category: 'museum',
    text: "The Hope Diamond and a very large stuffed elephant." },
  { id: 'amhistory', name: "American History Museum", time: 1.5, moraleRange: [10, 18], souvenirChance: 0.4, category: 'museum',
    text: "You see the actual Star-Spangled Banner flag." },
  { id: 'aahistory', name: "African American History Museum", time: 2, moraleRange: [15, 20], souvenirChance: 0.2, category: 'museum', text: "A powerful, moving walk through the exhibits." },
  { id: 'portrait', name: "National Portrait Gallery", time: 1.5, moraleRange: [12, 18], souvenirChance: 0.2, category: 'museum',
    text: "The Hall of Presidents is amazing, you're left in awe." },        
  { id: 'amindian', name: "American Indian Museum", time: 1.5, moraleRange: [10, 15], souvenirChance: 0.2, category: 'museum',
    text: "The building's curved architecture alone is worth the stop." },
  { id: 'wamonument', name: "Washington Monument", time: 1, moraleRange: [8, 12], souvenirChance: 0.1, category: 'memorial',
    text: "You crane your neck all the way up. It's really tall." },
  { id: 'lincoln', name: "Lincoln Memorial", time: 1, moraleRange: [10, 15], souvenirChance: 0.1, category: 'memorial',
    text: "You climb the steps and stand where MLK once spoke." },
  { id: 'jefferson', name: "Jefferson Memorial", time: 1, moraleRange: [8, 12], souvenirChance: 0.1, category: 'memorial',
    text: "The Tidal Basin view here is unbeatable." },
  { id: 'fdr', name: "FDR Memorial", time: 1, moraleRange: [8, 12], souvenirChance: 0.1, category: 'memorial',
    text: "A sprawling, quiet memorial split into four rooms." },
  { id: 'mlk', name: "MLK Memorial", time: 1, moraleRange: [10, 15], souvenirChance: 0.1, category: 'memorial',
    text: "The Stone of Hope towers over the Tidal Basin." },
  { id: 'vietnam', name: "Vietnam Veterans Memorial", time: 0.75, moraleRange: [5, 10], souvenirChance: 0.05, category: 'memorial',
    text: "The wall of names goes quiet and reflective fast." },
  { id: 'korea', name: "Korean War Memorial", time: 0.75, moraleRange: [5, 10], souvenirChance: 0.05, category: 'memorial',
    text: "The statues in the fog look eerily real." },
  { id: 'wwii', name: "WWII Memorial", time: 1, moraleRange: [10, 15], souvenirChance: 0.1, category: 'memorial',
    text: "Fountains, pillars, one for every state and territory." },
  { id: 'pentagon911', name: "Pentagon 9/11 Memorial", time: 1, moraleRange: [8, 12], souvenirChance: 0.05, category: 'memorial',
    text: "A quiet bench-lined memorial. Everyone gets a little more serious here." },
  { id: 'fords', name: "Ford's Theatre", time: 1.5, moraleRange: [12, 18], souvenirChance: 0.2, category: 'historic',
    text: "You stand where history changed in an instant." },
  { id: 'archives', name: "National Archives", time: 1, moraleRange: [9, 14], souvenirChance: 0.15, category: 'historic',
    text: "You see the actual Declaration of Independence, faded ink and all." },
  { id: 'loc', name: "Library of Congress", time: 1, moraleRange: [8, 13], souvenirChance: 0.15, category: 'historic',
    text: "The Main Reading Room ceiling alone is worth craning your neck for." },
  { id: 'arlington', name: "Arlington National Cemetery", time: 1.5, moraleRange: [10, 16], souvenirChance: 0.05, category: 'historic',
    text: "You watch the Changing of the Guard in complete silence. Even the loudest kid in your group goes quiet." },
  { id: 'spymuseum', name: "International Spy Museum", time: 2, moraleRange: [15, 22], souvenirChance: 0.35, category: 'museum',
    budgetCost: 10, text: "You crack codes, crawl through an air duct replica, and briefly consider a career change." },
  { id: 'postal', name: "National Postal Museum", time: 1, moraleRange: [6, 10], souvenirChance: 0.15, category: 'museum',
    text: "Weirdly one of the most underrated stops on the whole trip." },
  { id: 'zoo', name: "National Zoo", time: 1.5, moraleRange: [12, 18], souvenirChance: 0.2, category: 'fun',
    text: "The pandas alone were worth the walk." },
  { id: 'paddleboats', name: "Tidal Basin Paddle Boats", time: 1, moraleRange: [10, 16], souvenirChance: 0.05, category: 'fun',
    budgetCost: 6, text: "You paddle in a wobbly circle near the Jefferson Memorial and call it a workout." },
  { id: 'cupcakes', name: "Georgetown Cupcake Stop", time: 0.75, moraleRange: [8, 14], souvenirChance: 0.3, category: 'fun',
    budgetCost: 5, text: "The line is long. The cupcake is, somehow, worth it." }
];

const DC_SPECIAL_SITES = [
  { id: 'mtvernon', name: "Mt. Vernon (detour)", time: 2.5, moraleRange: [15, 20], souvenirChance: 0.2, category: 'historic',
    budgetCost: 8, text: "The bus detours out to Washington's estate. Worth it." },
  { id: 'davebuster', name: "Dave & Busters", time: 2, moraleRange: [20, 30], souvenirChance: 0.6, category: 'fun',
    budgetCost: 10, nightOnly: true, text: "Dinner and games with all your friends." },
  { id: 'dance', name: "Dinner Dance", time: 2, moraleRange: [20, 35], souvenirChance: 0.2, category: 'fun',
    budgetCost: 8, nightOnly: true, text: "A night of great food, music, and friends." },                       
  { id: 'ghosttour', name: "Old Town Alexandria Ghost Tour", time: 1.5, moraleRange: [15, 25], souvenirChance: 0.15, category: 'fun',
    budgetCost: 10, nightOnly: true,
    text: "Lanterns, cobblestones, ghouls, and a guide who really commits to the bit." }
];

const DC_EVENTS = [
  { text: "You spot a rival school's field trip group. Mildly annoying.", morale: -3 },
  { text: "A street vendor hands out a free pretzel sample.", morale: 5 },
  { text: "You get briefly separated from the group before finding them again.", morale: -4 },
  { text: "A park ranger gives an unexpectedly interesting mini-lecture.", morale: 6 },
  { text: "It starts drizzling. Everyone huddles under a tree for a minute.", morale: -5 },
  { text: "You find the perfect photo spot.", morale: 4 },
  { text: "Your group starts a chant. Kind of embarrassing, kind of fun.", morale: 4 },
  { text: "You drop a few dollars on a gift shop impulse buy.", morale: -2, budget: -5 },
  { text: "You cave and grab a hot dog from a street cart.", morale: 3, budget: -4 },
  { text: "You buy a commemorative pin because it's just really cool.", morale: 2, budget: -3 },
  { text: "A friendly local points you toward a shortcut.", morale: 3 },
  { text: "The Mall is packed today. Lots of weaving through crowds.", morale: -3 },
  { text: "Someone swears they just saw a celebrity. It was not a celebrity.", morale: 3 },
  { text: "Your friend's brand-new sneakers meet the one puddle on the entire sidewalk.", morale: -3 },
  { text: "You accidentally photobomb a stranger's wedding photos for a solid ten seconds.", morale: 4 },
  { text: "A pigeon makes a bold move for someone's snack. Snack wins, barely.", morale: 2 },
  { text: "Your group finally gets the perfect angle for a group photo. Everyone agrees. A rare event.", morale: 5 },
  { text: "A tour guide asks a trivia question and someone in your group actually knows the answer.", morale: 6 },
  { text: "Your feet start talking to you in ways they've never talked to you before.", morale: -4 },
  { text: "Someone starts narrating the walk like a nature documentary. It does not stop for ten minutes.", morale: 4 },
  { text: "You get separated at a crosswalk for four genuinely terrifying seconds before spotting the group.", morale: -3 },
  { text: "A street musician's cover song becomes your trip's unofficial theme song.", morale: 5 }
];

const DEATH_MESSAGES = {
  drive: [
    "Your phone died. You spent the next 200 miles staring at the seatback pocket.",
    "{leader} confiscated your phone for the rest of the ride.",
    "You lost the aisle seat argument. Morale never recovered.",
    "The bus bathroom was... an experience. Morale: gone."
  ],
  dc: [
    "You got separated from your group at the gift shop and missed the meetup time.",
    "Your feet gave out somewhere between the Capitol and the Air & Space Museum.",
    "You spent your whole budget on the gift shop before lunch. Regret sets in.",
    "You fell asleep on a bench during the walking tour and got left behind (briefly)."
  ]
};

// Contextual tips shown on the game-over screen alongside the flavor
// message. These are general strategy hints, not root-cause diagnosis
// of the specific run — keeps this simple while still being useful.
const DEATH_TIPS = {
  drive: [
    "Tip: stock up on snacks and a power bank before boarding — crises hit hardest when you're empty-handed.",
    "Tip: Cautious pace drains less morale per mile if a run is going badly.",
    "Tip: \"Eat Snack\" refills morale once per stretch of driving — use it before you're desperate, not after."
  ],
  dc: [
    "Tip: \"Rest on a Bench\" restores energy and morale once between site visits — don't save it for later.",
    "Tip: Quick Visits cost about half the time and half the morale of a Full Visit — good for padding your site count late in the day.",
    "Tip: below 30% energy, every site visit is worth less morale. Rest before you're running on empty."
  ]
};

// ============================================================
// GAME STATE
// ============================================================
let gameState = {
  phase: 'store',
  budget: BASE_BUDGET,
  snacks: 0,
  batteryCharge: 0,
  morale: 100,
  souvenirs: 0,
  sitesVisited: [],
  offeredSites: [],
  touringTimeRemaining: DC_TIME_BUDGET,
  energy: 100,
  categoryVisits: {},
  trifectaAwarded: {},
  distanceLeg: 0,
  roundTripsCompleted: 0,
  runStartMs: null,
  pace: 'steady',
  driveRestAvailable: true,
  dcRestAvailable: true,
  tripLogHtml: '',
  dcLogHtml: ''
};

// ============================================================
// INIT
// ============================================================
renderStoreItems('store-items-home', 'message-board', 'home', true);
renderStoreItems('store-items-dc', 'dc-message-board', 'dc', false);
if (restorePersistedState()) resumeFromSavedState();
updateUI();

const isOnTheRoad = function () { return ['leg1', 'dc', 'leg3'].indexOf(gameState.phase) !== -1; };

Play.start({
  ready(data, recent) {
    teachers = data.teachers || {};
    document.getElementById('store-leader').textContent = teachers.leader || 'the teacher';
    // Trips this phone finished may not be on the sheet yet.
    const trips = recent.filter(function (i) { return i.fn === 'save' && i.args.run.completed; })
      .map(function (i) { return i.args.run.roundTripNum; });
    gameState.roundTripsCompleted = Math.max(gameState.roundTripsCompleted, data.trips || 0, ...trips);
    // Only an untouched budget gets the bonus: a player may already be shopping or on the road.
    if (gameState.phase === 'store' && !hasShopped()) applyNewGamePlusBonus();
    updateUI();
    renderTicker(data.board);
  },
  screen() {
    return {
      record: gameState.roundTripsCompleted ? [['Round trips finished', gameState.roundTripsCompleted]] : [],
      buttons: [
        { text: isOnTheRoad() ? 'Keep going' : 'Start a trip', go: function () { newRunIfOver(); Play.hide(); } },
        { text: 'Hall of Fame', plain: true, go: function () { newRunIfOver(); if (isOnTheRoad()) hideTrip(); showLeaderboard(); Play.hide(); } }
      ]
    };
  }
});

function hasShopped() { return gameState.snacks > 0 || gameState.batteryCharge > 0 || gameState.morale > 100; }

// After "Done" on the last screen of a trip, the next one starts at the store.
function newRunIfOver() {
  if (gameState.phase === 'gameover') resetClean();
  if (gameState.phase === 'arrival') startNewGamePlus();
}

function hideTrip() {
  document.getElementById('screen-drive').classList.add('hidden');
  document.getElementById('screen-dc').classList.add('hidden');
}

function applyNewGamePlusBonus() {
  const bonus = Math.min(gameState.roundTripsCompleted * BONUS_PER_TRIP, BONUS_CAP);
  gameState.budget = BASE_BUDGET + bonus;
  const ngLine = document.getElementById('ng-plus-line');
  if (gameState.roundTripsCompleted > 0) {
    ngLine.innerHTML = 'Round Trip #' + (gameState.roundTripsCompleted + 1) +
      ' &mdash; <span class="ng-badge">New Game+ Bonus: +$' + bonus.toFixed(2) + '</span>';
  } else {
    ngLine.innerText = '';
  }
}

// ============================================================
// AUTOSAVE / RESUME
// Guards against a lost run if the player closes the game or a phone kills
// the page mid-trip. Only active-run phases
// are persisted — completed/failed runs are already submitted to the
// sheet, so there's nothing useful to resume into.
// ============================================================
function persistState() {
  try {
    localStorage.setItem(SAVE_KEY_PREFIX + Play.key, JSON.stringify({ v: 1, state: gameState }));
  } catch (e) {
    // localStorage unavailable/full — fail silently, gameplay continues normally
  }
}

function clearPersistedState() {
  try {
    localStorage.removeItem(SAVE_KEY_PREFIX + Play.key);
  } catch (e) {}
}

function restorePersistedState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY_PREFIX + Play.key);
    if (!raw) return false;
    const saved = JSON.parse(raw);
    if (!saved || saved.v !== 1 || !saved.state) return false;
    if (['leg1', 'dc', 'leg3'].indexOf(saved.state.phase) === -1) return false;
    gameState = saved.state;
    return true;
  } catch (e) {
    return false;
  }
}

function resumeFromSavedState() {
  document.getElementById('screen-store').classList.add('hidden');
  setHeaderVisible(false);

  if (gameState.phase === 'leg1' || gameState.phase === 'leg3') {
    document.getElementById('screen-drive').classList.remove('hidden');
    document.getElementById('drive-distance-label').innerHTML =
      (gameState.phase === 'leg1' ? 'Distance to DC: ' : 'Distance to Hanover: ') +
      '<span id="distance-display">' + Math.max(0, LEG_DISTANCE - gameState.distanceLeg) + '</span> miles';
    document.getElementById('trail-log').innerHTML = gameState.tripLogHtml || '';
    setPace(gameState.pace || 'steady');
    setBusDirection(gameState.phase === 'leg3' ? 'left' : 'right');
    updateRestButtonStates();
  } else if (gameState.phase === 'dc') {
    document.getElementById('screen-dc').classList.remove('hidden');
    document.getElementById('dc-log').innerHTML = gameState.dcLogHtml || '';
    renderSiteList();
    document.getElementById('board-home-btn').disabled = gameState.sitesVisited.length < MIN_SITES_REQUIRED;
    updateRestButtonStates();
  }
}

// ============================================================
// STORE / PREP
// ============================================================
// Renders one store's item list from STORE_ITEMS. variant picks which
// label/cost/description fields to use ('home' or 'dc'); numbered adds
// the "1. 2. 3." prefix the Hawk's Nest store originally had.
function renderStoreItems(containerId, messageBoardId, variant, numbered) {
  const container = document.getElementById(containerId);
  container.innerHTML = '';

  STORE_ITEMS.forEach(function (item, i) {
    const label = variant === 'dc' ? item.dcLabel : item.homeLabel;
    const cost = variant === 'dc' ? item.dcCost : item.homeCost;
    const desc = variant === 'dc' ? item.dcDesc : item.homeDesc;
    const prefix = numbered ? (i + 1) + '. ' : '';

    const row = document.createElement('div');
    row.className = 'store-item';

    const span = document.createElement('span');
    span.innerText = prefix + label + ' ($' + cost.toFixed(2) + ') - ' + desc;
    row.appendChild(span);

    const btn = document.createElement('button');
    btn.innerText = 'Buy';
    btn.onclick = function () { buyItem(item.type, cost, messageBoardId); };
    row.appendChild(btn);

    container.appendChild(row);
  });
}

function buyItem(itemType, cost, messageBoardId) {
  const messageBoard = document.getElementById(messageBoardId || 'message-board');

  if (gameState.budget >= cost) {
    gameState.budget -= cost;

    if (itemType === 'power') {
      gameState.batteryCharge += POWER_BANK_CHARGES;
      messageBoard.innerText = "Power bank acquired (+" + POWER_BANK_CHARGES + " charges). Battery anxiety reduced.";
    } else if (itemType === 'snacks') {
      gameState.snacks += 16;
      messageBoard.innerText = "Snacks acquired. The red dust will get everywhere.";
    } else if (itemType === 'morale') {
      gameState.morale += 20;
      messageBoard.innerText = "Earbuds acquired. The back of the bus sounds much quieter.";
    }

    updateUI();
    // Budget just changed — re-render the DC site list so Quick/Full Visit
    // buttons reflect what the student can actually still afford. Cheap
    // to call even outside the DC phase (offeredSites is just empty then).
    renderSiteList();
    persistState();
  } else {
    messageBoard.innerText = "Not enough cash! You're broke!";
  }
}

function boardBus() {
  if (gameState.snacks === 0) {
    document.getElementById('message-board').innerText = "Are you crazy?! You can't survive 8 hours without snacks!";
    return;
  }

  if (!Play.isOpen()) { Play.home(); return; } // paused, or the trip ended, since the last trip

  gameState.phase = 'leg1';
  gameState.distanceLeg = 0;
  gameState.runStartMs = Date.now();
  gameState.driveRestAvailable = true;

  document.getElementById('message-board').innerText = "";
  document.getElementById('screen-store').classList.add('hidden');
  document.getElementById('screen-drive').classList.remove('hidden');
  document.getElementById('drive-distance-label').innerHTML =
    'Distance to DC: <span id="distance-display">' + LEG_DISTANCE + '</span> miles';
  clearLog('trail-log');
  setPace('steady');
  setBusDirection('right');
  setHeaderVisible(false);
  updateRestButtonStates();
  updateUI();
  logTo('trail-log', "The bus lurches forward. You wave goodbye to Hanover.");
  persistState();
}

// ============================================================
// LEG 1 & LEG 3: DRIVING
// ============================================================
function continueJourney() {
  pulseExhaust();
  const pace = PACE_SETTINGS[gameState.pace] || PACE_SETTINGS.steady;
  const milesTraveled = Math.floor(Math.random() * (pace.milesMax - pace.milesMin + 1)) + pace.milesMin;
  gameState.distanceLeg += milesTraveled;
  const milesLeft = LEG_DISTANCE - gameState.distanceLeg;

  gameState.morale -= pace.moraleDrain;

  // Driving forward always frees up a fresh rest — closes off spamming
  // "Eat Snack" without ever actually progressing the trip.
  gameState.driveRestAvailable = true;
  updateRestButtonStates();

  document.getElementById('distance-display').innerText = Math.max(0, milesLeft);
  updateUI();

  if (checkForGameOver('drive')) return;

  if (milesLeft <= 0) {
    if (gameState.phase === 'leg1') {
      arriveInDC();
    } else {
      arriveHome();
    }
    return;
  }

  const eventText = resolveDriveEvent();
  logTo('trail-log', eventText);
  updateUI();
  persistState();
  checkForGameOver('drive');
}

// Rolls one event per turn: a battery crisis, a hunger crisis, or a flavor event.
// Crises are resource-gated — power banks / snacks change the outcome.
function resolveDriveEvent() {
  const roll = Math.random();
  if (roll < 0.18) {
    return resolveBatteryCrisis();
  } else if (roll < 0.34) {
    return resolveHungerCrisis();
  }
  const event = DRIVE_EVENTS[Math.floor(Math.random() * DRIVE_EVENTS.length)];
  applyEventEffects(event);
  return withNames(event.text);
}

// Shared by any event pool that uses the morale/snacks/budget shape
// (DRIVE_EVENTS, DC_EVENTS). Crisis resolvers touch different fields
// (battery charge) and stay separate.
function applyEventEffects(event) {
  if (event.morale) gameState.morale += event.morale;
  if (event.snacks) gameState.snacks = Math.max(0, gameState.snacks + event.snacks);
  if (event.budget) gameState.budget += event.budget;
}

function resolveBatteryCrisis() {
  if (gameState.batteryCharge > 0) {
    gameState.batteryCharge -= 1;
    gameState.morale += 3;
    return pickRandom(BATTERY_CRISIS_SAVED);
  }
  gameState.morale -= 18;
  return pickRandom(BATTERY_CRISIS_DIED);
}

function resolveHungerCrisis() {
  if (gameState.snacks >= 4) {
    gameState.snacks -= 4;
    gameState.morale += 2;
    return pickRandom(HUNGER_CRISIS_SAVED);
  }
  gameState.morale -= 12;
  return pickRandom(HUNGER_CRISIS_DIED);
}

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function setPace(paceKey) {
  if (!PACE_SETTINGS[paceKey]) return;
  gameState.pace = paceKey;

  const display = document.getElementById('pace-display');
  if (display) display.innerText = PACE_SETTINGS[paceKey].label;

  ['cautious', 'steady', 'reckless'].forEach(function (key) {
    const btn = document.getElementById('pace-btn-' + key);
    if (btn) btn.classList.toggle('pace-active', key === paceKey);
  });
}

function setBusDirection(direction) {
  const wrap = document.getElementById('bus-flip-wrap');
  const road = document.getElementById('road');
  if (wrap) wrap.classList.toggle('facing-left', direction === 'left');
  if (road) road.classList.toggle('reverse-scroll', direction === 'left');
}

function pulseExhaust() {
  const puff = document.getElementById('exhaust-puff');
  if (!puff) return;
  puff.classList.remove('puff-active');
  void puff.offsetWidth; // force reflow so the animation can restart
  puff.classList.add('puff-active');
}

// Toggles the "Eat Snack" / "Rest on a Bench" buttons based on whether
// a rest is currently available, so students can see at a glance that
// resting again requires making progress first.
function updateRestButtonStates() {
  const eatBtn = document.getElementById('eat-snack-btn');
  if (eatBtn) eatBtn.disabled = !gameState.driveRestAvailable;

  const dcRestBtn = document.getElementById('dc-rest-btn');
  if (dcRestBtn) dcRestBtn.disabled = !gameState.dcRestAvailable;
}

function restStop() {
  if (!gameState.driveRestAvailable) {
    logTo('trail-log', "You already took a break. Keep driving before you rest again.");
    updateUI();
    return;
  }

  if (gameState.snacks >= 8) {
    gameState.snacks -= 8;
    gameState.morale += 15;
    logTo('trail-log', "You ate some snacks. Morale improved.");
  } else {
    logTo('trail-log', "You are out of snacks! Panic sets in.");
    gameState.morale -= 10;
  }

  gameState.driveRestAvailable = false;
  updateRestButtonStates();
  updateUI();
  persistState();
  checkForGameOver('drive');
}

// ============================================================
// LEG 2: DC TOURING
// ============================================================
function arriveInDC() {
  gameState.phase = 'dc';
  gameState.sitesVisited = [];
  gameState.touringTimeRemaining = DC_TIME_BUDGET;
  gameState.energy = 100;
  gameState.categoryVisits = {};
  gameState.trifectaAwarded = {};
  gameState.dcRestAvailable = true;

  const shuffled = DC_SITE_POOL.slice().sort(function () { return Math.random() - 0.5; });
  gameState.offeredSites = shuffled.slice(0, 8).concat(DC_SPECIAL_SITES);

  document.getElementById('screen-drive').classList.add('hidden');
  document.getElementById('screen-dc').classList.remove('hidden');
  document.getElementById('dc-store').classList.add('hidden');
  clearLog('dc-log');
  logTo('dc-log', "The bus pulls up near the National Mall. Time to explore!");
  renderSiteList();
  updateRestButtonStates();
  setHeaderVisible(false);
  updateUI();
  persistState();
}

// Quick Visit = half the time, ~60% of the morale, half the souvenir odds.
// Full Visit = the whole experience, at the full time cost.
function quickTimeFor(site) {
  return Math.round((site.time / 2) * 4) / 4;
}

function renderSiteList() {
  const container = document.getElementById('site-list');
  if (!container) return;
  container.innerHTML = '';

  gameState.offeredSites.forEach(function (site) {
    if (gameState.sitesVisited.indexOf(site.id) !== -1) return; // already visited
    if (site.nightOnly && gameState.touringTimeRemaining > 3) return; // not "evening" yet
    if (quickTimeFor(site) > gameState.touringTimeRemaining) return; // not even enough time for a quick visit

    const row = document.createElement('div');
    row.className = 'site-row';

    const costNote = site.budgetCost ? (' ($' + site.budgetCost.toFixed(0) + ')') : '';
    const info = document.createElement('div');
    info.className = 'site-info';
    info.innerHTML = '<span class="site-name">' + site.name + costNote + '</span>' +
      '<span class="site-time">' + site.time + ' hr full / ' + quickTimeFor(site) + ' hr quick</span>';
    row.appendChild(info);

    const choices = document.createElement('div');
    choices.className = 'site-choices';

    const quickBtn = document.createElement('button');
    quickBtn.innerText = 'Quick Visit';
    quickBtn.onclick = function () { visitSite(site.id, 'quick'); };
    if (quickTimeFor(site) > gameState.touringTimeRemaining) quickBtn.disabled = true;
    if (site.budgetCost && gameState.budget < site.budgetCost) quickBtn.disabled = true;

    const fullBtn = document.createElement('button');
    fullBtn.innerText = 'Full Visit';
    fullBtn.onclick = function () { visitSite(site.id, 'full'); };
    if (site.time > gameState.touringTimeRemaining) fullBtn.disabled = true;
    if (site.budgetCost && gameState.budget < site.budgetCost) fullBtn.disabled = true;

    choices.appendChild(quickBtn);
    choices.appendChild(fullBtn);
    row.appendChild(choices);

    container.appendChild(row);
  });

  const boardBtn = document.getElementById('board-home-btn');
  boardBtn.disabled = gameState.sitesVisited.length < MIN_SITES_REQUIRED;
}

function visitSite(siteId, mode) {
  const site = gameState.offeredSites.find(function (s) { return s.id === siteId; });
  if (!site) return;

  const isQuick = mode === 'quick';
  const timeCost = isQuick ? quickTimeFor(site) : site.time;

  // Guard against stale UI (e.g. budget just spent at the Supply Stand
  // before this render caught up) actually letting a visit through.
  if (timeCost > gameState.touringTimeRemaining) return;
  if (site.budgetCost && gameState.budget < site.budgetCost) {
    logTo('dc-log', "You check your wallet — not enough left for that.");
    renderSiteList();
    return;
  }

  const energyCost = Math.round(timeCost * 12);
  const souvenirChance = isQuick ? site.souvenirChance * 0.5 : site.souvenirChance;

  gameState.touringTimeRemaining -= timeCost;
  if (site.budgetCost) gameState.budget -= site.budgetCost;
  gameState.energy = Math.max(0, gameState.energy - energyCost);

  let gain = Math.floor(Math.random() * (site.moraleRange[1] - site.moraleRange[0] + 1)) + site.moraleRange[0];
  if (isQuick) gain = Math.round(gain * 0.6);

  let exhaustedNote = '';
  if (gameState.energy <= EXHAUSTION_THRESHOLD) {
    gain = Math.round(gain * EXHAUSTION_MULTIPLIER);
    exhaustedNote = " Your feet are killing you, so it doesn't hit the same.";
  }

  gameState.morale += gain;
  gameState.sitesVisited.push(site.id);

  // Visiting a site represents enough time passing to justify another rest.
  gameState.dcRestAvailable = true;

  let logLine = site.name + (isQuick ? ' (Quick Visit): ' : ': ') + site.text + exhaustedNote;
  if (Math.random() < souvenirChance) {
    gameState.souvenirs += 1;
    logLine += " You grab a souvenir on the way out.";
  }
  logTo('dc-log', logLine);

  // Category trifecta bonus — visit 3 sites of the same category in one trip.
  if (site.category) {
    gameState.categoryVisits[site.category] = (gameState.categoryVisits[site.category] || 0) + 1;
    if (gameState.categoryVisits[site.category] === 3 && !gameState.trifectaAwarded[site.category]) {
      gameState.trifectaAwarded[site.category] = true;
      gameState.morale += TRIFECTA_BONUS;
      logTo('dc-log', "Trifecta! Three " + site.category + " stops in one trip. Bonus morale: +" + TRIFECTA_BONUS + ".");
      flashTrifecta();
    }
  }

  // Occasional random incident layered on top of the visit itself.
  if (Math.random() < 0.3) {
    const dcEvent = DC_EVENTS[Math.floor(Math.random() * DC_EVENTS.length)];
    applyEventEffects(dcEvent);
    logTo('dc-log', dcEvent.text);
  }

  updateUI();
  updateRestButtonStates();
  renderSiteList();
  persistState();

  if (checkForGameOver('dc')) return;

  if (gameState.touringTimeRemaining <= 0) {
    logTo('dc-log', "The sun's going down. Time to find the bus.");
    document.getElementById('board-home-btn').disabled = gameState.sitesVisited.length < MIN_SITES_REQUIRED;
    if (gameState.sitesVisited.length >= MIN_SITES_REQUIRED) {
      boardBusHome();
    }
  }
}

// Brief highlight on the DC log so a trifecta bonus actually registers
// as a moment, instead of scrolling by as one more log line.
function flashTrifecta() {
  const dcLogEl = document.getElementById('dc-log');
  if (!dcLogEl) return;
  dcLogEl.classList.remove('trifecta-flash');
  void dcLogEl.offsetWidth; // force reflow so the animation can restart
  dcLogEl.classList.add('trifecta-flash');
}

function restInDC() {
  if (!gameState.dcRestAvailable) {
    logTo('dc-log', "You just rested. Visit another site before you rest again.");
    updateUI();
    return;
  }

  if (gameState.snacks >= 4) {
    gameState.snacks -= 4;
    gameState.energy = Math.min(100, gameState.energy + 25);
    gameState.morale += 8;
    logTo('dc-log', "You sit on a bench, eat a snack, and let your feet recover.");
  } else {
    gameState.energy = Math.max(0, gameState.energy - 5);
    gameState.morale -= 3;
    logTo('dc-log', "You try to rest, but you're out of snacks. Not the same without a bite to eat.");
  }

  gameState.dcRestAvailable = false;
  updateRestButtonStates();
  updateUI();
  persistState();
  checkForGameOver('dc');
}

function boardBusHome() {
  if (gameState.sitesVisited.length < MIN_SITES_REQUIRED) return;

  gameState.phase = 'leg3';
  gameState.distanceLeg = 0;
  gameState.driveRestAvailable = true;

  document.getElementById('screen-dc').classList.add('hidden');
  document.getElementById('dc-store').classList.add('hidden');
  document.getElementById('screen-drive').classList.remove('hidden');
  document.getElementById('drive-distance-label').innerHTML =
    'Distance to Hanover: <span id="distance-display">' + LEG_DISTANCE + '</span> miles';
  clearLog('trail-log');
  setPace('steady');
  setBusDirection('left');
  setHeaderVisible(false);
  updateRestButtonStates();
  updateUI();
  logTo('trail-log', "You pile back onto the bus, feet aching, souvenirs in hand.");
  persistState();
}

// ============================================================
// ARRIVAL / GAME OVER
// ============================================================
function arriveHome() {
  gameState.phase = 'arrival';

  const timeSeconds = gameState.runStartMs ? Math.round((Date.now() - gameState.runStartMs) / 1000) : null;
  const nextRoundTripNum = gameState.roundTripsCompleted + 1;

  submitRun({
    completed: true,
    timeSeconds: timeSeconds,
    finalMorale: Math.max(0, Math.round(gameState.morale)),
    sitesVisited: gameState.sitesVisited.length,
    souvenirs: gameState.souvenirs,
    roundTripNum: nextRoundTripNum,
    money: Math.round(gameState.budget * 100) / 100
  });

  gameState.roundTripsCompleted = nextRoundTripNum;
  clearPersistedState();

  document.getElementById('screen-drive').classList.add('hidden');
  document.getElementById('screen-arrival').classList.remove('hidden');
  setHeaderVisible(false);
  document.getElementById('arrival-summary').innerText =
    'Sites visited: ' + gameState.sitesVisited.length + '  |  Souvenirs: ' + gameState.souvenirs +
    '  |  Final Morale: ' + Math.max(0, Math.round(gameState.morale)) + '%' +
    '  |  Cash Left: $' + gameState.budget.toFixed(2);
}

function checkForGameOver(context) {
  if (gameState.morale > 0) return false;

  submitRun({
    completed: false,
    timeSeconds: null,
    finalMorale: 0,
    sitesVisited: gameState.sitesVisited.length,
    souvenirs: gameState.souvenirs,
    roundTripNum: gameState.roundTripsCompleted,
    money: Math.round(gameState.budget * 100) / 100
  });
  clearPersistedState();

  const pool = DEATH_MESSAGES[context] || DEATH_MESSAGES.drive;
  const message = withNames(pool[Math.floor(Math.random() * pool.length)]);
  const tipPool = DEATH_TIPS[context] || DEATH_TIPS.drive;
  const tip = pickRandom(tipPool);

  document.getElementById('screen-drive').classList.add('hidden');
  document.getElementById('screen-dc').classList.add('hidden');
  document.getElementById('screen-gameover').classList.remove('hidden');
  document.getElementById('gameover-message').innerText = message;
  document.getElementById('gameover-tip').innerText = tip;
  setHeaderVisible(false);

  gameState.phase = 'gameover';
  return true;
}

function resetClean() {
  gameState.budget = BASE_BUDGET;
  gameState.snacks = 0;
  gameState.batteryCharge = 0;
  gameState.morale = 100;
  gameState.souvenirs = 0;
  gameState.sitesVisited = [];
  gameState.offeredSites = [];
  gameState.touringTimeRemaining = DC_TIME_BUDGET;
  gameState.energy = 100;
  gameState.categoryVisits = {};
  gameState.trifectaAwarded = {};
  gameState.distanceLeg = 0;
  gameState.phase = 'store';
  gameState.runStartMs = null;
  gameState.pace = 'steady';
  gameState.driveRestAvailable = true;
  gameState.dcRestAvailable = true;
  gameState.tripLogHtml = '';
  gameState.dcLogHtml = '';

  applyNewGamePlusBonus();

  document.getElementById('screen-gameover').classList.add('hidden');
  document.getElementById('screen-store').classList.remove('hidden');
  document.getElementById('message-board').innerText = '';
  setHeaderVisible(true);
  updateUI();
}

function startNewGamePlus() {
  gameState.snacks = 0;
  gameState.batteryCharge = 0;
  gameState.morale = 100;
  gameState.souvenirs = 0;
  gameState.sitesVisited = [];
  gameState.offeredSites = [];
  gameState.touringTimeRemaining = DC_TIME_BUDGET;
  gameState.energy = 100;
  gameState.categoryVisits = {};
  gameState.trifectaAwarded = {};
  gameState.distanceLeg = 0;
  gameState.phase = 'store';
  gameState.runStartMs = null;
  gameState.pace = 'steady';
  gameState.driveRestAvailable = true;
  gameState.dcRestAvailable = true;
  gameState.tripLogHtml = '';
  gameState.dcLogHtml = '';

  applyNewGamePlusBonus();

  document.getElementById('screen-arrival').classList.add('hidden');
  document.getElementById('screen-store').classList.remove('hidden');
  document.getElementById('message-board').innerText = '';
  setHeaderVisible(true);
  updateUI();
}

// ============================================================
// UI HELPERS
// ============================================================
// Hides the title + leaderboard ticker during active gameplay screens
// (driving, touring, arrival, game over) to give the game more room.
// Shown again on the store/menu and leaderboard screens.
function setHeaderVisible(visible) {
  const title = document.getElementById('game-title');
  const ticker = document.getElementById('ticker-bar');
  if (title) title.classList.toggle('hidden', !visible);
  if (ticker) ticker.classList.toggle('hidden', !visible);
}

function toggleDcStore() {
  const panel = document.getElementById('dc-store');
  if (panel) panel.classList.toggle('hidden');
}

function updateUI() {
  gameState.morale = Math.max(0, Math.min(999, gameState.morale));
  gameState.energy = Math.max(0, Math.min(100, gameState.energy));
  gameState.budget = Math.max(0, gameState.budget);

  document.getElementById('budget-display').innerText = gameState.budget.toFixed(2);
  document.getElementById('snacks-display').innerText = gameState.snacks;
  document.getElementById('power-display').innerText = gameState.batteryCharge;
  document.getElementById('morale-display').innerText = gameState.morale;

  const driveMorale = document.getElementById('drive-morale-display');
  const driveSnacks = document.getElementById('drive-snacks-display');
  const drivePower = document.getElementById('drive-power-display');
  const driveBudget = document.getElementById('drive-budget-display');
  if (driveMorale) driveMorale.innerText = gameState.morale;
  if (driveSnacks) driveSnacks.innerText = gameState.snacks;
  if (drivePower) drivePower.innerText = gameState.batteryCharge;
  if (driveBudget) driveBudget.innerText = gameState.budget.toFixed(2);

  const dcMorale = document.getElementById('dc-morale-display');
  const dcBudget = document.getElementById('dc-budget-display');
  const dcSouvenirs = document.getElementById('dc-souvenir-display');
  const timeDisplay = document.getElementById('time-display');
  const dcEnergy = document.getElementById('dc-energy-display');
  const dcSnacks = document.getElementById('dc-snacks-display');
  if (dcMorale) dcMorale.innerText = gameState.morale;
  if (dcBudget) dcBudget.innerText = gameState.budget.toFixed(2);
  if (dcSouvenirs) dcSouvenirs.innerText = gameState.souvenirs;
  if (timeDisplay) timeDisplay.innerText = Math.max(0, gameState.touringTimeRemaining).toFixed(1);
  if (dcEnergy) dcEnergy.innerText = Math.round(gameState.energy);
  if (dcSnacks) dcSnacks.innerText = gameState.snacks;
}

function clearLog(elementId) {
  document.getElementById(elementId).innerHTML = '';
  if (elementId === 'trail-log') gameState.tripLogHtml = '';
  if (elementId === 'dc-log') gameState.dcLogHtml = '';
}

function logTo(elementId, text) {
  const log = document.getElementById(elementId);
  log.innerHTML += '<div>&gt; ' + text + '</div>';
  log.scrollTop = log.scrollHeight;
  if (elementId === 'trail-log') gameState.tripLogHtml = log.innerHTML;
  if (elementId === 'dc-log') gameState.dcLogHtml = log.innerHTML;
}

function submitRun(resultObj) {
  Play.save('save', { run: resultObj });
}

// ============================================================
// LEADERBOARD / TICKER
// ============================================================
let currentBoard = {};
let tickerLines = [];
let tickerIndex = 0;
let tickerTimer = null;

function renderTicker(board) {
  const lines = [];
  if (board.speedRunners && board.speedRunners[0]) {
    lines.push('SPEED KING: ' + board.speedRunners[0].name + ' - ' + board.speedRunners[0].value);
  }
  if (board.ironStomach && board.ironStomach[0]) {
    lines.push('IRON STOMACH: ' + board.ironStomach[0].name + ' - ' + board.ironStomach[0].value);
  }
  if (board.completionists && board.completionists[0]) {
    lines.push('TOP EXPLORER: ' + board.completionists[0].name + ' - ' + board.completionists[0].value);
  }
  if (board.souvenirHoarders && board.souvenirHoarders[0]) {
    lines.push('TOP COLLECTOR: ' + board.souvenirHoarders[0].name + ' - ' + board.souvenirHoarders[0].value);
  }
  if (board.mostRoundTrips && board.mostRoundTrips[0]) {
    lines.push('MOST TRIPS: ' + board.mostRoundTrips[0].name + ' - ' + board.mostRoundTrips[0].value);
  }
  if (board.pennyPinchers && board.pennyPinchers[0]) {
    lines.push('TOP SAVER: ' + board.pennyPinchers[0].name + ' - ' + board.pennyPinchers[0].value);
  }

  tickerLines = lines.length ? lines : ['Be the first on the board! Board the bus to start.'];
  currentBoard = board;

  if (!tickerTimer) {
    rotateTicker();
    tickerTimer = setInterval(rotateTicker, 3500);
  }
}

function rotateTicker() {
  const bar = document.getElementById('ticker-bar');
  bar.classList.add('fade');
  setTimeout(function () {
    bar.innerText = '>> ' + tickerLines[tickerIndex % tickerLines.length] + ' <<';
    tickerIndex++;
    bar.classList.remove('fade');
  }, 400);
}

function showLeaderboard() {
  document.getElementById('screen-store').classList.add('hidden');
  document.getElementById('screen-arrival').classList.add('hidden');
  document.getElementById('screen-leaderboard').classList.remove('hidden');
  document.getElementById('lb-table-wrap').innerHTML = '<p class="stat-line">Pick a category above.</p>';
  setHeaderVisible(true);
  shownCategory = null;
  Play.latest().then(function () { if (shownCategory) showLeaderboardCategory(shownCategory[0], shownCategory[1]); })
    .catch(function () { /* no signal: the last one this phone got */ });
}

let shownCategory = null;

function closeLeaderboard() {
  document.getElementById('screen-leaderboard').classList.add('hidden');
  if (isOnTheRoad()) { resumeFromSavedState(); return; }
  if (gameState.phase === 'arrival') {
    document.getElementById('screen-arrival').classList.remove('hidden');
    setHeaderVisible(false);
  } else {
    document.getElementById('screen-store').classList.remove('hidden');
    setHeaderVisible(true);
  }
}

function showLeaderboardCategory(key, label) {
  const board = currentBoard;
  const wrap = document.getElementById('lb-table-wrap');

  shownCategory = [key, label];

  const rows = board[key] || [];
  if (rows.length === 0) {
    wrap.innerHTML = '<p class="stat-line">No entries yet. Be the first!</p>';
    return;
  }

  let html = '<table class="leaderboard-table"><tr><th>#</th><th>' + label + '</th><th>Score</th></tr>';
  rows.forEach(function (row, i) {
    const rankClass = i === 0 ? ' class="rank-1"' : '';
    html += '<tr' + rankClass + '><td>' + (i + 1) + '</td><td>' + Play.escapeHtml(row.name) + '</td><td>' + row.value + '</td></tr>';
  });
  html += '</table>';
  wrap.innerHTML = html;
}

Play.actions({ home: Play.home, boardBus, boardBusHome, closeLeaderboard, continueJourney, resetClean, restInDC, restStop, setPace, showLeaderboard, showLeaderboardCategory, startNewGamePlus, toggleDcStore });
