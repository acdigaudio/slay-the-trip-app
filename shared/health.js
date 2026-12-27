/*
 * What this phone tells the Monumental Dashboard about itself: which version it has,
 * whether the app is saved for no signal, what's waiting to send, and any errors.
 *
 * Nothing is sent from here. Errors wait on the phone and go along with the app's
 * next normal call. The other half is Health.js in the slay-the-trip repo.
 */
window.Health = (function () {
  'use strict';
  const MAX_WAITING = 20; // problems kept on the phone
  const MAX_SENT = 5;     // problems sent with each call
  let name = '';
  let version = '';
  let problems = [];

  /** Call first, with the name of the app's folder. The games share one, so each also says which it is. */
  function start(app, game) {
    name = 'health-' + (game || app);
    try { problems = JSON.parse(localStorage.getItem(name)) || []; } catch (e) { /* nothing saved, or storage is blocked */ }
    if (!Array.isArray(problems)) problems = [];
    window.addEventListener('error', function (e) {
      if (!e.message || /^Script error|ResizeObserver/.test(e.message)) return;
      note('On the screen', e.message + ' (' + String(e.filename || '').split('/').pop().split('?')[0] + ' line ' + e.lineno + ')');
    });
    window.addEventListener('unhandledrejection', function (e) { note('On the screen', e.reason); });
    findVersion(app);
  }

  /** sw.js names its saved copy after the version, like "student-1a2b3c". */
  function findVersion(app) {
    if (!window.caches) return;
    caches.keys().then(function (names) {
      const mine = names.filter(function (n) { return n.indexOf(app + '-') === 0; }).pop();
      version = mine ? mine.slice(app.length + 1) : '';
    }).catch(function () { /* private browsing */ });
  }

  function save() {
    try { localStorage.setItem(name, JSON.stringify(problems)); } catch (e) { /* full or blocked: it stays until the app closes */ }
  }

  /** Remembers a problem until the next call. The same one is only kept once. */
  function note(where, err) {
    const what = String(err && err.message || err || '').slice(0, 300);
    if (!what || problems.length >= MAX_WAITING) return;
    if (problems.some(function (p) { return p.where === where && p.what === what; })) return;
    problems.push({ at: Date.now(), where: where, what: what });
    save();
  }

  /** Remembers a call that failed, unless it's only a phone with no signal or an answer from our own server, which logs its own. */
  function noteCall(where, err) {
    if (navigator.onLine === false || !err) return;
    if (err.name === 'AbortError') note(where, 'No answer in time');
    else if (err.name === 'SyntaxError') note(where, 'Got a web page instead of an answer (busy server or wifi sign-in page)');
  }

  /** What to send with a call. more: { saved, waiting } */
  function report(more) {
    return Object.assign({ v: version, ua: navigator.userAgent, problems: problems.slice(0, MAX_SENT) }, more);
  }

  /** Forgets the problems in a report, once the server has it. */
  function sent(report) {
    if (!report || !report.problems.length) return;
    problems = problems.slice(report.problems.length);
    save();
  }

  return { start: start, note: note, noteCall: noteCall, report: report, sent: sent, checkVersion: findVersion };
})();
