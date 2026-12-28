/*
 * Artifact Investigator. The artifacts come from the Smithsonian, through ArtifactInvestigator/Code.js
 * in the slay-the-trip repo. shared/games.js keeps a stock of them and their photos on the phone.
 */
const LIVES = 3;
const el = id => document.getElementById(id);
const photo = document.querySelector('#photo img');

let best = 0;
let score = 0, misses = 0, question = null;

Play.start({
  ready(data, recent) {
    best = Math.max(data.best, ...recent.filter(i => i.fn === 'save').map(i => i.args.score));
    Games.stockUp(Play.key).catch(() => {});
  },
  screen: () => ({ record: best ? [['Your best score', best]] : [], buttons: [{ text: 'Start investigating', go: startGame }] })
});

async function startGame() {
  score = misses = 0;
  Play.loading('Finding an artifact…');
  await nextQuestion();
}

/** Whether this phone can show the photo. */
function loadPhoto(url) {
  return new Promise(go => {
    const img = new Image();
    img.onload = () => go(true);
    img.onerror = () => go(false);
    img.src = url;
    setTimeout(() => go(false), 8000);
  });
}

// Artifacts whose photo is on the phone come first. When every new one has been played, old ones come around again.
async function pickQuestion() {
  const online = navigator.onLine !== false;
  if (online && !(await Games.stock(Play.key)).fresh.length) await Games.stockUp(Play.key).catch(() => {});
  for (let tries = 0; tries < 5; tries++) {
    const s = await Games.stock(Play.key);
    let q = null;
    for (const list of [s.fresh, s.used]) {
      let at = 0;
      while (at < list.length && !(await Games.hasPhoto(list[at].imageUrl))) at++;
      if (at === list.length) at = online ? 0 : -1;
      q = list.splice(at, at < 0 ? 0 : 1)[0];
      if (q) break;
    }
    if (!q) return null;
    s.used.push(q);
    await Games.saveStock(Play.key, s);
    if (await loadPhoto(q.imageUrl)) return q;
  }
  return null;
}

let picking = false;
async function nextQuestion() {
  if (picking) return;
  picking = true;
  photo.style.opacity = 0;
  const q = await pickQuestion();
  picking = false;
  if (!q) {
    const why = navigator.onLine === false ? 'There are no artifacts saved on this phone. Open the game once with signal to get some.' : 'The museums didn\'t answer. Check your signal and try again.';
    if (score + misses) endGame(why);
    else Play.problem('Trouble loading', why, nextQuestion);
    return;
  }
  question = q;
  photo.src = q.imageUrl;
  photo.style.opacity = 1;
  showStats();
  el('options').replaceChildren(...q.options.map(text => {
    const b = document.createElement('button');
    b.className = 'choice';
    b.textContent = text;
    b.addEventListener('click', () => answer(text, b));
    return b;
  }));
  window.scrollTo(0, 0);
  Play.hide();
  if (navigator.onLine !== false) Games.stockUp(Play.key).catch(() => {});
}

function showStats() {
  el('score').textContent = 'Score: ' + score;
  el('lives').textContent = '❤️'.repeat(LIVES - misses) + '🤍'.repeat(misses);
  el('lives').setAttribute('aria-label', (LIVES - misses) + ' lives left');
}

function openSheet(on) { document.querySelectorAll('.sheet, .scrim').forEach(e => e.classList.toggle('open', on)); }
function setText(id, text) { el(id).textContent = text || ''; el(id).hidden = !text; }
const cut = (text, max) => text && text.length > max ? text.slice(0, max).trim() + '…' : text;

function answer(text, button) {
  const right = text === question.correctMuseum;
  if (right) score++; else misses++;
  Array.from(el('options').children).forEach(b => { b.disabled = true; if (b.textContent === question.correctMuseum) b.classList.add('right'); });
  if (!right) button.classList.add('wrong');
  showStats();

  const verdict = document.querySelector('.verdict');
  verdict.textContent = right ? '🎉 Correct!' : 'Not quite!';
  verdict.classList.toggle('right', right);
  setText('fact-title', cut(question.artifactTitle || 'Mystery artifact', 60));
  setText('fact-meta', [question.artifactArtist && 'by ' + question.artifactArtist, question.artifactDate].filter(Boolean).join(' • '));
  setText('fact-text', cut(question.artifactDescription, 140));
  el('next').textContent = misses >= LIVES ? 'See your score' : 'Next artifact';
  setTimeout(() => openSheet(true), 700);
}

function next() {
  if (!document.querySelector('.sheet.open')) return; // a double tap
  openSheet(false);
  if (misses >= LIVES) endGame(); else nextQuestion();
}

function openInfo() {
  document.querySelector('#info img').src = question.imageUrl;
  setText('info-title', question.artifactTitle || 'Mystery artifact');
  setText('info-meta', question.artifactArtist && 'by ' + question.artifactArtist);
  el('info-tags').replaceChildren(...[question.artifactDate, question.artifactPlace, question.correctMuseum].filter(Boolean).map(text => {
    const tag = document.createElement('span');
    tag.textContent = text;
    return tag;
  }));
  setText('info-text', question.artifactDescription || 'There\'s no description for this one.');
  const link = /^https?:\/\//.test(question.artifactRecordUrl) ? question.artifactRecordUrl : '';
  el('info-link').hidden = !link;
  if (link) el('info-link').href = link;
  el('info').hidden = false;
}
function closeInfo() { el('info').hidden = true; }
el('info').addEventListener('click', e => { if (e.target.id === 'info') closeInfo(); });

async function endGame(why) {
  const accuracy = Math.round(score / (score + misses) * 100);
  const record = score > best;
  if (record) {
    best = score;
    await Play.save('save', { score: score, accuracy: accuracy });
  }
  Play.result({
    title: record ? '🎉 A new best score!' : 'Game over',
    big: String(score),
    text: why || (score === 1 ? 'You placed 1 artifact.' : 'You placed ' + score + ' artifacts.'),
    record: [['Accuracy', accuracy + '%'], ['Your best score', best]],
    buttons: [{ text: 'Play again', go: startGame }, { text: 'Done', plain: true, go: Play.home }]
  });
}

Play.actions({ next: next, openInfo: openInfo, closeInfo: closeInfo });
