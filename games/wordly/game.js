/* Wordly. The words come from Wordly/Code.js in the slay-the-trip repo. */
const MAX_GUESSES = 6;
const LEVELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const el = id => document.getElementById(id);

let puzzles = {};       // { Monday: { easy, medium, hard } }
let mine = [];          // this player's scores: { day, date, difficulty, guesses }
let word = '', level = '', guess = '', guesses = [];
let locked = true;      // while tiles turn over, and between games

const scoreText = s => String(s.guesses) === 'X' ? 'Didn\'t get it' : 'Got it in ' + s.guesses;

Play.start({
  ready(data, recent) {
    puzzles = data.puzzles;
    const saved = new Set(data.mine.map(s => s.date + s.difficulty));
    mine = data.mine.concat(recent.filter(i => i.fn === 'save')
      .map(i => ({ day: Play.day(i.at), date: Play.date(i.at), difficulty: i.args.difficulty, guesses: i.args.guesses }))
      .filter(s => !saved.has(s.date + s.difficulty)));
  },
  screen() {
    const words = puzzles[Play.day()];
    return {
      note: words ? '' : 'New words come out Monday through Thursday of the trip. Check back then!',
      record: mine.map(s => [s.day + ', ' + (LEVELS[s.difficulty] || s.difficulty), scoreText(s)]),
      buttons: !words ? [] : Object.keys(LEVELS).map(l => {
        const played = mine.find(s => s.date === Play.date() && s.difficulty === l);
        return { text: LEVELS[l], note: played ? scoreText(played) : words[l].length + ' letters', off: !!played, go: () => startGame(l) };
      })
    };
  }
});

function startGame(l) {
  const words = puzzles[Play.day()];
  if (!words) { Play.home(); return; } // midnight passed
  level = l;
  word = words[l];
  guess = '';
  guesses = [];
  el('difficulty').textContent = LEVELS[l];
  const board = el('board');
  board.style.gridTemplateColumns = 'repeat(' + word.length + ', min(3.6rem, ' + (100 / word.length - 3) + 'vw, 8.5vh))';
  board.innerHTML = '<div class="tile"></div>'.repeat(MAX_GUESSES * word.length);
  document.querySelectorAll('.key').forEach(k => k.removeAttribute('data-state'));
  locked = false;
  Play.hide();
}

const tile = (row, i) => el('board').children[row * word.length + i];

el('keyboard').addEventListener('click', e => { const k = e.target.closest('.key'); if (k) press(k.dataset.key); });
document.addEventListener('keydown', e => { if (!e.ctrlKey && !e.metaKey) press(e.key.toUpperCase()); });

function press(key) {
  if (locked || !Play.isPlaying()) return;
  if (key === 'BACKSPACE') guess = guess.slice(0, -1);
  else if (key === 'ENTER') { submitGuess(); return; }
  else if (/^[A-Z]$/.test(key) && guess.length < word.length) guess += key;
  else return;
  for (let i = 0; i < word.length; i++) {
    const t = tile(guesses.length, i);
    t.textContent = guess[i] || '';
    if (guess[i]) t.dataset.state = 'active'; else delete t.dataset.state;
  }
}

function submitGuess() {
  const row = guesses.length;
  if (guess.length < word.length) {
    toast('Not enough letters');
    for (let i = 0; i < word.length; i++) {
      tile(row, i).classList.add('shake');
      setTimeout(() => tile(row, i).classList.remove('shake'), 400);
    }
    return;
  }
  locked = true;
  const letters = guess.split('');
  const left = word.split('');
  const states = letters.map((c, i) => { if (c !== left[i]) return 'absent'; left[i] = null; return 'correct'; });
  letters.forEach((c, i) => {
    const at = states[i] === 'absent' ? left.indexOf(c) : -1;
    if (at > -1) { states[i] = 'present'; left[at] = null; }
  });
  letters.forEach((c, i) => setTimeout(() => { tile(row, i).dataset.state = states[i]; colorKey(c, states[i]); }, i * 200));

  guesses.push(guess);
  const won = guess === word;
  guess = '';
  setTimeout(() => {
    if (won || guesses.length === MAX_GUESSES) endGame(won);
    else locked = false;
  }, word.length * 200 + 300);
}

function colorKey(letter, state) {
  const key = document.querySelector('.key[data-key="' + letter + '"]');
  const rank = ['absent', 'present', 'correct'];
  if (rank.indexOf(state) > rank.indexOf(key.dataset.state)) key.dataset.state = state;
}

async function endGame(won) {
  await Play.save('save', { difficulty: level, guesses: won ? guesses.length : 'X' });
  Play.result({
    title: won ? '🎉 You got it!' : 'Better luck next time!',
    big: word,
    text: won ? 'Guessed in ' + guesses.length + (guesses.length === 1 ? ' try!' : ' tries!') : 'That was the word.',
    buttons: [{ text: 'Back to the words', go: Play.home }]
  });
}

let toastTimer;
function toast(text) {
  el('toast').textContent = text;
  el('toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el('toast').classList.remove('on'), 2000);
}
