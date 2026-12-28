/*
 * Checks the survey (Survey/ in slay-the-trip) with made-up students: answers save
 * once and in the right columns, nobody waits for someone else's receipt email, and
 * the page copes when Google is busy.
 * The server code is read from slay-the-trip, next to this repo, or SERVER_REPO.
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const helpers = require('./helpers');

const REPO = process.env.SERVER_REPO || path.join(__dirname, '..', '..', 'slay-the-trip');
// Not all side by side, and with a column the survey must leave alone
const HEADERS = ['Student Name', 'Gender', 'Email', 'Key', 'Sent Link', 'DNR', 'Notes', 'Shirt Size', 'Allergy/Food Restrictions',
  'Choice 1', 'Choice 2', 'Choice 3', 'Choice 4', 'Choice 5', 'Choice 6', 'Submitted', 'Traveling'];
let bad = 0;
const ok = function (name, pass, extra) {
  console.log((pass ? 'ok   ' : 'FAIL ') + name + (pass || extra === undefined ? '' : ' ' + JSON.stringify(extra)));
  if (!pass) bad++;
};
const key = function (i) { return 'k' + String(i).padStart(31, '0'); };
const col = function (name) { return HEADERS.indexOf(name); };

/** Ten made-up girls. s.steps lists what happened, in order. */
function start() {
  const rows = [HEADERS];
  for (let i = 1; i <= 10; i++) rows.push(['Student ' + i, 'Female', 's' + i + '@example.org', key(i), true, '', 'note ' + i, '', '', '', '', '', '', '', '', '', 'Yes']);
  const s = helpers.makeServer('Survey', { 'Student Data': rows }, {});
  s.steps = [];
  s.busy = false;
  s.mail = [];
  s.mailDown = false;
  s.addBook(s.run('HEALTH_SHEET_ID'), {});
  s.ctx.LockService = { getScriptLock: function () { return {
    tryLock: function (ms) { if (ms > 1000) { if (s.busy) return false; s.steps.push('lock'); } return true; },
    releaseLock: function () { s.steps.push('release'); }
  }; } };
  s.ctx.SpreadsheetApp.flush = function () { s.steps.push('save'); };
  s.ctx.MailApp = { sendEmail: function (to, subject, body) {
    s.steps.push('email');
    if (s.mailDown) throw new Error('Service invoked too many times for one day: email.');
    s.mail.push({ to: to, body: body });
  } };
  s.row = function (i) { return rows[i]; };
  return s;
}
function answers(i, change) {
  const a = { key: key(i), shirtSize: 'Adult M', allergies: '=Peanuts', dnr: 'Student 9' };
  for (let n = 1; n <= 6; n++) a['choice' + n] = 'Student ' + (n + 1);
  return Object.assign(a, change);
}
function says(work) { try { work(); return ''; } catch (e) { return e.message; } }

(async function () {
  // ---- saving
  let s = start();
  let res = s.ctx.processSubmission(answers(1));
  let row = s.row(1);
  ok('the answers land in the right columns', res.success && row[col('Shirt Size')] === 'Adult M' && row[col('Allergy/Food Restrictions')] === "'=Peanuts" &&
    row[col('Choice 1')] === 'Student 2' && row[col('Choice 6')] === 'Student 7' && row[col('DNR')] === 'Student 9' && row[col('Submitted')] === true, row);
  ok('nothing else in the row changes', row[0] === 'Student 1' && row[col('Key')] === key(1) && row[col('Sent Link')] === true && row[col('Notes')] === 'note 1' && row[col('Traveling')] === 'Yes', row);
  ok('no other row changes', s.row(2)[col('Submitted')] === '' && s.tabs['Student Data'].length === 11);
  ok('the next student gets a turn before the receipt is emailed', s.steps.slice(0, 4).join() === 'lock,save,release,email', s.steps);
  ok('the receipt goes to the email on file', res.receipt === true && s.mail.length === 1 && s.mail[0].to === 's1@example.org' && /Choice 6: Student 7/.test(s.mail[0].body), s.mail);
  ok('a second try is refused and changes nothing', /already submitted/.test(says(function () { s.ctx.processSubmission(answers(1, { shirtSize: 'Adult S' })); })) && row[col('Shirt Size')] === 'Adult M' && s.mail.length === 1);

  // ---- refused answers
  s = start();
  ok('a repeated choice is refused', /repeats/.test(says(function () { s.ctx.processSubmission(answers(1, { choice2: 'Student 2' })); })));
  ok('a wrong key is refused', /Authentication/.test(says(function () { s.ctx.processSubmission(answers(1, { key: 'x'.repeat(32) })); })));
  ok('refused answers save nothing, send nothing and let the next student in', s.row(1)[col('Submitted')] === '' && s.mail.length === 0 && s.steps.filter(function (x) { return x !== 'lock' && x !== 'release'; }).length === 0 && s.steps[s.steps.length - 1] === 'release', s.steps);

  // ---- the receipt fails
  s = start();
  s.mailDown = true;
  res = s.ctx.processSubmission(answers(1));
  ok('a receipt that fails is not a failed survey', res.success === true && res.receipt === false && s.row(1)[col('Submitted')] === true, res);

  // ---- too busy
  s = start();
  s.busy = true;
  ok('a long wait gets a clear message and saves nothing', /survey is busy/.test(says(function () { s.ctx.processSubmission(answers(1)); })) && s.row(1)[col('Submitted')] === '');

  // ---- the page
  const browser = await chromium.launch();
  const open = async function (s, refuse) {
    const p = await browser.newPage();
    p.on('pageerror', function (e) { ok('no page errors', false, e.message); });
    p.alerts = [];
    p.on('dialog', function (d) { p.alerts.push(d.message()); d.accept(); });
    await p.exposeFunction('callServer', function (job, data) {
      if (refuse[job] > 0) { refuse[job]--; return { error: 'There are too many scripts running simultaneously for this Google user account.' }; }
      try { return { value: s.ctx[job](data) }; } catch (e) { return { error: e.message }; }
    });
    await p.addInitScript(function () {
      const wait = window.setTimeout;
      window.setTimeout = function (f, ms) { return wait(f, ms / 100); }; // no real waiting in the test
      const runner = function (done, fail) {
        return new Proxy({}, { get: function (_, job) {
          if (job === 'withSuccessHandler') return function (f) { return runner(f, fail); };
          if (job === 'withFailureHandler') return function (f) { return runner(done, f); };
          return function (data) { window.callServer(job, data).then(function (r) { if (r.error) fail(new Error(r.error)); else done(r.value); }); };
        } });
      };
      window.google = { script: { run: runner() } };
    });
    const html = fs.readFileSync(path.join(REPO, 'Survey', 'Index.html'), 'utf8')
      .replace(/<\?!= healthPage_\(key\) \?>/, '').replace(/<\?= key \?>/g, key(1)).replace(/<\?= appName \?>/g, 'Monumental Survey');
    await p.route('http://survey.test/', function (r) { return r.fulfill({ contentType: 'text/html', body: html }); });
    await p.goto('http://survey.test/');
    return p;
  };
  const fill = async function (p) {
    await p.waitForSelector('#main-content:not(.hidden)');
    await p.selectOption('#shirtSize', 'Adult L');
    for (let n = 1; n <= 6; n++) await p.selectOption('#c' + n, 'Student ' + (n + 1));
    await p.click('#submit-btn');
  };
  s = start();
  let p = await open(s, { getStudentInitialData: 2, processSubmission: 2 });
  await fill(p);
  await p.waitForSelector('#message-card:not(.hidden)');
  ok('when Google is busy, the page tries again by itself', /receipt has been sent/.test(await p.textContent('#message-body')) && p.alerts.length === 0 && s.row(1)[col('Shirt Size')] === 'Adult L', p.alerts);

  s = start();
  s.mailDown = true;
  p = await open(s, {});
  await fill(p);
  await p.waitForSelector('#message-card:not(.hidden)');
  ok('without a receipt, the page says the answers are saved', /answers are saved/.test(await p.textContent('#message-body')));

  s = start();
  p = await open(s, { processSubmission: 99 });
  await fill(p);
  await p.waitForFunction(function () { return !document.getElementById('submit-btn').disabled; });
  ok('if it stays busy, the answers stay on the page to send again', p.alerts.length === 1 && await p.inputValue('#c6') === 'Student 7' && s.row(1)[col('Submitted')] === '', p.alerts);
  await browser.close();

  console.log(bad ? bad + ' failed' : 'All passed');
  process.exit(bad ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
