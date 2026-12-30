/*
 * The games screen and the leaderboards, the same in both apps. Each app draws them inside its own page.
 * Whether games are open, paused or saved on the phone comes from games.js.
 *
 * o, from each app:
 *   icon(name, classes)   one icon, by its Material Symbols name
 *   play(game)            attributes for a button that opens a game
 *   set(what, value)      attributes for a button that changes the leaderboard: 'game', 'level' or 'by'
 */
const Portal = (function () {
  const GAMES = [
    { id: 'Artsy', short: 'Artsy', name: 'Artsy Idler', icon: 'palette', color: 'bg-indigo-100 text-indigo-600', on: 'bg-indigo-600', about: 'Tap your way through art elements and design principles.' },
    { id: 'Artifact', short: 'Artifact', name: 'Artifact Investigator', icon: 'travel_explore', color: 'bg-emerald-100 text-emerald-600', on: 'bg-emerald-600', about: 'Match each historical treasure to its DC museum.' },
    { id: 'Trivia', short: 'Trivia', name: 'DC Trivia', icon: 'quiz', color: 'bg-rose-100 text-rose-600', on: 'bg-rose-600', about: 'US history, DC and facts about Hanover.' },
    { id: 'Wordly', short: 'Wordly', name: 'Wordly', icon: 'match_word', color: 'bg-amber-100 text-amber-600', on: 'bg-amber-600', about: 'Guess the secret word in three difficulties. New words each day.' },
    { id: 'HMS2DC', name: 'The DC Trail', icon: 'directions_bus', color: 'bg-sky-100 text-sky-600', about: 'Get the bus from Hanover to DC and back on a budget.' }
  ];
  const LEVELS = { Easy: 'bg-green-100 text-green-700 border-green-300', Medium: 'bg-amber-100 text-amber-700 border-amber-300', Hard: 'bg-red-100 text-red-700 border-red-300' };
  const BUSES = {
    1: { pill: 'bg-yellow-50 border-yellow-300 text-yellow-800', icon: 'text-yellow-600' },
    2: { pill: 'bg-blue-50 border-blue-200 text-blue-800', icon: 'text-blue-500' },
    3: { pill: 'bg-orange-50 border-orange-200 text-orange-800', icon: 'text-orange-500' },
    4: { pill: 'bg-green-50 border-green-200 text-green-800', icon: 'text-green-500' }
  };
  const NO_BUS = { pill: 'bg-slate-50 border-slate-200 text-slate-600', icon: 'text-slate-400' };
  const esc = s => String(s == null ? '' : s).replace(/[&<>'"]/g, c => '&#' + c.charCodeAt(0) + ';');
  const busLook = bus => BUSES[(String(bus || '').match(/\d+/) || [])[0]] || NO_BUS;
  const many = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

  // ------------------------------------------------------------ the games screen

  /** The heading, with the Leaderboards button. board: attributes for that button. */
  function heading(o, name, board) {
    return `<div class="flex items-center justify-between gap-1 mb-6">
      <div class="flex items-center gap-1.5">${o.icon('sports_esports', 'text-3xl text-amber-500')}<h2 class="text-lg font-extrabold tracking-tight leading-tight text-slate-900">${esc(name)}</h2></div>
      <button ${board} class="shrink-0 bg-amber-50 border border-amber-200 text-amber-700 px-2.5 py-1.5 rounded-xl flex items-center gap-1.5 shadow-sm active:scale-95 transition-all text-xs font-bold uppercase">${o.icon('trophy', 'text-sm')} Leaderboards</button>
    </div>`;
  }

  /** The buttons that open the games. show(id): whether to list one. Call note() after putting this on the page. */
  function list(o, show) {
    return `<p id="games-closed" role="status" class="pb-4 text-center text-base font-bold text-slate-700 empty:hidden"></p>
    <div class="flex flex-col gap-3 mb-6">${GAMES.filter(g => show(g.id)).map(g => `
      <button ${o.play(g)} class="w-full text-left bg-white border border-slate-200/60 rounded-2xl p-4 shadow-sm flex items-center gap-4 transition active:scale-[0.99]">
        <span class="${g.color} w-12 h-12 rounded-xl flex items-center justify-center shrink-0">${o.icon(g.icon, 'text-2xl')}</span>
        <span class="flex-1 min-w-0"><span class="block font-extrabold text-slate-900 text-base leading-tight">${g.name}</span><span data-about="${g.id}" class="block text-slate-500 text-sm font-medium mt-0.5 leading-snug">${g.about}</span></span>
        <svg viewBox="0 0 320 512" class="h-3.5 shrink-0 fill-slate-300" aria-hidden="true"><path d="M310.6 233.4c12.5 12.5 12.5 32.8 0 45.3l-192 192c-12.5 12.5-32.8 12.5-45.3 0s-12.5-32.8 0-45.3L242.7 256 73.4 86.6c-12.5-12.5-12.5-32.8 0-45.3s32.8-12.5 45.3 0l192 192z"/></svg>
      </button>`).join('')}
      <p id="games-note" role="status" class="text-center text-sm font-medium text-slate-500 empty:hidden"></p>
    </div>`;
  }

  /** Fills in what can change: when the games open, which are paused, and whether scores are waiting to send. */
  function note() {
    fill();
    // Reading this first also picks up a pause that a game on this phone heard about.
    Games.statusLine().then(text => {
      fill();
      const line = document.getElementById('games-note');
      if (line) line.textContent = text;
    });
  }
  function fill() {
    const closed = document.getElementById('games-closed');
    if (closed) closed.textContent = Games.isClosed() ? Games.closedText() : '';
    GAMES.forEach(g => {
      const about = document.querySelector(`[data-about="${g.id}"]`);
      if (about) about.textContent = !Games.isClosed() && Games.whyNot(g.id) || g.about;
    });
  }

  // ------------------------------------------------------------ the leaderboards

  // 1.2k, 3.4M, and so on
  function shortNumber(n) {
    const unit = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'k']].find(u => n >= u[0]);
    return unit ? (n / unit[0]).toFixed(1).replace(/\.0$/, '') + unit[1] : String(n);
  }

  /**
   * The leaderboards, from the game buttons down.
   * data: { Artsy: [players], Artsy_Buses: [buses], ... Wordly_Easy, ... } from the app's script, or null.
   * view: { game: 'Artsy', level: 'Easy', by: 'people' or 'buses' }. message: what to say while there's no data.
   */
  function boards(o, data, view, message) {
    const wordly = view.game === 'Wordly', money = view.game === 'Artsy';
    const key = wordly ? 'Wordly_' + view.level : view.game;
    const chip = (what, value, label, look) => `<button ${o.set(what, value)} class="${look}">${label}</button>`;
    let html = `<div data-chips class="flex gap-2 overflow-x-auto pb-3 mb-4 no-scrollbar border-b border-slate-100">${GAMES.filter(g => g.short).map(g =>
      chip('game', g.id, g.short, 'shrink-0 px-4 py-2 text-xs font-bold rounded-xl transition-all uppercase tracking-wider ' + (g.id === view.game ? g.on + ' text-white shadow-sm' : 'bg-slate-100 text-slate-600'))).join('')}</div>
      <div data-scores class="space-y-2 max-h-[40vh] overflow-y-auto pr-1 no-scrollbar">`;
    if (wordly) html += `<div class="flex justify-center gap-2 mb-3">${Object.keys(LEVELS).map(l =>
      chip('level', l, l, 'px-4 py-1.5 rounded-full text-xs font-bold transition-colors border ' + (l === view.level ? LEVELS[l] + ' shadow-sm' : 'bg-slate-50 text-slate-500 border-slate-200'))).join('')}</div>`;
    html += `<div class="flex bg-slate-100 p-1 rounded-xl w-full max-w-[200px] mx-auto mb-4 border border-slate-200/60">${[['people', 'Students'], ['buses', 'Buses']].map(b =>
      chip('by', b[0], b[1], 'flex-1 py-1.5 text-[11px] font-extrabold rounded-lg transition-all uppercase tracking-wider ' + (b[0] === view.by ? 'bg-white shadow-sm text-slate-800' : 'text-slate-500'))).join('')}</div>`;
    const rows = data && data[view.by === 'buses' ? key + '_Buses' : key] || [];
    if (!data || !rows.length) return html + `<p class="text-center text-slate-400 py-4 text-sm font-medium">${data ? 'No scores yet!' : esc(message)}</p></div>`;
    return html + rows.map(view.by === 'buses' ? (b, i) => busRow(o, b, i, wordly, money) : (p, i) => playerRow(o, p, i, wordly, money)).join('') + '</div>';
  }

  const PLACES = ['bg-amber-100 text-amber-600 border-amber-300 shadow-sm', 'bg-slate-200 text-slate-700 border-slate-300 shadow-sm', 'bg-orange-100 text-orange-700 border-orange-300 shadow-sm'];
  const place = (i, medals) => `<div class="w-8 h-8 rounded-full flex items-center justify-center font-black text-sm border ${i < medals ? PLACES[i] : 'bg-slate-100 text-slate-500 border-slate-200'} shrink-0">${i + 1}</div>`;

  function busRow(o, b, i, wordly, money) {
    const look = busLook(b.bus);
    return `<div class="flex items-center justify-between bg-white border border-slate-100 p-4 rounded-2xl shadow-sm mb-2">
      <div class="flex items-center gap-4">${place(i, 1)}
        <div><span class="${look.pill} text-[11px] font-extrabold px-2.5 py-1 rounded-lg flex items-center gap-1 uppercase tracking-wider border shadow-sm">${o.icon('directions_bus', 'text-[14px] ' + look.icon)} Bus ${esc(b.bus)}</span>
          <div class="text-[10px] text-slate-400 font-semibold mt-1 ml-1">${wordly ? many(b.days, 'player-day') : many(b.count, 'active player')}</div></div>
      </div>
      <div class="shrink-0 text-right"><span class="font-black text-lg text-slate-800 block leading-none">${wordly ? b.score : money ? '$' + shortNumber(b.total) : b.total}</span>
        <span class="text-[9px] font-bold text-slate-400 uppercase tracking-widest">${wordly ? 'avg guesses' : 'total pts'}</span></div>
    </div>`;
  }

  function playerRow(o, p, i, wordly, money) {
    const emoji = p.studentTitle && !/\p{L}/u.test(p.studentTitle);
    return `<div class="flex items-center justify-between bg-white border border-slate-100 p-3 rounded-2xl shadow-sm mb-2">
      <div class="flex items-center gap-3 min-w-0">${place(i, 3)}
        <div class="flex flex-col min-w-0">
          <div class="flex items-center gap-2"><span class="font-extrabold text-slate-800 text-sm truncate">${esc(p.name)}</span>
            <span class="${busLook(p.bus).pill} text-[9px] font-bold px-1.5 py-0.5 rounded flex items-center gap-0.5 uppercase shrink-0 border">${o.icon('directions_bus', 'text-[11px]')} ${esc(p.bus)}</span></div>
          ${p.studentTitle ? `<div class="text-[10px] text-indigo-500 font-semibold uppercase tracking-wider flex items-center gap-1 mt-0.5">${o.icon('stars', 'text-[12px]')} <span${emoji ? ' style="font-size:16px"' : ''}>${esc(p.studentTitle)}</span></div>` : ''}
        </div>
      </div>
      <div class="shrink-0 ml-2 flex flex-col items-end justify-center">
        <span class="font-extrabold px-2.5 py-1 rounded-lg text-xs border bg-slate-50 border-slate-200 text-slate-700 whitespace-nowrap shadow-sm">${money ? '$' + shortNumber(p.score) : p.score + (wordly ? ' total guesses' : ' pts')}</span>
        ${wordly ? `<div class="text-[9px] font-bold text-slate-400 mt-1 uppercase tracking-wider text-right">${many(p.days || 1, 'Day')}</div>` : ''}
      </div>
    </div>`;
  }

  /** Puts the leaderboards on the page, keeping the row of games scrolled where it was. */
  function drawBoards(el, html) {
    const old = el.querySelector('[data-chips]'), at = old ? old.scrollLeft : 0;
    el.innerHTML = html;
    el.querySelector('[data-chips]').scrollLeft = at;
  }

  /** What to say when the scores didn't come. Google can be slow on a phone with plenty of signal. */
  function scoresLate() { return navigator.onLine === false ? 'No signal.' : 'The scores are slow to load.'; }

  return { GAMES: GAMES, busLook: busLook, heading: heading, list: list, note: note, boards: boards, drawBoards: drawBoards, scoresLate: scoresLate };
})();
