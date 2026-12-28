/* DC Trivia. The questions come from the Trivia Questions tab, through DCTrivia/Code.js in the slay-the-trip repo. */
const el = id => document.getElementById(id);

let days = {};      // { Monday: [{ question, options: [the right one first], moreInfo }] }
let mine = [];      // this player's scores: { day, date, score }
let board = [];     // the top players: { user, totalScore }
let today = '', questions = [], answers = [], at = 0, score = 0;

// Before the trip and on the weekend, Monday's questions are for trying it out.
const questionDay = () => days[Play.day()] ? Play.day() : 'Monday';
const countRight = i => (days[i.args.day] || []).filter((q, n) => i.args.answers[n] === q.options[0]).length;
const leaderboard = { text: 'Leaderboard', plain: true, go: showBoard };

Play.start({
  ready(data, recent) {
    days = data.days;
    board = data.board;
    const saved = new Set(data.mine.map(s => s.date));
    mine = data.mine.concat(recent.filter(i => i.fn === 'save')
      .map(i => ({ day: i.args.day, date: Play.date(i.at), score: countRight(i) }))
      .filter(s => !saved.has(s.date)));
  },
  screen() {
    const played = mine.find(s => s.date === Play.date());
    const count = (days[questionDay()] || []).length;
    return {
      note: played ? 'You\'re all set for today. Come back tomorrow for more!' : count ? '' : 'There\'s no trivia today. Check back tomorrow!',
      record: mine.map(s => [s.day, s.score + (Number(s.score) === 1 ? ' point' : ' points')]),
      buttons: (played || !count ? [] : [{ text: 'Start today\'s trivia', note: count + ' questions', go: startGame }]).concat(leaderboard)
    };
  }
});

function startGame() {
  today = questionDay();
  questions = days[today].map(q => ({ question: q.question, right: q.options[0], options: shuffle(q.options), more: q.moreInfo }));
  answers = [];
  at = score = 0;
  showQuestion();
  Play.hide();
}

function shuffle(list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

function openSheet(on) { document.querySelectorAll('.sheet, .scrim').forEach(e => e.classList.toggle('open', on)); }

function showQuestion() {
  openSheet(false);
  const q = questions[at];
  el('progress').textContent = 'Question ' + (at + 1) + ' of ' + questions.length;
  el('score').textContent = 'Score: ' + score;
  el('question').textContent = q.question;
  el('options').replaceChildren(...q.options.map(text => {
    const b = document.createElement('button');
    b.className = 'choice';
    b.textContent = text;
    b.addEventListener('click', () => answer(text, b));
    return b;
  }));
  window.scrollTo(0, 0);
}

function answer(text, button) {
  const q = questions[at];
  const right = text === q.right;
  answers.push(text);
  if (right) score++;
  Array.from(el('options').children).forEach(b => { b.disabled = true; if (b.textContent === q.right) b.classList.add('right'); });
  if (!right) button.classList.add('wrong');
  el('score').textContent = 'Score: ' + score;

  const verdict = document.querySelector('.verdict');
  verdict.textContent = right ? '🎉 Correct!' : 'Not quite!';
  verdict.classList.toggle('right', right);
  el('correct').textContent = right ? '' : 'The answer is ' + q.right + '.';
  el('correct').hidden = right;
  el('more').textContent = q.more || '';
  el('more').hidden = !q.more;
  el('next').textContent = at === questions.length - 1 ? 'See your score' : 'Next question';
  setTimeout(() => openSheet(true), 600);
}

async function next() {
  if (!document.querySelector('.sheet.open')) return; // a double tap
  openSheet(false);
  at++;
  if (at < questions.length) { showQuestion(); return; }
  await Play.save('save', { day: today, answers: answers });
  Play.result({
    title: score === questions.length ? '🎉 A perfect score!' : 'Nice work!',
    big: score + ' of ' + questions.length,
    text: 'Come back tomorrow for more trivia.',
    buttons: [leaderboard, { text: 'Done', go: Play.home }]
  });
}

function showBoard() {
  const medals = ['🥇 ', '🥈 ', '🥉 '];
  Play.result({
    title: '🏆 Top travelers',
    text: board.length ? navigator.onLine === false ? 'From the last time this phone had signal.' : '' : 'No scores yet. Be the first!',
    record: board.map((p, i) => [(medals[i] || (i + 1) + '. ') + p.user, p.totalScore + ' pts']),
    buttons: [{ text: 'Back', go: Play.home }]
  });
}

Play.actions({ next: next });
