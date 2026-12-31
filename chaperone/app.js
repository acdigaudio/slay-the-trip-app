/*
 * The chaperone app - the screens (v5.0)
 *
 * The data and the code that reads the sheet stay in Google Apps Script
 * (Chaperone/Code.js in the private slay-the-trip repo). This page talks to it
 * only through callServer(). No student information belongs in this repo.
 *
 * sw.js keeps a copy of these files on the phone, so the app opens with no
 * signal. The trip data is saved in localStorage. Taps (med logs, room checks)
 * go into an outbox and send themselves when there's signal. Each tap has its
 * own ID, so a retry can never record the same thing twice.
 */
(function () {
  'use strict';

  // ------------------------------------------------------------ settings
  const APP_VERSION = '5.1';
  const SERVER = String(window.PORTAL_SERVER || '').trim();
  // Each game's address comes from the script property with the same name. No address, not listed.
  const GAMES = Portal.GAMES;
  const GAMES_NAME = 'Monumental Games'; // set by tools/build-brand.js
  const PREFIX = 'dcportal4:';
  const TIMING = {
    live: 20000, liveEco: 60000,   // Meds and Room Checks screens
    idle: 90000, idleEco: 180000,  // every other screen
    dataEvery: 180000,             // ask for roster changes this often
    timeout: 30000,
    scoresEvery: 600000,           // ask for the games' scores this often. The server reads them every 10 minutes at most.
    scoresTimeout: 60000,          // they can be slow, and nothing waits for them
    spotEvery: 900000,             // send the bus's location this often, if this chaperone shares it
    batch: 25
  };
  const WEATHER = [
    ['Wash, DC', 'https://api.open-meteo.com/v1/forecast?latitude=38.9072&longitude=-77.0369&current_weather=true&temperature_unit=fahrenheit' + TripTicker.SKY],
    ['Hanover, MA', 'https://api.open-meteo.com/v1/forecast?latitude=42.1157&longitude=-70.8401&current_weather=true&temperature_unit=fahrenheit']
  ];

  // Same bus colors as the student app: 1 yellow, 2 blue, 3 orange, 4 green. Red is for alerts, purple for meds.
  const BUS = {
    '1': { bg: 'bg-yellow-50', border: 'border-yellow-200', icon: 'text-yellow-600', text: 'text-yellow-700', accent: 'border-l-yellow-400' },
    '2': { bg: 'bg-blue-50', border: 'border-blue-100', icon: 'text-blue-500', text: 'text-blue-700', accent: 'border-l-blue-400' },
    '3': { bg: 'bg-orange-50', border: 'border-orange-100', icon: 'text-orange-500', text: 'text-orange-700', accent: 'border-l-orange-400' },
    '4': { bg: 'bg-green-50', border: 'border-green-100', icon: 'text-green-500', text: 'text-green-700', accent: 'border-l-green-400' }
  };
  const BUS_DEFAULT = { bg: 'bg-slate-50', border: 'border-slate-100', icon: 'text-slate-400', text: 'text-slate-600', accent: 'border-l-slate-400' };

  // ------------------------------------------------------------ state
  const S = {
    cred: null, user: null, bundle: null, dataV: '', tz: 'America/New_York', skew: 0, lastOk: 0,
    live: { night: '', rooms: [], med: [], titles: [], titleV: '' }, liveV: '',
    outbox: [],  // taps not sent yet
    sent: [],    // taps the server saved that haven't come back in the live log yet
    games: {}, play: '', scores: null, boards: null, support: '', saved: false, prefs: {}, rc: { present: dict(), type: '', value: '' },
    ix: null, fold: null, stopped: false,
    view: 'home', checksMode: 'headcount', roomFilter: '', roomPendingOnly: false, hcMissingOnly: false,
    medTab: 'due', medDate: '', medSlot: '', medPickAt: 0, itinDate: '', itinScope: 'mybus',
    give: null, titleFor: null, weather: '', sky: null, weatherTried: false
  };
  const Sync = { timer: 0, soon: 0, busy: false, again: null, fails: 0, why: '', lastTry: 0, lastData: 0, hiddenAt: 0, medFull: false, inflight: dict() };

  // ------------------------------------------------------------ small helpers
  function $(id) { return document.getElementById(id); }
  function dict(o) { const d = Object.create(null); if (o) Object.keys(o).forEach(function (k) { d[k] = o[k]; }); return d; }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  /** "10 mg · Tablet": the dose and the form, whichever are filled in. */
  function doseText(m) { return [m.dose, m.form].filter(function (x) { return x; }).join(' · '); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }
  function debounce(fn, ms) { let t = 0; return function () { const a = arguments; clearTimeout(t); t = setTimeout(function () { fn.apply(null, a); }, ms); }; }
  function cmp(a, b) { return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' }); }
  function uid() {
    const a = new Uint8Array(10);
    try { window.crypto.getRandomValues(a); } catch (e) { for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256); }
    let s = Date.now().toString(36) + '-';
    for (let i = 0; i < a.length; i++) s += ('0' + a[i].toString(16)).slice(-2);
    return s;
  }
  function nameKey(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/['’`]/g, '').split(/[^a-z0-9]+/).filter(Boolean).sort().join('');
  }
  function busKey(b) { const d = String(b || '').replace(/[^0-9]/g, ''); return d || String(b || '').trim().toLowerCase(); }
  function busTheme(b) { return BUS[busKey(b)] || BUS_DEFAULT; }
  function genderAccent(g) { return g === 'girl' ? 'border-l-pink-300' : g === 'boy' ? 'border-l-sky-300' : 'border-l-slate-300'; }
  function shortName(s) { return s.l ? s.f + ' ' + s.l.charAt(0) + '.' : s.f; }
  function medKey(m) { return String(m || '').trim().toLowerCase().replace(/\s+/g, ' '); }
  function telHref(p) { const d = String(p || '').replace(/[^0-9+]/g, ''); return d.length >= 3 ? 'tel:' + d : ''; }
  function smsHref(p) { const d = String(p || '').replace(/[^0-9+]/g, ''); return d.length >= 3 ? 'sms:' + d : ''; }
  function mailHref(e) { return /^[^\s@<>"']+@[^\s@<>"']+$/.test(String(e || '')) ? 'mailto:' + e : ''; }
  function empty(msg, icon) {
    return '<div class="text-center p-8 text-gray-500 font-medium bg-white rounded-3xl border border-gray-100 shadow-sm">' +
      (icon ? '<div class="text-4xl text-gray-300 mb-2">' + ic(icon) + '</div>' : '') + msg + '</div>';
  }

  /** Turns web addresses into links. Everything else is escaped. */
  function linkify(text) {
    const s = String(text || '');
    const re = /https?:\/\/[^\s<>"']+/g;
    let out = '';
    let last = 0;
    let m;
    while ((m = re.exec(s))) {
      const url = m[0].replace(/[.,;:!?)\]]+$/, '');
      out += esc(s.slice(last, m.index)) +
        '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" class="text-amber-700 font-bold underline break-words">' + esc(url) + '</a>';
      last = m.index + url.length;
      re.lastIndex = last;
    }
    return out + esc(s.slice(last));
  }

  // ------------------------------------------------------------ icons (drawn from the sprite in Icons.html)
  const VB = dict();
  function ic(name, cls) {
    let vb = VB[name];
    if (!vb) {
      const sym = document.getElementById('i-' + name);
      vb = VB[name] = sym ? sym.getAttribute('viewBox') : '0 0 512 512';
    }
    const p = vb.split(' ');
    const w = (Number(p[2]) / Number(p[3])).toFixed(3);
    return '<svg class="ic' + (cls ? ' ' + cls : '') + '" viewBox="' + vb + '" style="width:' + w + 'em" aria-hidden="true" focusable="false"><use href="#i-' + name + '"></use></svg>';
  }
  function hydrateIcons(root) {
    Array.prototype.forEach.call(root.querySelectorAll('i[data-ic]'), function (el) {
      el.outerHTML = ic(el.getAttribute('data-ic'), el.className);
    });
  }

  // ------------------------------------------------------------ time (always in the trip's time zone)
  let FMT = dict();
  function resetFormatters() { FMT = dict(); }
  function fmtr(key, opts) {
    if (!FMT[key]) {
      try { FMT[key] = new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: S.tz }, opts)); }
      catch (e) { FMT[key] = new Intl.DateTimeFormat('en-US', opts); }
    }
    return FMT[key];
  }
  function partsOf(ms) {
    const o = {};
    fmtr('parts', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(ms)).forEach(function (p) { o[p.type] = p.value; });
    return { y: Number(o.year), mo: Number(o.month), d: Number(o.day), h: Number(o.hour) % 24, mi: Number(o.minute) };
  }
  function nowMs() { return Date.now() + (S.skew || 0); }
  function dayKey(ms) { const p = partsOf(ms); return p.y + '-' + pad2(p.mo) + '-' + pad2(p.d); }
  function nightKey(ms) { return dayKey(ms - 43200000); } // "tonight" = since noon
  function minuteOfDay(ms) { const p = partsOf(ms); return p.h * 60 + p.mi; }
  function today() { return dayKey(nowMs()); }
  function clockText(ms) { return fmtr('clock', { hour: 'numeric', minute: '2-digit' }).format(new Date(ms)); }
  function agoText(ms) {
    const s = Math.max(0, (nowMs() - ms) / 1000);
    if (s < 45) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) return Math.floor(s / 3600) + ' h ago';
    return dayLabel(dayKey(ms)) + ' ' + clockText(ms);
  }
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function isIso(d) { return /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')); }
  function dayLabel(iso) {
    if (!isIso(iso)) return String(iso || '').replace(/^x:/, '');
    const d = new Date(iso + 'T12:00:00Z');
    return WD[d.getUTCDay()] + ' ' + (d.getUTCMonth() + 1) + '/' + d.getUTCDate();
  }
  function tripDay(iso) { const i = S.bundle ? S.bundle.trip.dates.indexOf(iso) : -1; return i === -1 ? 0 : i + 1; }

  // ------------------------------------------------------------ saved on this phone
  const store = {
    get: function (k) { try { const v = localStorage.getItem(PREFIX + k); return v == null ? null : JSON.parse(v); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(PREFIX + k, JSON.stringify(v)); return true; } catch (e) { Health.note('Save on this phone', e); return false; } },
    del: function (k) { try { localStorage.removeItem(PREFIX + k); } catch (e) { /* storage blocked */ } },
    wipe: function () {
      try {
        const keys = [];
        for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
        keys.forEach(function (k) { if (k && k.indexOf(PREFIX) === 0) localStorage.removeItem(k); });
      } catch (e) { /* storage blocked */ }
    }
  };
  /** Whose data this is on this phone: the key from their link. */
  function owner() { return S.cred ? S.cred.k : ''; }
  function saveData() { S.saved = store.set('data', { u: owner(), dataV: S.dataV, bundle: S.bundle }); }
  function saveLive() { store.set('live', { u: owner(), liveV: S.liveV, night: S.live.night, rooms: S.live.rooms, med: S.live.med, titles: S.live.titles, titleV: S.live.titleV, sent: S.sent }); }
  function saveMeta() { store.set('meta', { u: owner(), user: S.user, tz: S.tz, lastOk: S.lastOk, skew: S.skew, games: S.games, play: S.play, scores: S.scores, boards: S.boards, support: S.support }); }
  function savePrefs() { store.set('prefs', S.prefs); }
  function saveOutbox() {
    if (!store.set('outbox', { u: owner(), list: S.outbox })) {
      toast('This phone couldn\'t save that tap. Keep the app open until it syncs.', 'warn');
    }
  }
  // Saved right away on every tap: the phone may be locked a moment later.
  function saveRc() { store.set('rc', { u: owner(), present: S.rc.present, type: S.rc.type, value: S.rc.value }); }

  function loadSaved() {
    const own = function (x) { return x && x.u === owner(); };
    const share = store.get('share');
    if (own(share)) { Share.on = !!share.on; Share.off = !!share.off; Share.last = share.last || 0; }
    const ob = store.get('outbox');
    if (own(ob) && Array.isArray(ob.list)) S.outbox = ob.list;
    const rc = store.get('rc');
    if (own(rc)) S.rc = { present: dict(rc.present), type: rc.type || '', value: rc.value || '' };
    const meta = store.get('meta');
    if (own(meta)) { S.user = meta.user || null; S.tz = meta.tz || S.tz; S.lastOk = meta.lastOk || 0; S.skew = meta.skew || 0; S.games = meta.games || {}; S.play = meta.play || ''; S.scores = meta.scores || null; S.boards = meta.boards || null; S.support = meta.support || ''; saveGames(); }
    const data = store.get('data');
    if (own(data) && data.bundle) { S.bundle = data.bundle; S.dataV = data.dataV || ''; S.saved = true; }
    const live = store.get('live');
    if (own(live)) {
      S.live = { night: live.night || '', rooms: live.rooms || [], med: live.med || [], titles: live.titles || [], titleV: live.titleV || '' };
      S.liveV = live.liveV || '';
      S.sent = Array.isArray(live.sent) ? live.sent : [];
    }
    resetFormatters();
  }

  // ------------------------------------------------------------ server calls
  /**
   * The only place that talks to the server. The body goes as plain text
   * because Apps Script can't answer the check browsers make before sending JSON.
   * health is what the phone tells the dashboard about itself. See shared/health.js.
   */
  function callServer(cred, req, timeout) {
    const health = Health.report({ saved: Offline.ready && S.saved, waiting: S.outbox.length });
    req = Object.assign({ health: health }, req);
    const ctl = new AbortController();
    const timer = setTimeout(function () { ctl.abort(); }, timeout || TIMING.timeout);
    return fetch(SERVER, { method: 'POST', body: JSON.stringify({ cred: cred, req: req }), credentials: 'omit', cache: 'no-store', signal: ctl.signal })
      .then(function (r) { return r.json(); })
      .then(function (res) { if (res && res.ok) Health.sent(req.health); return res; })
      .catch(function (err) { Health.noteCall('Reach the server', err); throw err; })
      .finally(function () { clearTimeout(timer); });
  }

  function isLiveView() { return S.view === 'meds' || (S.view === 'checks' && S.checksMode === 'rooms'); }

  function nextDelay() {
    const eco = !!S.prefs.eco;
    if (S.outbox.length) return Sync.fails ? Math.min(60000, 5000 * Math.pow(2, Sync.fails - 1)) : 1500;
    if (Sync.fails) return Math.min(eco ? 180000 : 90000, 10000 * Math.pow(2, Sync.fails - 1));
    return isLiveView() ? (eco ? TIMING.liveEco : TIMING.live) : (eco ? TIMING.idleEco : TIMING.idle);
  }

  function schedule(ms) {
    clearTimeout(Sync.timer);
    if (document.hidden || !S.cred || S.stopped) return;
    Sync.timer = setTimeout(function () { syncNow({}); }, ms == null ? nextDelay() : ms);
  }

  function syncSoon() {
    clearTimeout(Sync.soon);
    Sync.soon = setTimeout(function () { syncNow({}); }, 300);
  }

  function syncNow(opts) {
    opts = opts || {};
    if (!S.cred || S.stopped) return Promise.resolve();
    if (Sync.busy) { Sync.again = Object.assign(Sync.again || {}, opts); return Promise.resolve(); }
    Sync.busy = true;
    Sync.lastTry = Date.now();
    clearTimeout(Sync.timer);
    spinRefresh(!!opts.force);
    updateStatus();

    const batch = S.outbox.slice(0, TIMING.batch);
    batch.forEach(function (e) { Sync.inflight[e.id] = 1; });
    const wantData = !!(opts.force || opts.checkData || !S.bundle || Date.now() - Sync.lastData > TIMING.dataEvery);
    const med = S.live.med;
    const req = {
      dataV: S.bundle ? S.dataV : '',
      checkData: wantData,
      force: !!opts.force,
      liveV: S.liveV || '',
      medCursor: med.length && !Sync.medFull ? { n: med.length, lastId: med[med.length - 1].id } : null,
      titleV: S.live.titleV || '',
      split: true, // the scores come by themselves. See loadScores.
      outbox: batch
    };
    const spot = Share.spot;
    if (Share.off) req.spotOff = true;
    else if (spot) req.spot = spot;

    return callServer(S.cred, req).then(function (res) {
      if (!res || res.ok !== true) {
        if (res && res.code === 'AUTH') { signOut('removed'); return; }
        throw new Error(res && res.msg ? res.msg : 'The server had a problem.');
      }
      const progress = applySync(res, wantData, batch);
      shareSent(res, spot);
      // The server answered but didn't save anything we sent: back off instead of retrying every second.
      if (batch.length && !progress) { Sync.fails++; Sync.why = 'stuck'; }
      else { Sync.fails = 0; Sync.why = ''; }
      if (wantData) Sync.lastData = Date.now();
      if (opts.force) toast('Up to date', 'ok');
      if (wantData) loadScores(!!opts.force);
      flushOrphan();
    }).catch(function (err) {
      Sync.fails++;
      Sync.why = 'net';
      if (window.console) console.warn('Sync failed: ' + (err && err.message || err));
      if (opts.force) toast(navigator.onLine === false ? 'No signal. Showing what\'s saved on this phone.' : 'Couldn\'t reach the server. It will keep trying.', 'warn');
      if (!S.bundle) splashError();
    }).then(function () {
      Sync.busy = false;
      Sync.inflight = dict();
      spinRefresh(false);
      updateStatus();
      if (S.stopped) return;
      if (Sync.again) { const a = Sync.again; Sync.again = null; syncNow(a); }
      else schedule();
    });
  }

  let scoresAt = 0; // when this phone last asked
  /** Gets the games' scores on their own, so a dose never waits for them to be read. */
  function loadScores(now) {
    if (!now && Date.now() - scoresAt < TIMING.scoresEvery) return;
    scoresAt = Date.now();
    askScores({}).catch(function () { scoresAt = 0; }); // tries again with the next roster check
  }
  function askScores(more) {
    const who = owner();
    return callServer(S.cred, Object.assign({ health: null, scoresOnly: true, dataV: 'skip', liveV: S.liveV }, more), TIMING.scoresTimeout).then(function (res) {
      if (!res || res.ok !== true) throw new Error(res && res.msg || 'The server had a problem.');
      if (S.stopped || owner() !== who) return false; // someone else opened the app meanwhile
      const before = JSON.stringify(S.scores && S.scores.trip);
      if (res.scores) S.scores = res.scores;
      if (res.boards) S.boards = res.boards;
      saveMeta();
      if (JSON.stringify(S.scores && S.scores.trip) !== before) { // the games' switch or the demo day changed
        Games.setTrip(tripDates());
        if (S.ix) render(S.view);
      }
      return !!res.boards;
    });
  }

  /** Applies a sync answer. Returns true if the server took any of the taps we sent. */
  function applySync(res, wantData, batch) {
    S.skew = res.now - Date.now();
    if (res.tz && res.tz !== S.tz) { S.tz = res.tz; resetFormatters(); }
    const userChanged = !S.user || !res.user || JSON.stringify(S.user) !== JSON.stringify(res.user);
    S.user = res.user;
    if (res.games) { S.games = res.games; S.play = res.play || ''; S.support = res.support || ''; saveGames().then(function () { return Games.setPaused(res.paused); }).then(Games.prepare); }
    S.lastOk = nowMs();

    const accepted = dict();
    const done = dict();
    (res.accepted || []).forEach(function (id) { accepted[id] = 1; done[id] = 1; });
    (res.rejected || []).forEach(function (r) { done[r.id] = 1; });
    if (res.rejected && res.rejected.length) {
      toast(plural(res.rejected.length, 'tap') + ' couldn\'t be saved and ' + (res.rejected.length === 1 ? 'was' : 'were') + ' dropped. Please log ' + (res.rejected.length === 1 ? 'it' : 'them') + ' again.', 'warn');
    }
    const before = S.outbox.length;
    const name = S.user ? S.user.name : '';
    S.outbox = S.outbox.filter(function (e) {
      if (!done[e.id]) return true;
      if (accepted[e.id]) S.sent.push(Object.assign({}, e, { by: name, acc: Date.now() }));
      return false;
    });
    const outboxChanged = S.outbox.length !== before;
    if (outboxChanged) saveOutbox();

    let dataChanged = false;
    if (res.bundle) {
      try {
        S.bundle = JSON.parse(res.bundle);
        S.dataV = res.dataV;
        dataChanged = true;
        saveData();
      } catch (e) { if (window.console) console.warn(e); Health.note('Read the trip data', e); }
    } else if (res.dataV && S.dataV && res.dataV !== S.dataV && !wantData) {
      Sync.lastData = 0; // someone refreshed the roster: ask for it next time
    }

    let liveOk = true;
    if (res.live) {
      const L = res.live;
      S.live.med = L.medFrom > 0 ? S.live.med.slice(0, L.medFrom).concat(L.med || []) : (L.med || []);
      S.live.rooms = L.rooms || [];
      S.live.night = L.night || '';
      if (L.titles) { S.live.titles = L.titles; S.live.titleV = L.titleV || ''; }
      if (typeof L.medTotal === 'number' && S.live.med.length !== L.medTotal) {
        liveOk = false; // pieces don't add up: ask for the whole log next time
      }
      Sync.medFull = !liveOk;
    }
    if (res.liveV) S.liveV = liveOk ? res.liveV : '';
    const sentBefore = S.sent.length;
    if (S.sent.length) {
      const have = dict();
      S.live.med.forEach(function (e) { have[e.id] = 1; });
      S.live.rooms.forEach(function (e) { have[e.id] = 1; });
      S.live.titles.forEach(function (e) { if (e.id) have[e.id] = 1; });
      S.sent = S.sent.filter(function (e) { return !have[e.id] && Date.now() - e.acc < 1800000; });
    }
    if (res.live || outboxChanged || S.sent.length !== sentBefore) saveLive();
    saveMeta();
    renderOffline();

    shareIfDue();

    const progress = !batch.length || batch.some(function (e) { return done[e.id]; });
    if (!S.bundle) return progress;
    if (dataChanged || !S.ix) buildIndex();
    else if (userChanged) indexUser();
    const splash = $('splash');
    if (splash && !splash.classList.contains('hidden')) { showView(S.view); hideSplash(); }
    if (dataChanged || userChanged || res.live || outboxChanged) refreshAfterChange();
    return progress;
  }

  /** Taps left on this phone by a chaperone who used it before. They're sent under that person's link. */
  function flushOrphan() {
    const o = store.get('orphan');
    if (!o || !o.cred || !Array.isArray(o.list) || !o.list.length) return;
    callServer(o.cred, { health: null, dataV: 'skip', liveV: S.liveV, outbox: o.list.slice(0, TIMING.batch) }).then(function (res) {
      if (!res || res.ok !== true) { if (res && res.code === 'AUTH') store.del('orphan'); return; }
      const done = dict();
      (res.accepted || []).forEach(function (id) { done[id] = 1; });
      (res.rejected || []).forEach(function (r) { done[r.id] = 1; });
      o.list = o.list.filter(function (e) { return !done[e.id]; });
      if (o.list.length) store.set('orphan', o);
      else store.del('orphan');
    }).catch(function () { /* try again after the next sync */ });
  }

  function refreshAfterChange() {
    foldMeds();
    render(S.view);
    updateBadges();
  }

  // ------------------------------------------------------------ indexes built from the trip data
  function buildIndex() {
    const b = S.bundle;
    const ix = { stu: dict(), meds: dict(), noMeds: dict(), rooms: dict(), roomList: [], buses: [], prnKeys: [], schedKeys: [], mine: [] };
    b.students.forEach(function (s) { ix.stu[s.k] = s; });
    b.meds.forEach(function (m) { (ix.meds[m.k] || (ix.meds[m.k] = [])).push(m); });
    b.noMeds.forEach(function (n) { (ix.noMeds[n.k] || (ix.noMeds[n.k] = [])).push(n.txt); });
    b.students.forEach(function (s) {
      if (!s.rk) return;
      const r = ix.rooms[s.rk] || (ix.rooms[s.rk] = { rk: s.rk, students: [], g: dict() });
      r.students.push(s);
      r.g[s.g || '?'] = 1;
    });
    ix.roomList = Object.keys(ix.rooms).sort(cmp).map(function (k) {
      const r = ix.rooms[k];
      r.gender = r.g.boy && r.g.girl ? 'mixed' : r.g.boy ? 'boy' : r.g.girl ? 'girl' : '';
      r.students.sort(SORTS.first);
      return r;
    });
    const buses = dict();
    b.students.forEach(function (s) { const k = busKey(s.bus); if (k) buses[k] = 1; });
    ix.buses = Object.keys(buses).sort(cmp);
    Object.keys(ix.meds).forEach(function (k) {
      const ms = ix.meds[k];
      if (ms.some(function (m) { return m.sl.indexOf('PRN') !== -1; })) ix.prnKeys.push(k);
      if (ms.some(function (m) { return m.sl.some(function (x) { return x !== 'PRN'; }); })) ix.schedKeys.push(k);
    });
    S.ix = ix;
    indexUser();
  }
  function indexUser() {
    const name = S.user ? S.user.name : '';
    S.ix.mine = name ? S.bundle.students.filter(function (s) { return s.c === name; }).sort(SORTS.first) : [];
  }

  function flags(s) {
    return { al: !!s.al, meds: !!(s.mf || S.ix.meds[s.k]), no: !!S.ix.noMeds[s.k] };
  }
  function flagIcons(s) {
    const f = flags(s);
    return (f.al ? ic('triangle-exclamation', 'text-red-500') : '') +
      (f.meds ? ic('pills', 'text-purple-500') : '') +
      (f.no ? ic('ban', 'text-rose-500') : '');
  }
  function roommates(s) {
    const r = s.rk ? S.ix.rooms[s.rk] : null;
    return r ? r.students.filter(function (x) { return x.k !== s.k; }) : [];
  }
  function slotOrder(key) {
    if (key === 'PRN') return 1e6;
    const i = S.bundle.slots.findIndex(function (x) { return x.key === key; });
    return i === -1 ? 1e5 : i;
  }
  function studentSlots(s) {
    const set = dict();
    (S.ix.meds[s.k] || []).forEach(function (m) { m.sl.forEach(function (x) { set[x] = 1; }); });
    return Object.keys(set).sort(function (a, b) { return slotOrder(a) - slotOrder(b); });
  }
  function slotTheme(key) {
    const u = String(key).toUpperCase();
    if (u === 'PRN') return 'bg-emerald-100 text-emerald-800';
    if (u === 'AM' || /MORNING|BREAKFAST/.test(u)) return 'bg-amber-100 text-amber-800';
    if (/LUNCH|NOON|MIDDAY/.test(u)) return 'bg-sky-100 text-sky-800';
    if (u === 'PM' || /BED|NIGHT|EVENING|DINNER/.test(u)) return 'bg-indigo-100 text-indigo-800';
    return 'bg-purple-100 text-purple-800';
  }
  function slotIcon(key) {
    const u = String(key).toUpperCase();
    if (u === 'PRN') return 'kit-medical';
    if (u === 'AM' || /MORNING|BREAKFAST/.test(u)) return 'sun';
    if (/LUNCH|NOON|MIDDAY|DINNER/.test(u)) return 'utensils';
    if (u === 'PM' || /BED|NIGHT|EVENING/.test(u)) return 'moon';
    return 'clock';
  }
  function slotBadge(key) {
    return '<span class="' + slotTheme(key) + ' px-1.5 py-0.5 rounded-md text-[10px] font-extrabold tracking-wide whitespace-nowrap">' + esc(key) + '</span>';
  }

  // ------------------------------------------------------------ med log (what's been given)
  /** Every med entry this phone knows about: the server's log, then taps on their way. */
  function medEntries() {
    const name = S.user ? S.user.name : '';
    const seen = dict();
    const all = [];
    const add = function (e) { if (!seen[e.id]) { seen[e.id] = 1; all.push(e); } };
    S.live.med.forEach(add);
    S.sent.forEach(function (e) { if (e.t === 'med') add(e); });
    S.outbox.forEach(function (e) { if (e.t === 'med') add(Object.assign({ by: name, pending: true }, e)); });
    return all;
  }
  function foldMeds() {
    const all = medEntries();
    const undone = dict();
    all.forEach(function (e) { if (e.x === 'U' && e.u) undone[e.u] = 1; });
    const given = dict();
    const prnLast = dict();
    const prnDay = dict();
    all.forEach(function (e) {
      if (e.x === 'U' || undone[e.id]) return;
      const k = e.k || nameKey(e.n);
      const slot = String(e.s || '').toUpperCase();
      const mk = medKey(e.m);
      const g = k + '|' + e.d + '|' + slot + '|' + mk;
      if (!given[g] || given[g].at < e.at) given[g] = e;
      if (slot === 'PRN') {
        const p = k + '|' + mk;
        if (!prnLast[p] || prnLast[p].at < e.at) prnLast[p] = e;
        prnDay[p + '|' + e.d] = (prnDay[p + '|' + e.d] || 0) + 1;
      }
    });
    S.fold = { given: given, prnLast: prnLast, prnDay: prnDay };
  }
  function givenFor(k, d, slot, med) {
    return S.fold.given[k + '|' + d + '|' + String(slot).toUpperCase() + '|' + medKey(med)] || null;
  }
  function prnLast(k, med) { return S.fold.prnLast[k + '|' + medKey(med)] || null; }
  function prnCount(k, med, d) { return S.fold.prnDay[k + '|' + medKey(med) + '|' + d] || 0; }

  /** Is this med given on this date? m.wd lists its weekdays; none = every day. */
  function onDay(m, d) { return !m.wd || !isIso(d) || m.wd.indexOf(new Date(d + 'T12:00:00Z').getUTCDay()) !== -1; }
  /** Show this med for this day and slot: it's given that day, or a dose was already logged then. */
  function medOn(k, m, d, slot) {
    if (m.sl.indexOf(slot) === -1) return false;
    if (onDay(m, d)) return true;
    return slot === 'PRN' ? prnCount(k, m.m, d) > 0 : !!givenFor(k, d, slot, m.m);
  }
  /** "Only Mon, Wed" when a med isn't given every trip day; '' otherwise. */
  function daysNote(m) {
    if (!m.wd || !S.bundle) return '';
    const dates = S.bundle.trip.dates.filter(isIso);
    const on = dates.filter(function (d) { return onDay(m, d); });
    if (!dates.length || on.length === dates.length) return '';
    if (!on.length) return 'Not given on any trip day';
    return 'Only ' + on.map(function (d) { return WD[new Date(d + 'T12:00:00Z').getUTCDay()]; }).join(', ');
  }

  function currentSlot(isToday) {
    const slots = S.bundle.slots;
    if (!slots.length) return '';
    if (!isToday) return slots[0].key;
    const m = minuteOfDay(nowMs());
    let cur = slots[0].key;
    slots.forEach(function (x) { if (x.start <= m) cur = x.key; });
    return cur;
  }
  function medBusChoice() {
    const opts = busOptions();
    const v = S.prefs.medBus;
    return opts.some(function (o) { return o[0] === v; }) ? v : opts[0][0];
  }
  function busOptions() {
    const opts = [];
    const mine = busKey(S.user && S.user.bus);
    if (mine) opts.push(['mine', 'My bus (' + mine + ')']);
    opts.push(['all', 'All buses']);
    S.ix.buses.forEach(function (k) { opts.push([k, 'Bus ' + k]); });
    return opts;
  }
  function medBusKey() {
    const v = medBusChoice();
    if (v === 'all') return '';
    if (v === 'mine') return busKey(S.user && S.user.bus);
    return v;
  }
  function passBus(s, bk) { return !bk || busKey(s.bus) === bk; }
  function medSearch() { return $('med-q').value.trim().toLowerCase(); }
  function searchText(s) {
    return (s.n + ' ' + s.f + ' ' + s.l + ' room ' + s.rk + ' rm ' + s.rm + ' bus ' + s.bus + ' ' + s.c).toLowerCase();
  }
  function dueRows(d, slot, bk, q) {
    const rows = [];
    S.ix.schedKeys.forEach(function (k) {
      const s = S.ix.stu[k];
      if (!s || !passBus(s, bk) || (q && searchText(s).indexOf(q) === -1)) return;
      const meds = S.ix.meds[k].filter(function (m) { return medOn(k, m, d, slot); });
      if (!meds.length) return;
      const given = meds.map(function (m) { return givenFor(k, d, slot, m.m); });
      rows.push({ s: s, meds: meds, given: given, done: given.every(Boolean), some: given.some(Boolean) });
    });
    rows.sort(function (a, b) { return (a.done - b.done) || SORTS.first(a.s, b.s); });
    return rows;
  }
  function dueSummary() {
    if (!S.bundle || !S.bundle.slots.length) return null;
    const t = today();
    if (S.bundle.trip.dates.indexOf(t) === -1) return null;
    const slot = currentSlot(true);
    const rows = dueRows(t, slot, medBusKey(), '');
    return { slot: slot, total: rows.length, left: rows.filter(function (r) { return !r.done; }).length };
  }

  // ------------------------------------------------------------ room checks (tonight)
  function roomState() {
    const night = nightKey(nowMs());
    const map = dict();
    const add = function (e, pending) {
      const cur = map[e.room];
      if (!cur || cur.at <= e.at) map[e.room] = { st: e.st, at: e.at, by: e.by, pending: pending };
    };
    if (S.live.night === night) S.live.rooms.forEach(function (e) { add(e, false); });
    S.sent.forEach(function (e) {
      if (e.t === 'room' && nightKey(e.at) === night) add(e, false);
    });
    const name = S.user ? S.user.name : '';
    S.outbox.forEach(function (e) {
      if (e.t === 'room' && nightKey(e.at) === night) add({ room: e.room, st: e.st, at: e.at, by: name }, true);
    });
    return map;
  }
  function myRooms() {
    const set = dict();
    S.ix.mine.forEach(function (s) { if (s.rk) set[s.rk] = 1; });
    return set;
  }
  function roomFilter() {
    const mine = Object.keys(myRooms()).length;
    let f = S.roomFilter || S.prefs.roomFilter || '';
    if (f === 'mine' && !mine) f = '';
    if (!f) {
      const rc = S.user ? S.user.rc : 'both';
      f = rc === 'boys' ? 'boys' : rc === 'girls' ? 'girls' : 'all';
    }
    return f;
  }
  function passRoom(r, f, mine) {
    if (f === 'mine') return !!mine[r.rk];
    if (f === 'boys') return r.gender !== 'girl';
    if (f === 'girls') return r.gender !== 'boy';
    return true;
  }

  // ------------------------------------------------------------ outbox
  function queue(e) {
    S.outbox.push(e);
    saveOutbox();
    refreshAfterChange();
    updateStatus();
    syncSoon();
  }

  // ------------------------------------------------------------ views
  const RENDER = {
    home: renderHome, roster: renderRoster, itinerary: renderItin,
    contacts: renderContacts, meds: renderMeds, checks: renderChecks, games: renderGames
  };
  function render(v) {
    if (!S.bundle || !S.ix) return;
    try { RENDER[v](); } catch (e) { if (window.console) console.error(e); Health.note('Show ' + v, e); }
  }
  function showView(v) {
    if (!RENDER[v]) v = 'home';
    // Coming back to Meds later: jump to whatever is due now, not the day and time picked earlier.
    if (v === 'meds' && S.view !== 'meds' && Date.now() - S.medPickAt > 600000) { S.medDate = ''; S.medSlot = ''; }
    if (v === 'itinerary') S.itinDate = ''; // open on today, not the day picked earlier
    S.view = v;
    Array.prototype.forEach.call(document.querySelectorAll('.view'), function (el) {
      el.classList.toggle('active', el.id === 'view-' + v);
    });
    highlightNav();
    render(v);
    window.scrollTo(0, 0);
    if (v === 'itinerary') showNow();
    if (isLiveView() && Date.now() - Sync.lastTry > 15000) syncNow({});
    else schedule();
  }
  const NAV_ON = {
    roster: 'text-emerald-700 bg-emerald-50', itinerary: 'text-amber-700 bg-amber-50',
    contacts: 'text-rose-700 bg-rose-50', meds: 'text-purple-700 bg-purple-50'
  };
  function highlightNav() {
    Array.prototype.forEach.call(document.querySelectorAll('.nav-btn'), function (b) {
      const v = b.getAttribute('data-view');
      b.className = 'nav-btn relative w-full h-full flex flex-col items-center justify-center gap-1.5 rounded-2xl transition-colors ' + (v === S.view ? NAV_ON[v] : 'text-slate-400');
    });
    const on = S.view === 'home';
    document.querySelector('.nav-home').className = 'nav-home absolute -top-5 w-16 h-16 border-[6px] border-white rounded-full flex items-center justify-center shadow-md bg-white';
    document.querySelector('.nav-home img').className = 'w-full h-full rounded-full transition-all ' + (on ? '' : 'grayscale opacity-50');
    document.querySelector('.nav-home-label').className = 'nav-home-label text-[11px] font-extrabold leading-none ' + (on ? 'text-blue-700' : 'text-slate-400');
  }
  function setSeg(selector, attr, value) {
    Array.prototype.forEach.call(document.querySelectorAll(selector), function (b) {
      const on = b.getAttribute(attr) === value;
      b.classList.toggle('bg-white', on);
      b.classList.toggle('shadow-sm', on);
      b.classList.toggle('text-gray-900', on);
      b.classList.toggle('text-gray-500', !on);
    });
  }
  function updateBadges() {
    const badge = $('nav-med-badge');
    if (!badge || !S.ix) return;
    const due = dueSummary();
    if (due && due.left) { badge.textContent = due.left; badge.classList.remove('hidden'); }
    else badge.classList.add('hidden');
  }

  // ---- shared pieces
  function nameChip(s) {
    const f = flags(s);
    const any = f.al || f.meds || f.no;
    return '<button type="button" data-act="student" data-k="' + esc(s.k) + '" class="bg-white text-slate-800 rounded-xl px-3 py-1.5 text-sm font-bold inline-flex items-center gap-1.5 shadow-sm border ' + (any ? 'border-slate-200' : 'border-white') + ' active:scale-95 transition-transform">' +
      esc(shortName(s)) + (any ? '<span class="inline-flex gap-1">' + flagIcons(s) + '</span>' : '') + '</button>';
  }
  function roomGroups(list) {
    const groups = dict();
    const order = [];
    list.forEach(function (s) {
      const k = s.rk || 'TBD';
      if (!groups[k]) { groups[k] = []; order.push(k); }
      groups[k].push(s);
    });
    order.sort(cmp);
    return order.map(function (k) {
      const r = S.ix.rooms[k];
      const g = r ? r.gender : '';
      const box = g === 'girl' ? 'bg-pink-50 border-pink-200' : g === 'boy' ? 'bg-sky-50 border-sky-200' : 'bg-slate-50 border-slate-200';
      const label = g === 'girl' ? 'text-pink-600' : g === 'boy' ? 'text-sky-600' : 'text-slate-600';
      return '<div class="' + box + ' border rounded-2xl p-3 mb-3 last:mb-0">' +
        '<div class="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider ' + label + ' mb-2.5 ml-1">' + ic('door-closed') + ' Room ' + esc(k) + '</div>' +
        '<div class="flex flex-wrap gap-2">' + groups[k].map(nameChip).join('') + '</div></div>';
    }).join('');
  }

  // ---- HOME
  function renderHome() {
    const u = S.user || {};
    $('me-name').textContent = u.name || '';
    $('me-role').textContent = u.role || '';
    const mine = S.ix.mine;
    const bk = busKey(u.bus);
    const onBus = bk ? S.bundle.students.filter(function (s) { return busKey(s.bus) === bk; }).length : 0;
    let m = '';
    if (mine.length || bk) {
      m = '<div class="grid grid-cols-2 gap-3 mt-4">' +
        '<div class="bg-gray-50 p-4 rounded-2xl border border-gray-100"><p class="text-xs text-gray-500 uppercase tracking-wider font-bold mb-1">My Students</p><p class="text-3xl font-extrabold text-gray-800">' + mine.length + '</p></div>' +
        '<div class="bg-gray-50 p-4 rounded-2xl border border-gray-100 relative"><p class="text-xs text-gray-500 uppercase tracking-wider font-bold mb-1">Bus</p><p class="text-3xl font-extrabold text-gray-800">' + esc(u.bus || '-') + '</p>' +
          (onBus ? '<span class="absolute bottom-4 right-4 bg-gray-200/80 text-gray-700 text-xs font-bold px-2.5 py-1 rounded-lg inline-flex items-center gap-1.5">' + ic('users') + onBus + '</span>' : '') + '</div>' +
        '</div>';
    }
    $('me-metrics').innerHTML = m;
    $('me-rooms').innerHTML = mine.length ? '<div class="mt-4 pt-4 border-t border-gray-100">' + roomGroups(mine) + '</div>' : '';
    renderHomeCheck();
    renderShare();
    renderQuick();
    renderRotator();
  }

  /** Nurses and admins only: a quiet line at the bottom of Home. */
  function renderHomeCheck() {
    const el = $('home-check');
    if (!S.user || !S.user.elevated) { el.innerHTML = ''; return; }
    const c = S.bundle.check || [];
    const nErr = c.filter(function (x) { return x.lvl === 'error'; }).length;
    const nWarn = c.filter(function (x) { return x.lvl === 'warn'; }).length;
    const icon = nErr ? ic('ban', 'text-red-500') : nWarn ? ic('triangle-exclamation', 'text-amber-500') : ic('circle-check', 'text-emerald-500');
    const text = nErr || nWarn ? [nErr ? plural(nErr, 'problem') : '', nWarn ? plural(nWarn, 'warning') : ''].filter(Boolean).join(', ') : 'all good';
    el.innerHTML = '<button data-act="data-check" class="inline-flex items-center gap-2 text-sm font-medium text-gray-500 px-4 py-2">' + icon + ' Data check: ' + text + '</button>';
  }

  /** The line at the bottom of Home that says whether the app will open with no signal. */
  function renderOffline() {
    const el = $('home-offline');
    const on = Offline.ready && S.saved;
    const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) && !navigator.standalone;
    let text = '';
    if (on) text = 'Saved on this phone.' + (iphone ? ' If you add it to your Home Screen, open it from there once on wifi too.' : '');
    else if (Offline.failed || (Offline.ready && S.bundle && !S.saved)) text = 'This phone couldn\'t save the app, so it needs a signal to open. Private browsing or full storage can cause this.';
    else if (S.bundle) text = 'Saving the app to this phone…';
    el.innerHTML = text ? ic(on ? 'circle-check' : 'triangle-exclamation', (on ? 'text-emerald-500' : 'text-amber-500') + ' mr-1') + ' ' + esc(text) : '';
  }
  function renderQuick() {
    const due = dueSummary();
    const tile = function (attrs, icon, color, label, extra) {
      return '<button ' + attrs + ' class="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 flex flex-col items-center justify-center gap-3 active:scale-95 transition-transform relative">' +
        '<span class="text-3xl ' + color + '">' + ic(icon) + '</span><span class="text-base font-bold text-gray-700">' + label + '</span>' + (extra || '') + '</button>';
    };
    let h = tile('data-act="open-checks" data-mode="headcount"', 'clipboard-check', 'text-blue-600', 'Roll Call');
    h += tile('data-act="open-checks" data-mode="rooms"', 'door-closed', 'text-indigo-500', 'Room Checks');
    let badge = '';
    if (due && due.total) {
      badge = due.left
        ? '<span class="absolute top-3 right-3 bg-purple-600 text-white text-[11px] font-extrabold px-2 py-0.5 rounded-full">' + due.left + ' left</span>'
        : '<span class="absolute top-3 right-3 bg-emerald-100 text-emerald-700 text-[11px] font-extrabold px-2 py-0.5 rounded-full">Done</span>';
    }
    h += tile('data-act="open-meds-due"', 'pills', 'text-purple-600', 'Meds Due', badge);
    h += tile('data-act="title-pick"', 'award', 'text-amber-500', 'Give a Title');

    const dials = [];
    S.bundle.chaps.concat(S.bundle.contacts).forEach(function (c) {
      if (c.qd && telHref(c.ph)) dials.push(c);
    });
    const dialBtn = function (c, i, big) {
      const color = ['text-amber-500', 'text-emerald-600', 'text-sky-600', 'text-rose-500'][i % 4];
      return '<a href="' + esc(telHref(c.ph)) + '" class="bg-white rounded-2xl shadow-sm border border-gray-100 flex items-center justify-center gap-2.5 active:scale-95 transition-transform ' + (big ? 'p-5 flex-col' : 'flex-1 py-2') + '">' +
        '<span class="' + (big ? 'text-3xl ' : 'text-xl ') + color + '">' + ic(i % 2 ? 'user-nurse' : 'person-running') + '</span><span class="' + (big ? 'text-base' : 'text-sm') + ' font-bold text-gray-700">' + esc(c.qd) + '</span></a>';
    };
    if (dials.length === 1) h += dialBtn(dials[0], 0, true);
    else if (dials.length === 2) h += '<div class="flex flex-col gap-3">' + dialBtn(dials[0], 0) + dialBtn(dials[1], 1) + '</div>';
    else dials.forEach(function (c, i) { h += dialBtn(c, i, true); });
    $('quick').innerHTML = h;
  }

  // ---- the ticker. What it says and when comes from shared/ticker.js.
  const Rot = { i: 0, timer: 0, slides: [], turn: TripTicker.firstTurn(Date.now()) };
  function renderRotator() {
    fillRotator();
    if (Rot.i >= Rot.slides.length) Rot.i = 0;
    const el = $('rotator-slide');
    el.innerHTML = Rot.slides[Rot.i] || '';
    el.style.opacity = '1';
    clearTimeout(Rot.timer);
    waitForNext();
  }
  /** Works out what to show right now. Runs each time around, so it follows the clock. */
  function fillRotator() {
    const dates = S.bundle.trip.dates.filter(isIso);
    const start = dates[0] || '';
    const ms = nowMs();
    const old = S.scores && ms - S.scores.at > 30 * 60000;
    const slides = TripTicker.build({
      audience: 'chaperone', date: dayKey(ms), hour: minuteOfDay(ms) / 60,
      tripStart: start, days: dates.length, events: itinEvents(), bus: S.user && S.user.bus,
      scores: S.scores && S.scores.games, scoresNote: old ? 'as of ' + dayLabel(dayKey(S.scores.at)).slice(0, 3) + ' ' + clockText(S.scores.at) : '',
      stats: S.scores && S.scores.stats, lines: S.scores && S.scores.lines, alerts: S.scores && S.scores.alerts, sky: S.sky,
      turn: Rot.turn
    }).map(tickerSlide).filter(Boolean);
    (S.bundle.msgs || []).forEach(function (m) {
      slides.push('<p class="text-slate-800 text-center font-bold text-lg leading-snug w-full px-3 whitespace-pre-line">' + linkify(m) + '</p>');
    });
    Rot.slides = slides;
    $('rotator').classList.toggle('hidden', !slides.length);
  }
  /** One message as HTML. */
  function tickerSlide(m) {
    if (m.kind === 'weather') return S.weather;
    const board = m.places && m.places.map(function (p, i) {
      return '<p class="text-slate-800 font-bold leading-snug">' + (i + 1) + '. ' + esc(p.name) + (p.score ? ' <span class="text-blue-600">' + esc(p.score) + '</span>' : '') + '</p>';
    }).join('');
    const look = {
      plan: ['clock', 'text-amber-500', { now: 'Now', next: 'Up next', later: 'Later' }[m.state]],
      fact: ['building-columns', 'text-indigo-500', m.label], recap: ['map-location-dot', 'text-emerald-600', m.label],
      tomorrow: ['calendar-days', 'text-sky-600', m.label], players: ['gamepad', 'text-blue-600', m.label], buses: ['bus', 'text-blue-600', m.label],
      rival: ['bus', 'text-blue-600', m.label], champion: ['trophy', 'text-amber-500', m.label], fun: ['puzzle-piece', 'text-purple-600', m.label],
      live: ['bullhorn', 'text-red-600', m.label], today: ['calendar-days', 'text-emerald-600', m.label], alert: ['triangle-exclamation', 'text-amber-500', m.label],
      rain: ['cloud-rain', 'text-sky-600'], sunset: ['sun', 'text-orange-500'], moon: ['moon', 'text-indigo-500'],
      hello: ['sun', 'text-amber-500'], night: ['moon', 'text-indigo-500'], tip: ['circle-info', 'text-blue-500'],
      quiet: ['building-columns', 'text-slate-400'], countdown: ['calendar-days', 'text-sky-600']
    }[m.kind];
    const body = board || '<p class="text-slate-800 font-bold text-lg leading-snug">' + (m.kind === 'plan' ? esc((m.time ? m.time + ' · ' : '') + m.item) : esc(m.text)) + '</p>';
    return '<div class="w-full px-3 text-center">' +
      '<p class="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider mb-1"><span class="' + look[1] + (look[2] ? '' : ' text-2xl') + '">' + ic(look[0]) + '</span> ' + esc(look[2] || '') + (m.note ? ' ' + esc(m.note) : '') + '</p>' + body + '</div>';
  }
  function waitForNext() {
    if (Rot.slides.length > 1) Rot.timer = setTimeout(nextSlide, S.prefs.eco ? 15000 : TripTicker.readingTime($('rotator-slide').textContent));
  }
  function nextSlide() {
    if (S.view !== 'home' || document.hidden) { waitForNext(); return; }
    const el = $('rotator-slide');
    const swap = function () {
      Rot.i++;
      if (Rot.i >= Rot.slides.length) { Rot.i = 0; Rot.turn++; fillRotator(); }
      el.innerHTML = Rot.slides[Rot.i] || '';
      el.style.opacity = '1';
      waitForNext();
    };
    if (S.prefs.eco) { swap(); return; }
    el.style.opacity = '0';
    Rot.timer = setTimeout(swap, 450);
  }

  function weatherIcon(code) {
    if (code === 0) return ['sun', 'text-amber-500'];
    if (code === 1 || code === 2) return ['cloud-sun', 'text-sky-400'];
    if (code === 3) return ['cloud', 'text-gray-400'];
    if (code >= 45 && code <= 48) return ['smog', 'text-gray-400'];
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return ['cloud-rain', 'text-blue-500'];
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return ['snowflake', 'text-sky-300'];
    if (code >= 95 && code <= 99) return ['cloud-bolt', 'text-indigo-500'];
    return ['cloud', 'text-gray-400'];
  }
  function loadWeather() {
    if (S.weatherTried || !window.fetch) return;
    S.weatherTried = true;
    const ctl = window.AbortController ? new AbortController() : null;
    const t = setTimeout(function () { if (ctl) ctl.abort(); }, 8000);
    Promise.all(WEATHER.map(function (w) {
      return fetch(w[1], ctl ? { signal: ctl.signal } : {}).then(function (r) { return r.json(); });
    })).then(function (res) {
      clearTimeout(t);
      const cells = res.map(function (r, i) {
        const cw = r && r.current_weather;
        if (!cw || typeof cw.temperature !== 'number') throw new Error('no weather');
        const w = weatherIcon(cw.weathercode);
        return '<div class="flex flex-col items-center flex-1"><span class="text-4xl mb-2 ' + w[1] + '">' + ic(w[0]) + '</span>' +
          '<span class="text-4xl font-extrabold text-slate-800 leading-none">' + Math.round(cw.temperature) + '°</span>' +
          '<span class="text-[11px] font-bold text-slate-500 uppercase mt-2 tracking-wider">' + esc(WEATHER[i][0]) + '</span></div>';
      });
      S.sky = TripTicker.skyFrom(res[0]);
      S.weather = '<div class="w-full h-full flex justify-around items-center px-2">' + cells[0] + '<div class="w-px h-16 bg-blue-200"></div>' + cells[1] + '</div>';
      if (S.view === 'home' && S.ix) renderRotator();
    }).catch(function () { clearTimeout(t); });
  }

  // ---- ROSTER
  const SORTS = {
    first: function (a, b) { return cmp(a.f, b.f) || cmp(a.l, b.l); },
    last: function (a, b) { return cmp(a.l || a.f, b.l || b.f) || cmp(a.f, b.f); },
    room: function (a, b) { return cmp(a.rk || '\uffff', b.rk || '\uffff') || cmp(a.f, b.f); },
    bus: function (a, b) { return cmp(a.bus || '\uffff', b.bus || '\uffff') || cmp(a.f, b.f); },
    chap: function (a, b) { return cmp(a.c || '\uffff', b.c || '\uffff') || cmp(a.f, b.f); }
  };
  function renderRoster() {
    const q = $('roster-q').value.trim().toLowerCase();
    const all = S.bundle.students;
    const list = all.filter(function (s) { return !q || searchText(s).indexOf(q) !== -1; });
    list.sort(SORTS[$('roster-sort').value] || SORTS.first);
    $('roster-count').textContent = list.length === all.length ? plural(all.length, 'student') : list.length + ' of ' + plural(all.length, 'student');
    $('roster-list').innerHTML = list.length ? list.map(studentCard).join('') : empty('No students match that search.', 'magnifying-glass');
  }
  function studentCard(s) {
    const t = busTheme(s.bus);
    const f = flags(s);
    const mates = roommates(s);
    const meta = function (icon, text) { return '<span class="inline-flex items-center gap-1.5">' + ic(icon, t.icon) + esc(text) + '</span>'; };
    let h = '<div role="button" tabindex="0" data-act="student" data-k="' + esc(s.k) + '" class="cursor-pointer ' + t.bg + ' border-y border-r ' + t.border + ' border-l-[6px] ' + genderAccent(s.g) + ' rounded-2xl p-4 shadow-sm active:scale-[0.99] transition-transform">';
    h += '<div class="flex justify-between items-start gap-2"><h3 class="font-extrabold text-lg text-gray-900 leading-tight">' + esc(s.n) + '</h3><span class="inline-flex gap-1.5 text-lg flex-shrink-0">' + flagIcons(s) + '</span></div>';
    h += '<div class="text-sm font-bold text-gray-600 flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5">' + meta('bus', 'Bus ' + (s.bus || '?')) + meta('door-closed', 'Rm ' + (s.rk || '?')) + meta('user-tie', s.c || 'No chaperone') + '</div>';
    if (f.al) h += '<p class="mt-2 text-[13px] font-bold text-red-800 bg-red-100/70 border border-red-200 rounded-lg px-2 py-1 flex gap-1.5 items-start"><span class="text-red-600 mt-0.5">' + ic('triangle-exclamation') + '</span><span class="line-clamp-2">' + esc(s.al) + '</span></p>';
    if (f.no) h += '<p class="mt-1.5 text-[13px] font-bold text-rose-800 bg-rose-100/70 border border-rose-200 rounded-lg px-2 py-1 flex gap-1.5 items-start"><span class="text-rose-600 mt-0.5">' + ic('ban') + '</span><span class="line-clamp-2">Do not give: ' + esc(S.ix.noMeds[s.k].join('; ')) + '</span></p>';
    if (f.meds) {
      const slots = studentSlots(s);
      h += '<p class="mt-1.5 text-[13px] font-bold text-purple-800 bg-purple-100/70 border border-purple-200 rounded-lg px-2 py-1 flex gap-1.5 items-center flex-wrap"><span class="text-purple-600">' + ic('pills') + '</span>Meds' +
        (slots.length ? slots.map(slotBadge).join('') : '<span class="font-medium">on file</span>') + '</p>';
    }
    if (mates.length) h += '<p class="mt-2 text-xs text-gray-500 font-medium"><span class="font-extrabold text-gray-700 uppercase tracking-wider text-[10px] mr-1">Roommates</span>' + esc(mates.map(shortName).join(', ')) + '</p>';
    return h + '</div>';
  }

  // ---- STUDENT DETAILS
  function openStudent(k) {
    const s = S.ix.stu[k];
    if (!s) return;
    const meds = S.ix.meds[k] || [];
    const no = S.ix.noMeds[k] || [];
    const mates = roommates(s);
    const t = today();
    let h = sheetHead(esc(s.n), esc('Bus ' + (s.bus || '?') + ' · Room ' + (s.rk || '?')));
    h += '<div class="p-5 flex flex-col gap-3">';
    if (s.al) {
      h += '<div class="bg-red-50 border border-red-100 rounded-2xl p-4"><p class="text-xs font-extrabold text-red-800 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">' + ic('triangle-exclamation') + ' Allergy / diet</p><p class="text-base font-bold text-red-900 whitespace-pre-line">' + esc(s.al) + '</p></div>';
    }
    if (no.length) {
      h += '<div class="bg-rose-50 border border-rose-100 rounded-2xl p-4"><p class="text-xs font-extrabold text-rose-800 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">' + ic('ban') + ' Do not give</p><p class="text-xs font-bold text-rose-700 mb-1">These meds haven\'t been signed off, so they\'re not allowed:</p><p class="text-base font-bold text-rose-900 whitespace-pre-line">' + no.map(esc).join('<br>') + '</p></div>';
    }
    if (meds.length || s.mf) {
      let body = '';
      if (meds.length) {
        body = '<ul class="flex flex-col gap-2.5">' + meds.map(function (m) {
          let extra = '';
          m.sl.forEach(function (slot) {
            if (slot === 'PRN') {
              const last = prnLast(k, m.m);
              if (last && nowMs() - last.at < 86400000) extra += '<span class="block text-xs font-bold text-amber-700 mt-0.5">Last given ' + agoText(last.at) + ' (' + clockText(last.at) + ') by ' + esc(last.by) + '</span>';
            } else {
              const g = givenFor(k, t, slot, m.m);
              if (g) extra += '<span class="block text-xs font-bold text-emerald-700 mt-0.5">' + esc(slot) + ' today: given ' + clockText(g.at) + ' by ' + esc(g.by) + '</span>';
            }
          });
          return '<li><span class="font-extrabold text-purple-950">' + esc(m.m) + '</span>' + (doseText(m) ? ' <span class="text-purple-700 font-medium">' + esc(doseText(m)) + '</span>' : '') +
            ' <span class="inline-flex gap-1 align-middle">' + (m.sl.length ? m.sl.map(slotBadge).join('') : '<span class="text-xs text-purple-600 font-bold">no time listed</span>') + '</span>' +
            (daysNote(m) ? '<span class="block text-xs font-extrabold text-purple-700 mt-0.5">' + ic('calendar-days') + ' ' + esc(daysNote(m)) + '</span>' : '') + extra + '</li>';
        }).join('') + '</ul>';
      } else {
        body = '<p class="text-sm font-medium text-purple-900">Marked as taking meds on the roster, but there are no rows for this student on the Medications tab yet. Check with the nurse.</p>';
      }
      h += '<div class="bg-purple-50 border border-purple-100 rounded-2xl p-4"><p class="text-xs font-extrabold text-purple-800 uppercase tracking-wider mb-2 flex items-center gap-1.5">' + ic('pills') + ' Medications</p>' + body + '</div>';
    }
    h += '<div class="bg-gray-50 border border-gray-100 rounded-2xl p-4 text-sm"><p class="font-bold text-gray-700"><span class="text-gray-400 text-xs font-extrabold uppercase tracking-wider mr-1">Chaperone</span> ' + esc(s.c || 'None yet') + '</p>' +
      '<p class="font-bold text-gray-700 mt-1.5"><span class="text-gray-400 text-xs font-extrabold uppercase tracking-wider mr-1">Roommates</span> ' + (mates.length ? esc(mates.map(function (x) { return x.n; }).join(', ')) : 'None listed') + '</p>';
    const chap = S.bundle.chaps.filter(function (c) { return c.n === s.c; })[0];
    if (chap && telHref(chap.ph) && (!S.user || chap.n !== S.user.name)) {
      h += '<a href="' + esc(telHref(chap.ph)) + '" class="mt-3 w-full bg-white text-gray-700 font-bold py-3 rounded-xl border border-gray-200 shadow-sm flex items-center justify-center gap-2 active:bg-gray-100">' + ic('phone', 'text-emerald-600') + ' Call ' + esc(chap.n) + '</a>';
    }
    h += '</div>';
    if (meds.length) {
      h += '<button data-act="student-meds" data-k="' + esc(k) + '" class="w-full bg-purple-600 text-white font-extrabold py-3.5 rounded-2xl flex items-center justify-center gap-2 active:bg-purple-700">' + ic('pills') + ' Open in Meds</button>';
    }
    h += '<div class="bg-amber-50 border border-amber-100 rounded-2xl p-4"><p class="text-xs font-extrabold text-amber-800 uppercase tracking-wider mb-2 flex items-center gap-1.5">' + ic('award') + ' Titles</p>' + titleRows(k) +
      '<button data-act="title-open" data-k="' + esc(k) + '" class="w-full bg-white text-amber-800 font-bold py-3 rounded-xl border border-amber-200 shadow-sm flex items-center justify-center gap-2 active:bg-amber-100">' + ic('award') + ' Give a title</button></div>';
    h += '</div>';
    openSheet(h);
  }

  // ---- ITINERARY
  function renderItin() {
    const items = S.bundle.itin || [];
    const dates = [];
    items.forEach(function (i) { if (i.d && dates.indexOf(i.d) === -1) dates.push(i.d); });
    if (!S.itinDate || dates.indexOf(S.itinDate) === -1) {
      const t = liveDay();
      S.itinDate = dates.filter(function (d) { return d === t || tripIndex(d) !== -1 && tripIndex(d) === tripIndex(t); })[0] || (dates.filter(function (d) { return isIso(d) && d > t; }).sort()[0] || dates[0] || '');
    }
    $('itin-dates').innerHTML = dates.map(function (d) {
      const on = d === S.itinDate;
      const n = tripDay(d);
      return '<button data-act="itin-date" data-d="' + esc(d) + '" class="flex-shrink-0 px-4 py-2.5 rounded-2xl text-base font-extrabold border transition-colors ' + (on ? 'bg-amber-500 text-white border-amber-600 shadow-md' : 'bg-white text-gray-500 border-gray-200 shadow-sm') + '">' +
        esc(dayLabel(d)) + (n ? '<span class="block text-[10px] font-bold uppercase tracking-wider ' + (on ? 'text-amber-100' : 'text-gray-400') + '">Day ' + n + '</span>' : '') + '</button>';
    }).join('');
    const sel = $('itin-dates').querySelector('.bg-amber-500');
    if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest', inline: 'center' });
    setSeg('[data-act="itin-scope"]', 'data-scope', S.itinScope);
    const mine = busKey(S.user && S.user.bus);
    const list = items.filter(function (i) { return i.d === S.itinDate && (S.itinScope === 'all' || busMatch(i.bus, mine)); });
    $('itin-list').innerHTML = list.length ? list.map(function (e) { return itinCard(e, itinState(e)); }).join('') : empty(dates.length ? 'Nothing listed for your bus on this day.' : 'The itinerary is empty.', 'calendar-xmark');
  }
  function busMatch(field, mine) {
    const v = String(field || '').trim().toLowerCase();
    if (!v || v === 'all' || !mine) return true;
    const list = v.split(/\s*(?:,|&|\/|\band\b)\s*/).map(busKey).filter(Boolean);
    return !list.length || list.indexOf(mine) !== -1;
  }
  /** Which day of the trip an itinerary date is, from 0, or -1. Days are dates, or names like "Monday" when the sheet has no dates. */
  function tripIndex(d) {
    const dates = S.bundle.trip.dates.filter(isIso);
    const i = dates.indexOf(d);
    return i !== -1 || isIso(d) ? i : dates.findIndex(function (t) { return dayLabel(d).toLowerCase().indexOf(dayLabel(t).slice(0, 3).toLowerCase()) === 0; });
  }
  function itinEvents() {
    return (S.bundle.itin || []).map(function (e) { return { day: tripIndex(e.d), time: e.t, item: e.item, bus: e.bus, from: e }; }).filter(function (e) { return e.day !== -1; });
  }
  /** Today, or before and after the trip the demo day, if one is set in the trip settings. */
  function liveDay() {
    const t = today();
    const demo = String(S.scores && S.scores.trip && S.scores.trip.demoDay || '').slice(0, 3);
    return !tripDay(t) && demo && S.bundle.trip.dates.filter(function (d) { return isIso(d) && dayLabel(d).indexOf(demo) === 0; })[0] || t;
  }
  /** 'past', 'now', 'next' (later today), or '' for another day or no time. The ticker decides when things end, so the two agree. */
  function itinState(e) {
    const live = liveDay();
    if (isIso(e.d) && e.d < live) return 'past';
    const day = tripIndex(e.d);
    if (day === -1 || day !== tripIndex(live)) return '';
    // Another bus's event ends when that bus's next one starts.
    const mine = busKey(S.user && S.user.bus);
    const bus = mine && busMatch(e.bus, mine) ? S.user.bus : e.bus;
    const t = TripTicker.times(itinEvents(), day, bus).filter(function (x) { return x.event.from === e; })[0];
    const hour = minuteOfDay(nowMs()) / 60;
    return !t ? '' : hour >= t.end ? 'past' : hour >= t.start ? 'now' : 'next';
  }
  /** Scrolls to what's happening now, or what's next. */
  function showNow() {
    const card = document.querySelector('#itin-list [data-state=now]') || document.querySelector('#itin-list [data-state=next]');
    if (!card || card === $('itin-list').firstElementChild) { window.scrollTo(0, 0); return; }
    const bar = document.querySelector('#view-itinerary .sticky');
    window.scrollTo(0, card.getBoundingClientRect().top + window.scrollY - document.querySelector('header').offsetHeight - bar.offsetHeight - 16);
  }
  function itinCard(e, state) {
    const box = state === 'past' ? 'bg-gray-50 border-gray-100 opacity-50' : state === 'now' ? 'bg-white border-amber-400 ring-4 ring-amber-200' : 'bg-white border-gray-100';
    let h = '<div data-state="' + state + '" class="' + box + ' border rounded-3xl p-5 shadow-sm">';
    h += '<div class="flex items-center flex-wrap gap-2 mb-3"><span class="bg-amber-50 text-amber-700 text-sm font-extrabold px-3 py-1.5 rounded-xl border border-amber-100 inline-flex items-center gap-1.5">' + ic('clock') + esc(e.t || 'TBD') + '</span>';
    if (S.itinScope === 'all' && e.bus) h += '<span class="bg-slate-100 text-slate-700 text-xs font-bold px-2 py-1 rounded-lg border border-slate-200 inline-flex items-center gap-1">' + ic('bus') + ' Bus ' + esc(e.bus) + '</span>';
    if (state === 'now') h += '<span class="ml-auto bg-amber-500 text-white text-xs font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-lg animate-pulse">Now</span>';
    h += '</div><h4 class="font-extrabold text-2xl text-gray-900 leading-tight">' + esc(e.item) + '</h4>';
    if (e.notes) h += '<div class="mt-4 bg-gray-50 p-4 rounded-2xl border border-gray-100"><p class="text-base text-gray-700 font-medium leading-relaxed break-words whitespace-pre-line">' + linkify(e.notes) + '</p></div>';
    if (e.addr) {
      h += '<a href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(e.addr) + '" target="_blank" rel="noopener noreferrer" class="mt-4 flex items-center justify-center gap-2.5 w-full bg-amber-50 text-amber-700 font-extrabold text-lg py-3.5 px-5 rounded-2xl border border-amber-200 shadow-sm active:bg-amber-100"><span class="text-2xl">' + ic('map-location-dot') + '</span> Directions</a>';
    }
    return h + '</div>';
  }

  // ---- CONTACTS
  function renderContacts() {
    let h = '';
    const ec = S.bundle.contacts || [];
    if (ec.length) {
      h += '<h3 class="text-sm font-bold text-gray-500 uppercase tracking-wider mb-3 ml-2">Emergency &amp; Support</h3>';
      ec.forEach(function (c) {
        h += '<div class="bg-red-50 border border-red-200 rounded-3xl p-5 shadow-sm mb-4"><div class="flex justify-between items-center gap-3 mb-3"><h3 class="font-extrabold text-xl text-red-900 leading-tight">' + esc(c.n) + '</h3><span class="text-red-400 text-2xl">' + ic('building-shield') + '</span></div>';
        if (telHref(c.ph)) h += '<a href="' + esc(telHref(c.ph)) + '" class="w-full bg-white text-red-700 font-bold py-3.5 rounded-2xl border border-red-200 shadow-sm flex items-center justify-center gap-2 active:bg-red-100">' + ic('phone') + ' Call ' + esc(c.ph) + '</a>';
        h += '</div>';
      });
    }
    const chaps = S.bundle.chaps || [];
    if (chaps.length) {
      h += '<h3 class="text-sm font-bold text-gray-500 uppercase tracking-wider mb-3 ml-2 mt-6">Chaperones</h3>';
      chaps.forEach(function (c) {
        const t = busTheme(c.bus);
        const group = S.bundle.students.filter(function (s) { return s.c === c.n; });
        h += '<div class="' + t.bg + ' border-y border-r border-gray-100 border-l-[6px] ' + t.accent + ' rounded-3xl p-5 shadow-sm mb-4">';
        h += '<h3 class="font-extrabold text-xl text-gray-900 leading-tight">' + esc(c.n) + '</h3><p class="text-sm ' + t.text + ' font-bold mt-1">' + esc(c.role || 'Chaperone') + (c.bus ? ' · Bus ' + esc(c.bus) : '') + (group.length ? ' · ' + plural(group.length, 'student') : '') + '</p>';
        if (group.length) h += '<div class="mt-3">' + roomGroups(group) + '</div>';
        const tel = telHref(c.ph);
        const sms = smsHref(c.ph);
        const mail = mailHref(c.e);
        const btn = 'flex-1 bg-white text-gray-700 font-bold text-[13px] py-3 rounded-2xl border border-gray-200 shadow-sm flex items-center justify-center gap-1.5 active:bg-gray-50';
        h += '<div class="flex gap-2 mt-4">';
        if (tel) h += '<a href="' + esc(tel) + '" class="' + btn + '"><span class="' + t.icon + '">' + ic('phone') + '</span> Call</a>';
        if (sms) h += '<a href="' + esc(sms) + '" class="' + btn + '"><span class="text-sky-500">' + ic('comment-sms') + '</span> Text</a>';
        if (mail) h += '<a href="' + esc(mail) + '" class="' + btn + '"><span class="text-indigo-500">' + ic('envelope') + '</span> Email</a>';
        if (!tel && !mail) h += '<div class="flex-1 text-center text-xs text-gray-400 py-2 bg-white/50 rounded-2xl">No contact info</div>';
        h += '</div></div>';
      });
    }
    $('contacts-list').innerHTML = h || empty('No contacts yet.', 'address-book');
  }

  // ---- MEDS
  function renderMeds() {
    setSeg('[data-act="med-tab"]', 'data-tab', S.medTab);
    const opts = busOptions();
    const cur = medBusChoice();
    $('med-bus').innerHTML = opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === cur ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('');
    $('med-chips').innerHTML = '';
    if (S.medTab === 'prn') renderPrn();
    else if (S.medTab === 'week') renderWeek();
    else if (S.medTab === 'info') renderInfo();
    else renderDue();
  }
  function medChip(act, attr, label, on, sub) {
    return '<button data-act="' + act + '" ' + attr + ' class="flex-shrink-0 px-3.5 py-2 rounded-xl text-sm font-extrabold border transition-colors ' + (on ? 'bg-purple-600 text-white border-purple-700 shadow-sm' : 'bg-white text-gray-600 border-gray-200') + '">' + label +
      (sub ? '<span class="ml-1.5 text-[11px] font-bold ' + (on ? 'text-purple-100' : 'text-gray-400') + '">' + sub + '</span>' : '') + '</button>';
  }
  function medDates() {
    const d = S.bundle.trip.dates;
    return d.length ? d : [today()];
  }
  function renderDue() {
    const dates = medDates();
    const slots = S.bundle.slots;
    const t = today();
    if (!S.medDate || dates.indexOf(S.medDate) === -1) S.medDate = dates.indexOf(t) !== -1 ? t : dates[0];
    if (!S.medSlot || !slots.some(function (x) { return x.key === S.medSlot; })) S.medSlot = currentSlot(S.medDate === t);
    const bk = medBusKey();
    let chips = '<div class="flex gap-2 overflow-x-auto scrollbar-none pb-2">' + dates.map(function (d) {
      const n = tripDay(d);
      return medChip('med-date', 'data-d="' + esc(d) + '"', esc(dayLabel(d)), d === S.medDate, n ? 'Day ' + n : (d === t ? 'Today' : ''));
    }).join('') + '</div>';
    if (slots.length) {
      chips += '<div class="flex gap-2 overflow-x-auto scrollbar-none pb-3">' + slots.map(function (x) {
        const rows = dueRows(S.medDate, x.key, bk, '');
        const left = rows.filter(function (r) { return !r.done; }).length;
        return medChip('med-slot', 'data-s="' + esc(x.key) + '"', ic(slotIcon(x.key)) + ' ' + esc(x.key), x.key === S.medSlot, rows.length ? (left ? left + ' left' : 'done') : '');
      }).join('') + '</div>';
    }
    $('med-chips').innerHTML = chips;
    const onDay = $('med-chips').querySelector('[data-act="med-date"].bg-purple-600');
    if (onDay && onDay.scrollIntoView) onDay.scrollIntoView({ block: 'nearest', inline: 'center' });
    if (!slots.length) {
      $('med-list').innerHTML = empty('No scheduled med times in the data yet. They come from the Time column on the Medications tab.', 'pills');
      return;
    }
    const rows = dueRows(S.medDate, S.medSlot, bk, medSearch());
    let h = '';
    if (!S.bundle.trip.dates.length) h += note('Trip dates aren\'t set yet, so this shows today. Fill in "Trip start date" on the Dashboard spreadsheet\'s Settings tab.');
    else if (S.bundle.trip.dates.indexOf(t) === -1) h += note('Today isn\'t a trip day. You\'re looking at ' + dayLabel(S.medDate) + '.');
    else if (S.medDate !== t) h += note('You\'re looking at ' + dayLabel(S.medDate) + ', not today.');
    if (!rows.length) {
      h += empty(medSearch() ? 'Nobody matches that search.' : 'Nobody ' + (bk ? 'on this bus ' : '') + 'has ' + esc(S.medSlot) + ' meds.', 'pills');
    } else {
      const left = rows.filter(function (r) { return !r.done; }).length;
      h += '<p class="text-xs font-extrabold uppercase tracking-wider text-gray-500 ml-1">' + (left ? left + ' of ' + rows.length + ' still to give' : 'All ' + rows.length + ' given') + '</p>';
      h += rows.map(function (r) { return dueCard(r, S.medDate, S.medSlot); }).join('');
    }
    $('med-list').innerHTML = h;
  }
  function note(text) {
    return '<p class="text-sm font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 flex gap-2 items-start"><span class="mt-0.5">' + ic('circle-info') + '</span><span>' + esc(text) + '</span></p>';
  }
  function dueCard(r, d, slot) {
    const s = r.s;
    const lastGiven = r.given.filter(Boolean).sort(function (a, b) { return b.at - a.at; })[0];
    const pending = r.given.some(function (g) { return g && g.pending; });
    const attrs = 'data-act="give" data-k="' + esc(s.k) + '" data-d="' + esc(d) + '" data-s="' + esc(slot) + '"';
    let h = '<div class="rounded-2xl border shadow-sm p-3.5 flex items-center gap-3 ' + (r.done ? 'bg-emerald-50/70 border-emerald-200' : 'bg-white border-gray-100') + '">';
    h += '<div role="button" tabindex="0" data-act="student" data-k="' + esc(s.k) + '" class="flex-1 min-w-0 cursor-pointer">';
    h += '<p class="font-extrabold text-gray-900 text-base leading-tight flex items-center gap-1.5 flex-wrap">' + esc(s.n) + '<span class="inline-flex gap-1 text-sm">' + flagIcons(s) + '</span></p>';
    h += '<p class="text-xs font-bold text-gray-500 mt-0.5">Rm ' + esc(s.rk || '?') + ' · Bus ' + esc(s.bus || '?') + '</p>';
    h += '<ul class="mt-1.5 flex flex-col gap-0.5">' + r.meds.map(function (m, i) {
      const g = r.given[i];
      return '<li class="text-sm font-bold flex items-center gap-1.5 ' + (g ? 'text-emerald-700' : 'text-gray-800') + '">' + (g ? ic('check') : '<span class="w-1.5 h-1.5 rounded-full bg-purple-400 inline-block mx-1"></span>') + esc(m.m) + (doseText(m) ? ' <span class="font-medium text-gray-500">' + esc(doseText(m)) + '</span>' : '') + '</li>';
    }).join('') + '</ul></div>';
    if (r.done) {
      h += '<button ' + attrs + ' class="flex-shrink-0 text-right text-emerald-700 px-2 py-1 rounded-xl active:bg-emerald-100"><span class="block text-xl">' + ic(pending ? 'clock' : 'circle-check') + '</span><span class="block text-xs font-extrabold">' + clockText(lastGiven.at) + '</span><span class="block text-[10px] font-bold text-emerald-600 max-w-[6rem] truncate">' + esc(pending ? 'waiting to send' : lastGiven.by) + '</span></button>';
    } else {
      h += '<button ' + attrs + ' class="flex-shrink-0 bg-purple-600 text-white font-extrabold px-5 py-3 rounded-xl shadow-sm active:bg-purple-700">' + (r.some ? 'Finish' : 'Give') + '</button>';
    }
    return h + '</div>';
  }

  function renderPrn() {
    const bk = medBusKey();
    const q = medSearch();
    const t = today();
    const prnToday = function (s) { return S.ix.meds[s.k].filter(function (m) { return medOn(s.k, m, t, 'PRN'); }); };
    const rows = S.ix.prnKeys.map(function (k) { return S.ix.stu[k]; }).filter(function (s) {
      return s && passBus(s, bk) && (!q || searchText(s).indexOf(q) !== -1) && prnToday(s).length;
    }).sort(SORTS.first);
    if (!rows.length) { $('med-list').innerHTML = empty(q ? 'Nobody matches that search.' : 'Nobody ' + (bk ? 'on this bus ' : '') + 'has as-needed (PRN) meds today.', 'kit-medical'); return; }
    $('med-list').innerHTML = rows.map(function (s) {
      const meds = prnToday(s);
      let h = '<div class="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">';
      h += '<div role="button" tabindex="0" data-act="student" data-k="' + esc(s.k) + '" class="cursor-pointer"><p class="font-extrabold text-gray-900 text-base leading-tight flex items-center gap-1.5 flex-wrap">' + esc(s.n) + '<span class="inline-flex gap-1 text-sm">' + flagIcons(s) + '</span></p><p class="text-xs font-bold text-gray-500 mt-0.5">Rm ' + esc(s.rk || '?') + ' · Bus ' + esc(s.bus || '?') + '</p></div>';
      h += meds.map(function (m) {
        const last = prnLast(s.k, m.m);
        const recent = last && nowMs() - last.at < 86400000;
        const n = prnCount(s.k, m.m, t);
        return '<div class="mt-3 pt-3 border-t border-gray-100 flex items-center gap-3"><div class="flex-1 min-w-0"><p class="text-sm font-extrabold text-gray-800">' + esc(m.m) + (doseText(m) ? ' <span class="font-medium text-gray-500">' + esc(doseText(m)) + '</span>' : '') + '</p>' +
          (recent ? '<p class="text-xs font-bold text-amber-700 mt-0.5">Last given ' + agoText(last.at) + ' by ' + esc(last.by) + (last.pending ? ' (waiting to send)' : '') + '</p>' : '<p class="text-xs font-bold text-gray-400 mt-0.5">Not given in the last 24 hours</p>') +
          (n ? '<p class="text-[11px] font-bold text-gray-400">' + plural(n, 'time') + ' today</p>' : '') + '</div>' +
          '<button data-act="give" data-k="' + esc(s.k) + '" data-d="' + esc(t) + '" data-s="PRN" data-med="' + esc(m.m) + '" class="flex-shrink-0 bg-emerald-600 text-white font-extrabold px-4 py-2.5 rounded-xl shadow-sm active:bg-emerald-700">Give</button></div>';
      }).join('');
      return h + '</div>';
    }).join('');
  }

  function renderWeek() {
    const dates = medDates();
    const bk = medBusKey();
    const q = medSearch();
    const t = today();
    const keys = dict();
    S.ix.schedKeys.concat(S.ix.prnKeys).forEach(function (k) { keys[k] = 1; });
    const rows = Object.keys(keys).map(function (k) { return S.ix.stu[k]; }).filter(function (s) {
      return s && passBus(s, bk) && (!q || searchText(s).indexOf(q) !== -1);
    }).sort(SORTS.first);
    if (!rows.length) { $('med-list').innerHTML = empty(q ? 'Nobody matches that search.' : 'No med schedule ' + (bk ? 'for this bus.' : 'yet.'), 'pills'); return; }
    const cols = 'grid-template-columns:minmax(0,1fr) repeat(' + dates.length + ',2.6rem)';
    const head = '<div class="grid gap-1 items-end text-center text-[10px] font-extrabold uppercase text-gray-400 mb-1" style="' + cols + '"><div></div>' +
      dates.map(function (d) { return '<div class="' + (d === t ? 'text-purple-600' : '') + '">' + esc(dayLabel(d).split(' ')[0]) + '</div>'; }).join('') + '</div>';
    $('med-list').innerHTML = (S.bundle.trip.dates.length ? '' : note('Trip dates aren\'t set yet. Fill in "Trip start date" on the Dashboard spreadsheet\'s Settings tab.')) + rows.map(function (s) {
      let h = '<div class="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">';
      h += '<div role="button" tabindex="0" data-act="student" data-k="' + esc(s.k) + '" class="cursor-pointer mb-3"><p class="font-extrabold text-gray-900 text-base leading-tight flex items-center gap-1.5 flex-wrap">' + esc(s.n) + '<span class="inline-flex gap-1 text-sm">' + flagIcons(s) + '</span></p><p class="text-xs font-bold text-gray-500 mt-0.5">Rm ' + esc(s.rk || '?') + ' · Bus ' + esc(s.bus || '?') + '</p></div>';
      h += head;
      S.ix.meds[s.k].forEach(function (m) {
        m.sl.forEach(function (slot) {
          h += '<div class="grid gap-1 items-center py-1 border-t border-gray-50" style="' + cols + '"><div class="min-w-0 text-xs font-bold text-gray-800 leading-tight">' + slotBadge(slot) + ' <span class="break-words">' + esc(m.m) + '</span></div>';
          h += dates.map(function (d) {
            const attrs = 'data-act="give" data-k="' + esc(s.k) + '" data-d="' + esc(d) + '" data-s="' + esc(slot) + '"' + (slot === 'PRN' ? ' data-med="' + esc(m.m) + '"' : '');
            if (!medOn(s.k, m, d, slot)) return '<div aria-label="' + esc(m.m + ' not given ' + dayLabel(d)) + '" class="h-9 flex items-center justify-center text-xs font-bold text-gray-300">–</div>';
            if (slot === 'PRN') {
              const n = prnCount(s.k, m.m, d);
              return '<button ' + attrs + ' aria-label="' + esc(m.m + ' PRN ' + dayLabel(d)) + '" class="h-9 rounded-lg text-[11px] font-extrabold ' + (n ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-50 text-gray-300') + '">' + (n ? n + '×' : '·') + '</button>';
            }
            const g = givenFor(s.k, d, slot, m.m);
            if (g) return '<button ' + attrs + ' aria-label="' + esc(m.m + ' ' + slot + ' ' + dayLabel(d) + ' given') + '" class="h-9 rounded-lg bg-emerald-100 text-emerald-800 text-[10px] font-extrabold leading-tight flex flex-col items-center justify-center">' + ic(g.pending ? 'clock' : 'check') + '<span>' + clockText(g.at).replace(/\s?[AP]M$/, '') + '</span></button>';
            return '<button ' + attrs + ' aria-label="' + esc(m.m + ' ' + slot + ' ' + dayLabel(d)) + '" class="h-9 rounded-lg border text-xs font-extrabold ' + (d < t ? 'bg-gray-50 border-gray-100 text-gray-300' : d === t ? 'bg-white border-purple-200 text-purple-400' : 'bg-white border-gray-100 text-gray-300') + '">·</button>';
          }).join('') + '</div>';
        });
        if (!m.sl.length) h += '<div class="text-xs font-bold text-gray-500 py-1 border-t border-gray-50">' + esc(m.m) + ' <span class="text-gray-400">(no time listed)</span></div>';
        else if (daysNote(m)) h += '<p class="text-[11px] font-bold text-purple-700 pb-1">' + esc(m.m + ': ' + daysNote(m).replace(/^Only/, 'only')) + '</p>';
      });
      return h + '</div>';
    }).join('');
  }

  function renderInfo() {
    const bk = medBusKey();
    const q = medSearch();
    const rows = S.bundle.students.filter(function (s) {
      const f = flags(s);
      return (f.al || f.meds || f.no) && passBus(s, bk) && (!q || searchText(s).indexOf(q) !== -1);
    }).sort(SORTS.first);
    if (!rows.length) { $('med-list').innerHTML = empty(q ? 'Nobody matches that search.' : 'No allergies, meds or "do not give" notes ' + (bk ? 'on this bus.' : 'yet.'), 'circle-info'); return; }
    $('med-list').innerHTML = '<p class="text-xs font-extrabold uppercase tracking-wider text-gray-500 ml-1">' + plural(rows.length, 'student') + ' with allergies, meds or "do not give" notes</p>' + rows.map(function (s) {
      let h = '<div role="button" tabindex="0" data-act="student" data-k="' + esc(s.k) + '" class="cursor-pointer bg-white rounded-2xl border border-gray-100 border-l-[6px] ' + genderAccent(s.g) + ' shadow-sm p-4">';
      h += '<p class="font-extrabold text-gray-900 text-base leading-tight">' + esc(s.n) + '</p><p class="text-xs font-bold text-gray-500 mt-0.5">Rm ' + esc(s.rk || '?') + ' · Bus ' + esc(s.bus || '?') + ' · ' + esc(s.c || 'No chaperone') + '</p>';
      if (s.al) h += '<p class="mt-2 text-sm font-bold text-red-800 flex gap-1.5 items-start"><span class="text-red-500 mt-0.5">' + ic('triangle-exclamation') + '</span><span>' + esc(s.al) + '</span></p>';
      if (S.ix.noMeds[s.k]) h += '<p class="mt-1.5 text-sm font-bold text-rose-800 flex gap-1.5 items-start"><span class="text-rose-500 mt-0.5">' + ic('ban') + '</span><span>Do not give: ' + esc(S.ix.noMeds[s.k].join('; ')) + '</span></p>';
      const meds = S.ix.meds[s.k] || [];
      if (meds.length) {
        h += meds.map(function (m) {
          return '<p class="mt-1.5 text-sm font-bold text-purple-900 flex gap-1.5 items-center flex-wrap"><span class="text-purple-500">' + ic('pills') + '</span>' + esc(m.m) + (doseText(m) ? ' <span class="font-medium text-purple-700">' + esc(doseText(m)) + '</span>' : '') + m.sl.map(slotBadge).join('') + (daysNote(m) ? '<span class="text-xs font-bold text-purple-700">' + esc(daysNote(m)) + '</span>' : '') + '</p>';
        }).join('');
      } else if (s.mf) {
        h += '<p class="mt-1.5 text-sm font-bold text-purple-900 flex gap-1.5 items-center"><span class="text-purple-500">' + ic('pills') + '</span>Takes meds (no details on the Medications tab)</p>';
      }
      return h + '</div>';
    }).join('');
  }

  // ---- GIVE A DOSE
  function openGive(k, d, slot, onlyMed) {
    const s = S.ix.stu[k];
    if (!s) return;
    const isPrn = slot === 'PRN';
    let meds = (S.ix.meds[k] || []).filter(function (m) { return medOn(k, m, d, slot); });
    if (onlyMed) meds = meds.filter(function (m) { return medKey(m.m) === medKey(onlyMed); });
    if (!meds.length) return;
    S.give = { k: k, d: d, slot: slot, meds: meds };
    const t = today();
    const no = S.ix.noMeds[k];
    const n = tripDay(d);
    let h = sheetHead(esc(s.n), ic(slotIcon(slot)) + ' ' + esc(isPrn ? 'As needed (PRN)' : slot) + ' · ' + esc(dayLabel(d)) + (n ? ' · Day ' + n : '') + '<br><span class="font-medium">Room ' + esc(s.rk || '?') + ' · Bus ' + esc(s.bus || '?') + '</span>');
    h += '<div class="p-5 flex flex-col gap-3">';
    if (d !== t) h += note('This is for ' + dayLabel(d) + ', not today.');
    if (no) h += '<div class="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 text-rose-900"><p class="text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5 text-rose-700">' + ic('ban') + ' Do not give</p><p class="font-bold mt-1">' + no.map(esc).join('<br>') + '</p></div>';
    if (s.al) h += '<div class="bg-red-50 border border-red-100 rounded-2xl p-3.5 text-red-900"><p class="text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5 text-red-700">' + ic('triangle-exclamation') + ' Allergy / diet</p><p class="font-bold mt-1">' + esc(s.al) + '</p></div>';
    let toLog = 0;
    h += '<div class="flex flex-col gap-2">' + meds.map(function (m, i) {
      const g = isPrn ? null : givenFor(k, d, slot, m.m);
      if (g) {
        return '<div class="flex items-center gap-3 bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5"><span class="text-emerald-600 text-xl">' + ic(g.pending ? 'clock' : 'circle-check') + '</span><div class="flex-1 min-w-0"><p class="font-extrabold text-gray-900">' + esc(m.m) + (doseText(m) ? ' <span class="font-medium text-gray-600">' + esc(doseText(m)) + '</span>' : '') + '</p><p class="text-xs font-bold text-emerald-700">Given ' + clockText(g.at) + ' by ' + esc(g.by) + (g.pending ? ' · waiting to send' : '') + '</p></div>' +
          '<button data-act="undo" data-id="' + esc(g.id) + '" class="flex-shrink-0 text-xs font-extrabold text-slate-600 bg-white border border-slate-200 px-3 py-2 rounded-xl">Undo</button></div>';
      }
      toLog++;
      let last = '';
      if (isPrn) {
        const lg = prnLast(k, m.m);
        if (lg && nowMs() - lg.at < 86400000) {
          last = '<span class="block text-xs font-bold text-amber-700 mt-0.5">Last given ' + agoText(lg.at) + ' (' + clockText(lg.at) + ') by ' + esc(lg.by) + '. Check the label before giving another dose.</span>';
        } else {
          last = '<span class="block text-xs font-bold text-gray-400 mt-0.5">Not given in the last 24 hours</span>';
        }
      }
      return '<label class="flex items-center gap-3 bg-white border border-gray-200 rounded-2xl p-3.5 cursor-pointer has-[:checked]:border-purple-400 has-[:checked]:bg-purple-50">' +
        '<input type="checkbox" data-med="' + i + '" checked class="w-6 h-6 accent-purple-600 flex-shrink-0">' +
        '<span class="flex-1 min-w-0"><span class="block font-extrabold text-gray-900">' + esc(m.m) + (doseText(m) ? ' <span class="font-medium text-gray-600">' + esc(doseText(m)) + '</span>' : '') + '</span>' + last + '</span></label>';
    }).join('') + '</div>';
    if (toLog) {
      if (!S.user || !S.user.elevated) {
        h += '<p class="text-sm font-medium text-sky-900 bg-sky-50 border border-sky-100 rounded-2xl p-3.5"><span class="font-extrabold">Friendly reminder:</span> only log a dose you just handed to the student yourself. If anything doesn\'t match the label, check with the nurse first.</p>';
      }
      h += '<button data-act="give-confirm" class="w-full bg-purple-600 text-white font-extrabold text-lg py-4 rounded-2xl shadow-md active:bg-purple-700 flex items-center justify-center gap-2">' + ic('check') + ' Log as given</button>';
    }
    h += '</div>';
    openSheet(h);
  }

  function confirmGive() {
    const g = S.give;
    if (!g) return;
    const s = S.ix.stu[g.k];
    const picked = [];
    Array.prototype.forEach.call(document.querySelectorAll('#sheet-body input[data-med]'), function (box) {
      if (box.checked) picked.push(g.meds[Number(box.getAttribute('data-med'))]);
    });
    if (!picked.length) { toast('Check at least one med first.', 'warn'); return; }
    const at = nowMs();
    let logged = 0;
    const skipped = [];
    picked.forEach(function (m) {
      if (!m) return;
      if (g.slot !== 'PRN') {
        const ex = givenFor(g.k, g.d, g.slot, m.m);
        if (ex) { skipped.push(m.m + ' (already logged by ' + ex.by + ')'); return; }
      }
      S.outbox.push({ t: 'med', id: uid(), at: at, d: g.d, s: g.slot, k: g.k, n: s.n, m: m.m, dose: m.dose || '', x: 'G' });
      logged++;
    });
    closeSheet();
    if (logged) {
      saveOutbox();
      refreshAfterChange();
      updateStatus();
      syncSoon();
    }
    if (skipped.length) toast('Skipped ' + skipped.join(', '), 'warn');
    else if (logged) toast(plural(logged, 'dose') + ' logged for ' + shortName(s), 'ok');
  }

  function undoMed(id) {
    const i = S.outbox.findIndex(function (e) { return e.id === id; });
    if (i !== -1 && !Sync.inflight[id]) {
      S.outbox.splice(i, 1);
      saveOutbox();
      closeSheet();
      refreshAfterChange();
      updateStatus();
      toast('Removed. It was never sent.', 'ok');
      return;
    }
    const e = medEntries().filter(function (x) { return x.id === id; })[0];
    if (!e) return;
    closeSheet();
    queue({ t: 'med', id: uid(), at: nowMs(), d: e.d, s: e.s, k: e.k, n: e.n, m: e.m, dose: e.dose || '', x: 'U', u: e.id });
    toast('Undone. The log keeps a note of it.', 'ok');
  }

  /** First tap arms the button, second tap within 4 s does it. */
  function confirmTap(el, fn, label) {
    if (el.getAttribute('data-armed')) { fn(); return; }
    el.setAttribute('data-armed', '1');
    const old = el.innerHTML;
    el.innerHTML = label || 'Tap again to undo';
    el.classList.add('bg-red-600', 'text-white', 'border-red-600');
    setTimeout(function () {
      if (!el.isConnected) return;
      el.removeAttribute('data-armed');
      el.innerHTML = old;
      el.classList.remove('bg-red-600', 'text-white', 'border-red-600');
    }, 4000);
  }

  // ---- TITLES (students wear them in their app: a first word then a second word, or one emoji title by itself)
  const TITLE_TYPES = { A: 'First word', R: 'Second word', E: 'Emoji' };
  /** Emoji only: at least one, and no letters. The server checks the same way. */
  function isEmoji(v) { return /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(v) && !/\p{L}/u.test(v); }
  function titleKey(e) { return e.y + '|' + String(e.v).trim().toLowerCase().replace(/\s+/g, ' '); }
  /** Every title this phone knows about: the sheet's, then taps on their way. Removed ones are left out. */
  function titleEntries() {
    const name = S.user ? S.user.name : '';
    const mine = S.sent.concat(S.outbox.map(function (e) { return Object.assign({ by: name, pending: true }, e); }))
      .filter(function (e) { return e.t === 'title'; });
    const gone = dict();
    const seen = dict();
    mine.forEach(function (e) { if (e.x === 'U') gone[e.u] = 1; });
    return S.live.titles.concat(mine).filter(function (e) {
      if (e.x === 'U' || (e.id && (gone[e.id] || seen[e.id]))) return false;
      if (e.id) seen[e.id] = 1;
      return true;
    });
  }
  function titlesOf(k) { return titleEntries().filter(function (e) { return e.k === k; }); }
  function titleRows(k) {
    const list = titlesOf(k);
    if (!list.length) return '';
    return '<div class="flex flex-col gap-2 mb-3">' + list.map(function (e) {
      const can = e.id && S.user && (S.user.elevated || e.by === S.user.name);
      return '<div class="flex items-center gap-3 bg-white border border-amber-100 rounded-xl px-3 py-2"><div class="flex-1 min-w-0"><p class="font-extrabold text-gray-900 break-words">' + esc(e.v) + '</p><p class="text-xs font-bold text-gray-500">' + (TITLE_TYPES[e.y] || TITLE_TYPES.A) + (e.by ? ' · from ' + esc(e.by) : '') + (e.pending ? ' · waiting to send' : '') + '</p></div>' +
        (can ? '<button data-act="title-remove" data-id="' + esc(e.id) + '" class="flex-shrink-0 text-xs font-extrabold text-slate-600 bg-white border border-slate-200 px-3 py-2 rounded-xl">Remove</button>' : '') + '</div>';
    }).join('') + '</div>';
  }

  function openTitlePick() {
    openSheet(sheetHead('Give a Title', 'Who is it for?') +
      '<div class="p-5 flex flex-col gap-3"><input id="title-q" type="search" autocomplete="off" placeholder="Name, room, bus…" aria-label="Search students" class="w-full px-4 h-12 rounded-2xl border border-gray-200 text-base shadow-sm focus:outline-none focus:ring-2 focus:ring-amber-500 bg-white">' +
      '<div id="title-people" class="flex flex-col gap-2"></div></div>');
    renderTitlePeople();
  }
  function renderTitlePeople() {
    const q = $('title-q').value.trim().toLowerCase();
    const mine = dict();
    S.ix.mine.forEach(function (s) { mine[s.k] = 1; });
    // Your own group first, then everyone else.
    const list = S.bundle.students.filter(function (s) { return !q || searchText(s).indexOf(q) !== -1; })
      .sort(function (a, b) { return (mine[b.k] || 0) - (mine[a.k] || 0) || SORTS.first(a, b); });
    $('title-people').innerHTML = list.length ? list.map(function (s) {
      return '<button data-act="title-open" data-k="' + esc(s.k) + '" class="w-full text-left bg-white border border-gray-100 border-l-[6px] ' + genderAccent(s.g) + ' rounded-2xl px-4 py-3 shadow-sm active:bg-amber-50"><span class="block font-bold text-gray-900">' + esc(s.n) + '</span><span class="block text-xs font-medium text-gray-500">Bus ' + esc(s.bus || '?') + ' · Room ' + esc(s.rk || '?') + (mine[s.k] ? ' · Your group' : '') + '</span></button>';
    }).join('') : empty('No students match that search.', 'magnifying-glass');
  }

  function openTitle(k) {
    const s = S.ix.stu[k];
    if (!s) return;
    const have = titleRows(k);
    const tab = function (y, label) { return '<button data-act="title-type" data-y="' + y + '" class="seg flex-1 py-2 text-sm font-bold rounded-xl">' + label + '</button>'; };
    openSheet(sheetHead('Title for ' + esc(s.n), 'It shows up in their app within about an hour') +
      '<div class="p-5 flex flex-col gap-4">' +
      '<div class="flex p-1 bg-gray-200 rounded-2xl">' + Object.keys(TITLE_TYPES).map(function (y) { return tab(y, TITLE_TYPES[y]); }).join('') + '</div>' +
      '<div><input id="title-text" type="text" maxlength="30" autocomplete="off" autocapitalize="words" enterkeyhint="done" aria-label="Title" class="w-full px-4 h-14 rounded-2xl border border-gray-200 text-lg font-bold shadow-sm focus:outline-none focus:ring-2 focus:ring-amber-500 bg-white">' +
      '<p id="title-hint" class="text-sm font-medium text-gray-500 mt-2 ml-1"></p></div>' +
      '<div id="title-chips"></div>' +
      '<button data-act="title-confirm" class="w-full bg-amber-500 text-white font-extrabold text-lg py-4 rounded-2xl shadow-md active:bg-amber-600 flex items-center justify-center gap-2">' + ic('award') + ' Give title</button>' +
      (have ? '<div><p class="text-xs font-extrabold uppercase tracking-wider text-gray-500 mb-2">Given so far</p>' + have + '</div>' : '') + '</div>');
    S.titleFor = { k: k, y: 'A' };
    renderTitleType();
  }
  function renderTitleType() {
    const y = S.titleFor.y;
    setSeg('[data-act="title-type"]', 'data-y', y);
    $('title-text').placeholder = y === 'E' ? '🦅' : y === 'R' ? 'Explorer' : 'Brave';
    $('title-hint').innerHTML = y === 'E' ? 'Just the emoji, with no words. It’s their whole title.' : y === 'R' ? 'Like Explorer in “Brave <b>Explorer</b>”. An emoji is fine too.' : 'Like Brave in “<b>Brave</b> Explorer”. An emoji is fine too.';
    const seen = dict();
    const used = titleEntries().filter(function (e) {
      const t = titleKey(e);
      if (e.y !== y || seen[t]) return false;
      seen[t] = 1;
      return true;
    }).map(function (e) { return e.v; }).sort(cmp);
    $('title-chips').innerHTML = used.length ? '<p class="text-xs font-extrabold uppercase tracking-wider text-gray-500 mb-2">Or use one again</p><div class="flex flex-wrap gap-2">' + used.map(function (v) {
      return '<button data-act="title-use" data-v="' + esc(v) + '" class="bg-amber-50 text-amber-900 border border-amber-200 font-bold text-sm px-3 py-2 rounded-xl active:bg-amber-100">' + esc(v) + '</button>';
    }).join('') + '</div>' : '';
  }
  function confirmTitle() {
    const f = S.titleFor;
    if (!f) return;
    const s = S.ix.stu[f.k];
    const v = $('title-text').value.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
    if (!s || !v) { toast('Type a title first.', 'warn'); return; }
    if (f.y === 'E' && !isEmoji(v)) { toast('Use only emoji here. For words, pick First word or Second word.', 'warn'); return; }
    const e = { t: 'title', id: uid(), at: nowMs(), k: f.k, y: f.y, v: v };
    if (titlesOf(f.k).some(function (x) { return titleKey(x) === titleKey(e); })) { toast(shortName(s) + ' already has that title.', 'warn'); return; }
    closeSheet();
    queue(e);
    toast('“' + v + '” given to ' + shortName(s), 'ok');
  }
  function removeTitle(id) {
    const i = S.outbox.findIndex(function (e) { return e.id === id; });
    closeSheet();
    if (i !== -1 && !Sync.inflight[id]) {
      S.outbox.splice(i, 1);
      saveOutbox();
      updateStatus();
    } else {
      queue({ t: 'title', id: uid(), at: nowMs(), x: 'U', u: id });
    }
    toast('Title removed', 'ok');
  }

  // ---- CHECKS
  function renderChecks() {
    setSeg('[data-act="checks-mode"]', 'data-mode', S.checksMode);
    $('checks-title').textContent = S.checksMode === 'rooms' ? 'Room Checks' : 'Roll Call';
    $('hc').classList.toggle('hidden', S.checksMode !== 'headcount');
    $('rc').classList.toggle('hidden', S.checksMode !== 'rooms');
    if (S.checksMode === 'rooms') renderRooms();
    else renderHeadcount();
  }

  function hcOptions(type) {
    const all = S.bundle.students;
    const uniq = function (f) {
      const set = dict();
      all.forEach(function (s) { const v = f(s); if (v) set[v] = 1; });
      return Object.keys(set).sort(cmp);
    };
    if (type === 'chap') return uniq(function (s) { return s.c; }).map(function (v) { return [v, v]; });
    if (type === 'bus') return S.ix.buses.map(function (v) { return [v, 'Bus ' + v]; });
    if (type === 'room') return S.ix.roomList.map(function (r) { return [r.rk, 'Room ' + r.rk]; });
    if (type === 'gender') return [['boy', 'Boys'], ['girl', 'Girls']];
    return [];
  }
  function hcList() {
    const t = S.rc.type;
    const v = S.rc.value;
    const all = S.bundle.students;
    let list;
    if (t === 'mine') list = S.ix.mine;
    else if (t === 'chap') list = all.filter(function (s) { return s.c === v; });
    else if (t === 'bus') list = all.filter(function (s) { return busKey(s.bus) === v; });
    else if (t === 'room') list = all.filter(function (s) { return s.rk === v; });
    else if (t === 'gender') list = all.filter(function (s) { return s.g === v; });
    else list = all;
    return list.slice().sort(SORTS.first);
  }
  function renderHeadcount() {
    if (!S.rc.type) {
      // First time: your group if you have one, else your bus, else everyone.
      const myBus = busKey(S.user && S.user.bus);
      S.rc.type = S.ix.mine.length ? 'mine' : (myBus && S.ix.buses.indexOf(myBus) !== -1 ? 'bus' : 'all');
      S.rc.value = S.rc.type === 'bus' ? myBus : '';
    }
    const type = S.rc.type;
    $('hc-type').value = type;
    const opts = hcOptions(type);
    const sel = $('hc-value');
    sel.classList.toggle('hidden', !opts.length);
    if (opts.length) {
      if (!opts.some(function (o) { return o[0] === S.rc.value; })) S.rc.value = opts[0][0];
      sel.innerHTML = opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === S.rc.value ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('');
    }
    const list = hcList();
    const shown = S.hcMissingOnly ? list.filter(function (s) { return !S.rc.present[s.k]; }) : list;
    const mb = $('hc-missing');
    mb.className = 'text-xs px-3 py-2 rounded-lg font-bold border ' + (S.hcMissingOnly ? 'bg-amber-500 text-white border-amber-600' : 'bg-white text-gray-600 border-gray-200');
    let msg = type === 'mine' && !S.ix.mine.length ? 'You don\'t have a group. Pick another list above.' : 'Nobody in this list.';
    if (S.hcMissingOnly && list.length) msg = 'Everyone is here!';
    $('hc-list').innerHTML = shown.length ? shown.map(hcRow).join('') : empty(msg, S.hcMissingOnly ? 'circle-check' : 'users');
    hcCount(list);
  }
  function hcCount(list) {
    const n = list.filter(function (s) { return S.rc.present[s.k]; }).length;
    $('hc-count').textContent = n;
    $('hc-total').textContent = '/ ' + list.length;
  }
  function hcRow(s) {
    const on = !!S.rc.present[s.k];
    return '<button type="button" data-act="hc" data-k="' + esc(s.k) + '" class="w-full text-left flex items-center justify-between gap-3 p-4 rounded-2xl border border-l-[6px] ' + genderAccent(s.g) + ' ' + (on ? 'bg-emerald-50 border-emerald-200' : 'bg-white border-gray-100') + ' shadow-sm">' +
      '<span class="min-w-0"><span class="block font-bold text-gray-900 text-lg leading-tight">' + esc(s.n) + '</span><span class="block text-xs text-gray-500 font-medium mt-0.5">Bus ' + esc(s.bus || '?') + ' · Room ' + esc(s.rk || '?') + ' · ' + esc(s.c || 'No chaperone') + '</span></span>' +
      '<span class="w-8 h-8 rounded-full border-2 flex items-center justify-center flex-shrink-0 text-base ' + (on ? 'bg-emerald-500 border-emerald-500 text-white' : 'bg-white border-gray-300 text-transparent') + '">' + ic('check') + '</span></button>';
  }
  function toggleHc(el) {
    const k = el.getAttribute('data-k');
    if (S.rc.present[k]) delete S.rc.present[k];
    else S.rc.present[k] = 1;
    saveRc();
    const s = S.ix.stu[k];
    if (S.hcMissingOnly && S.rc.present[k]) {
      el.style.opacity = '0.4';
      setTimeout(renderHeadcount, 250);
    } else if (s) {
      el.outerHTML = hcRow(s);
    }
    hcCount(hcList());
  }

  function renderRooms() {
    const f = roomFilter();
    const mine = myRooms();
    const states = roomState();
    const filters = [];
    if (Object.keys(mine).length) filters.push(['mine', 'My rooms']);
    filters.push(['boys', 'Boys'], ['girls', 'Girls'], ['all', 'All']);
    $('rc-filters').innerHTML = filters.map(function (x) {
      const on = x[0] === f;
      return '<button data-act="room-filter" data-f="' + x[0] + '" class="flex-shrink-0 px-4 py-2 rounded-xl text-sm font-extrabold border ' + (on ? 'bg-indigo-600 text-white border-indigo-700 shadow-sm' : 'bg-white text-gray-600 border-gray-200') + '">' + x[1] + '</button>';
    }).join('') + '<button data-act="room-pending" class="flex-shrink-0 ml-auto px-4 py-2 rounded-xl text-sm font-extrabold border ' + (S.roomPendingOnly ? 'bg-amber-500 text-white border-amber-600' : 'bg-white text-gray-600 border-gray-200') + '">Not yet</button>';
    const rooms = S.ix.roomList.filter(function (r) { return passRoom(r, f, mine); });
    const isSecure = function (r) { const st = states[r.rk]; return !!(st && st.st === 'SECURE'); };
    const secured = rooms.filter(isSecure).length;
    $('rc-summary').innerHTML = '<div class="bg-gradient-to-r from-indigo-50 to-slate-50 border border-indigo-100 rounded-2xl p-4 mb-3 grid grid-cols-3 gap-2 text-center shadow-sm">' +
      '<div><p class="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider">Rooms</p><p class="text-2xl font-extrabold text-slate-700">' + rooms.length + '</p></div>' +
      '<div><p class="text-[10px] font-extrabold text-emerald-600 uppercase tracking-wider">Secured</p><p class="text-2xl font-extrabold text-emerald-600">' + secured + '</p></div>' +
      '<div><p class="text-[10px] font-extrabold text-amber-600 uppercase tracking-wider">Not yet</p><p class="text-2xl font-extrabold text-amber-600">' + (rooms.length - secured) + '</p></div></div>';
    const shown = S.roomPendingOnly ? rooms.filter(function (r) { return !isSecure(r); }) : rooms;
    let msg = 'No rooms in this list.';
    if (!S.ix.roomList.length) msg = 'No room numbers on the Students tab yet.';
    else if (S.roomPendingOnly && rooms.length) msg = 'Every room here is secured!';
    $('rc-grid').innerHTML = shown.length ? shown.map(function (r) { return roomCard(r, states[r.rk]); }).join('') : '<div class="sm:col-span-2">' + empty(msg, S.roomPendingOnly ? 'circle-check' : 'door-closed') + '</div>';
  }
  function roomCard(r, st) {
    const secure = !!(st && st.st === 'SECURE');
    const accent = r.gender === 'girl' ? 'border-l-pink-300' : r.gender === 'boy' ? 'border-l-sky-300' : 'border-l-slate-300';
    let h = '<div class="rounded-2xl border-y border-r border-l-[6px] ' + accent + ' ' + (secure ? 'bg-indigo-50 border-indigo-200' : 'bg-white border-amber-200') + ' p-3.5 shadow-sm flex flex-col gap-2.5">';
    h += '<div class="flex justify-between items-start"><div><p class="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider">Room' + (r.gender === 'mixed' ? ' · check genders' : '') + '</p><p class="text-2xl font-extrabold text-gray-800 leading-none">' + esc(r.rk) + '</p></div>' +
      '<span class="text-xl ' + (secure ? 'text-indigo-600' : 'text-amber-400') + '">' + ic(secure ? 'door-closed' : 'door-open') + '</span></div>';
    h += '<div class="flex flex-wrap gap-1.5">' + r.students.map(function (s) {
      return '<button type="button" data-act="student" data-k="' + esc(s.k) + '" class="text-xs font-bold text-slate-700 bg-white border border-slate-200 rounded-lg px-2 py-1 inline-flex items-center gap-1">' + esc(shortName(s)) + '<span class="inline-flex gap-0.5">' + flagIcons(s) + '</span></button>';
    }).join('') + '</div>';
    if (secure) {
      h += '<div class="flex items-center justify-between gap-2 pt-2 border-t border-black/5"><span class="text-xs font-bold text-indigo-700">' +
        (st.pending ? ic('clock') + ' Secured · waiting to send' : 'Secured ' + clockText(st.at) + ' · ' + esc(st.by)) + '</span>' +
        '<button data-act="room" data-room="' + esc(r.rk) + '" data-st="PENDING" class="flex-shrink-0 bg-white border border-indigo-200 text-indigo-600 text-xs font-bold px-3 py-2 rounded-lg inline-flex items-center gap-1.5">' + ic('rotate-left') + ' Undo</button></div>';
    } else {
      if (st && st.st === 'PENDING') h += '<p class="text-[11px] font-bold text-amber-700">Reopened ' + clockText(st.at) + ' by ' + esc(st.by) + (st.pending ? ' · waiting to send' : '') + '</p>';
      h += '<button data-act="room" data-room="' + esc(r.rk) + '" data-st="SECURE" class="w-full bg-amber-50 text-amber-800 font-extrabold text-sm px-3 py-3 rounded-xl border border-amber-200 inline-flex items-center justify-center gap-2 active:bg-amber-100">' + ic('door-closed') + ' Mark secured</button>';
    }
    return h + '</div>';
  }

  // ---- GAMES (each game looks up the chaperone's key)
  const Game = { id: '', timer: 0 };
  // The games screen and the leaderboards are drawn by shared/portal.js, the same as in the student app.
  const PARTS = {
    icon: ic,
    play: function (g) { return 'data-act="game" data-game="' + g.id + '"'; },
    set: function (what, value) { return 'data-act="board" data-what="' + what + '" data-v="' + value + '"'; }
  };
  function openGames() {
    showView('games');
    Games.hurry();
  }
  function renderGames() {
    const show = function (id) { return !!(S.play && S.games[id]); };
    const el = $('view-games');
    const ids = GAMES.map(function (g) { return show(g.id); }).join();
    if (el.getAttribute('data-shown') !== ids) { // it may be drawn again while someone is reading it
      el.innerHTML = Portal.heading(PARTS, GAMES_NAME, 'data-act="boards"') + (GAMES.some(function (g) { return show(g.id); }) ? Portal.list(PARTS, show) : empty('No games are set up yet.', 'sports_esports'));
      el.setAttribute('data-shown', ids);
    }
    Portal.note();
  }

  // ---- LEADERBOARDS
  const board = { game: 'Artsy', level: 'Easy', by: 'people' };
  function openBoards() {
    openSheet(sheetHead('<span class="inline-flex items-center gap-2">' + ic('trophy', 'text-amber-500 text-3xl') + ' Leaderboards</span>') + '<div id="boards" class="p-5 pb-10"></div>');
    drawBoards('Loading the scores…');
    askScores({ boards: true }).then(boardsCame, function () { boardsCame(false); });
  }
  function drawBoards(message) {
    const el = $('boards');
    if (el) Portal.drawBoards(el, Portal.boards(PARTS, S.boards, board, message));
  }
  /** After asking the server for them. */
  function boardsCame(ok) {
    if (!$('boards') || $('sheet').classList.contains('hidden')) return;
    const why = Portal.scoresLate();
    drawBoards(why + ' Try again in a minute.');
    if (!ok && S.boards) toast(why + ' These are the last ones this phone saw.', 'warn');
  }
  /** shared/games.js saves the games on the phone. They get the play key, never this person's own key: that one opens health information. */
  function saveGames() { return Games.start(S.play ? S.games : {}, S.play, Portal.note).then(function () { return Games.setTrip(tripDates()); }); }
  /** When the games are open. The switch and the demo day are in the trip settings, and come with the scores. */
  function tripDates() {
    const set = S.scores && S.scores.trip || {};
    return S.bundle && { dates: S.bundle.trip.dates, active: set.active === true, demoDay: set.demoDay || '' };
  }
  function closeGames() {
    stopGame();
    Portal.note();
    $('games').classList.add('hidden');
    $('games').classList.remove('flex');
    document.body.classList.remove('overflow-hidden');
  }
  function stopGame() {
    Game.id = '';
    clearTimeout(Game.timer);
    $('game-frame').src = 'about:blank';
  }
  function loadGame(id) {
    const g = GAMES.filter(function (x) { return x.id === id; })[0];
    if (!g || !S.games[id] || !S.play) return;
    Game.id = id;
    $('game-title').textContent = g.name;
    $('games').classList.remove('hidden');
    $('games').classList.add('flex');
    document.body.classList.add('overflow-hidden');
    clearTimeout(Game.timer);
    const address = Games.address(id);
    if (!address) { gameMessage(Games.whyNot(id) || 'This game isn\'t on your phone yet. It needs a signal the first time.', !Games.whyNot(id)); return; }
    gameMessage('Opening ' + g.name + '…', false);
    Game.timer = setTimeout(function () { gameMessage('This is taking a while. Your signal may be weak.', true); }, 15000);
    $('game-frame').src = address;
  }
  function gameMessage(text, retry) {
    $('game-loading').classList.remove('hidden');
    $('game-loading').innerHTML = '<span class="text-4xl text-blue-500">' + (retry ? ic('triangle-exclamation', 'text-amber-500') : ic('sync', 'spin')) + '</span><p class="text-gray-600 font-bold text-base">' + text + '</p>' +
      (retry ? '<button data-act="game-retry" class="bg-blue-600 text-white font-bold px-5 py-3 rounded-2xl active:bg-blue-700">Try again</button>' : '');
  }
  /** The frame also "loads" when it's cleared, so only count it while a game is open. */
  function gameLoaded() {
    if (!Game.id || $('game-frame').src === 'about:blank') return;
    clearTimeout(Game.timer);
    $('game-loading').classList.add('hidden');
  }

  // ---- SHEETS, TOASTS, STATUS
  function sheetHead(title, sub) {
    return '<div class="sticky top-0 z-10 bg-white/95 backdrop-blur px-5 pt-5 pb-3 border-b border-gray-100 flex items-start justify-between gap-3 rounded-t-3xl">' +
      '<div class="min-w-0"><h3 class="font-extrabold text-xl text-slate-900 leading-tight">' + title + '</h3>' + (sub ? '<p class="text-sm font-bold text-slate-500 mt-1 leading-snug">' + sub + '</p>' : '') + '</div>' +
      '<button data-act="sheet-close" aria-label="Close" class="text-slate-500 p-2.5 -mr-1 rounded-full bg-gray-100 text-base flex-shrink-0">' + ic('xmark') + '</button></div>';
  }
  function openSheet(html) {
    $('sheet-body').innerHTML = html;
    $('sheet').classList.remove('hidden');
    $('sheet-panel').scrollTop = 0;
    document.body.classList.add('overflow-hidden');
  }
  function closeSheet() {
    $('sheet').classList.add('hidden');
    document.body.classList.remove('overflow-hidden');
    S.give = null;
    S.titleFor = null;
  }
  let toastTimer = 0;
  function toast(msg, tone) {
    const el = $('toast');
    el.textContent = msg;
    el.className = 'fixed left-1/2 -translate-x-1/2 bottom-[104px] z-[60] w-max max-w-[90vw] px-4 py-3 rounded-2xl shadow-lg text-sm font-bold text-center ' +
      (tone === 'warn' ? 'bg-amber-500 text-white' : tone === 'ok' ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-white');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.add('hidden'); }, tone === 'warn' ? 5000 : 2800);
  }
  function updateStatus() {
    if (!S.cred) return;
    const n = S.outbox.length;
    const off = navigator.onLine === false;
    let text;
    let dot;
    if (Sync.busy && n) { text = 'Sending ' + plural(n, 'tap') + '…'; dot = 'bg-blue-500 animate-pulse'; }
    else if (off) { text = 'Offline · ' + (n ? plural(n, 'tap') + ' saved on this phone' : 'showing saved data'); dot = 'bg-amber-500'; }
    else if (Sync.fails && Sync.why === 'stuck') { text = plural(n, 'tap') + ' waiting · the sheet didn\'t save them, retrying'; dot = 'bg-amber-500'; }
    else if (Sync.fails) { text = (n ? n + ' waiting · ' : '') + 'Can\'t reach server' + (S.lastOk ? ' · synced ' + agoText(S.lastOk) : ''); dot = 'bg-amber-500'; }
    else if (n) { text = plural(n, 'tap') + ' waiting to send…'; dot = 'bg-blue-500 animate-pulse'; }
    else if (!Sync.lastTry && S.lastOk) { text = 'Connecting… · last synced ' + agoText(S.lastOk); dot = 'bg-slate-300'; }
    else if (S.lastOk) { text = 'Up to date · synced ' + agoText(S.lastOk); dot = 'bg-emerald-500'; }
    else { text = 'Connecting…'; dot = 'bg-slate-300'; }
    $('status-text').textContent = text;
    $('status-dot').className = 'w-2 h-2 rounded-full ' + dot;
  }
  function spinRefresh(on) {
    const svg = $('btn-refresh').querySelector('svg');
    if (svg) svg.classList.toggle('spin', on);
  }
  function applyEco() {
    const on = !!S.prefs.eco;
    document.body.classList.toggle('eco', on);
    $('btn-eco').className = 'text-2xl p-2.5 rounded-full transition-colors flex items-center justify-center ' + (on ? 'text-emerald-600 bg-emerald-50' : 'text-slate-500');
  }

  // ---- APP INFO, DATA CHECK, SIGN OUT
  function openAbout() {
    let h = sheetHead('App Info', '');
    h += '<div class="p-5 flex flex-col gap-4 text-sm text-gray-700">';
    h += '<div class="text-center"><img src="logo.svg" alt="" class="h-16 mx-auto mb-3"><p class="font-extrabold text-lg text-slate-900 leading-tight">' + esc(document.title) + '</p><p class="text-xs font-bold text-gray-400 mt-1">Version ' + APP_VERSION + '</p></div>';
    h += '<div class="bg-blue-50 border border-blue-100 rounded-2xl p-4"><p class="font-extrabold text-blue-900 mb-2">What\'s new</p><ul class="list-disc pl-4 space-y-1 text-blue-800 font-medium text-[13px] leading-snug">' +
      '<li>Opens with no signal, once it\'s saved on your phone.</li>' +
      '<li>Works in dead zones: your taps wait on your phone and send themselves.</li>' +
      '<li>Meds: who\'s due now on your bus, PRN with "last given", a week grid, and Undo.</li>' +
      '<li>Room checks update on everyone\'s phone by themselves.</li>' +
      '<li>Give a Title: reward a student with a title for their app.</li>' +
      '<li>Share your bus\'s location with Mr. DiGaudio: a switch at the bottom of Home, off until you turn it on.</li>' +
      '<li>The ticker has bus rivalries, the Bus Cup, riddles, On this day facts and park closures.</li>' +
      '<li>Alerts are gone. We use the Remind app for those now.</li></ul></div>';
    h += '<div class="bg-gray-50 border border-gray-100 rounded-2xl p-4"><p class="font-extrabold text-gray-800 mb-1">Credits</p><p class="text-[13px] font-medium text-gray-600 leading-relaxed">Part of Monumental Trip, developed by Mr. DiGaudio for the HMS DC Trip. Built on GitHub Pages and Google Apps Script and styled with Tailwind CSS. Icons by Font Awesome (CC BY 4.0). Weather by <a href="https://open-meteo.com/" target="_blank" rel="noopener" class="underline">Open-Meteo.com</a> (CC BY 4.0).</p></div>';
    h += '<div class="bg-slate-50 border border-slate-200 rounded-2xl p-4"><p class="font-extrabold text-slate-800 mb-1 flex items-center gap-1.5">' + ic('bug', 'text-slate-400') + ' Support &amp; Feedback</p><p class="text-[13px] font-medium text-slate-600 leading-relaxed mb-3">If something breaks, please let me know so I can fix it.</p>' +
      (mailHref(S.support) ? '<a href="' + esc(mailHref(S.support)) + '?subject=' + encodeURIComponent(document.title + ' Bug Report') + '" class="flex items-center justify-center gap-2 w-full bg-white text-slate-700 text-sm font-bold px-4 py-2.5 rounded-xl border border-slate-200 shadow-sm active:bg-slate-100">' + ic('paper-plane', 'text-blue-500') + ' Report an Issue</a>' : '') + '</div>';
    h += '</div>';
    openSheet(h);
  }
  function openDataCheck() {
    const c = S.bundle.check || [];
    const look = { error: ['ban', 'text-red-600'], warn: ['triangle-exclamation', 'text-amber-500'], info: ['circle-info', 'text-sky-500'] };
    let h = sheetHead('Data check', c.some(function (x) { return x.lvl !== 'info'; }) ? 'Problems the app found in the sheet' : 'Everything looks good');
    h += '<div class="p-5 flex flex-col gap-3">' + (c.length ? c.map(function (x) {
      const l = look[x.lvl] || look.info;
      return '<div class="flex gap-3 items-start text-sm font-medium text-slate-700"><span class="text-base mt-0.5 ' + l[1] + '">' + ic(l[0]) + '</span><p>' + esc(x.txt) + '</p></div>';
    }).join('') : '') +
      '<p class="text-xs font-medium text-slate-400 mt-2">Fix anything listed in the sheet, or upstream in the Sorting App or the nurse\'s sheet. Phones pick up changes within a few minutes.</p></div>';
    openSheet(h);
  }
  function askSignout() {
    const n = S.outbox.length;
    let h = sheetHead('Clear saved data?', '');
    h += '<div class="p-5 flex flex-col gap-3 text-sm font-medium text-slate-700">';
    if (n) h += '<p class="font-extrabold text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">' + plural(n, 'tap') + ' haven\'t been sent yet and will be lost.</p>';
    h += '<p>This removes the roster, med info and your Roll Call check marks from this phone. Open your link from your email to sign in again.</p>';
    h += '<div class="flex gap-3 mt-2"><button data-act="sheet-close" class="flex-1 bg-gray-100 text-gray-700 font-bold py-3.5 rounded-2xl">Cancel</button><button data-act="signout-yes" class="flex-1 bg-red-600 text-white font-extrabold py-3.5 rounded-2xl">Clear</button></div></div>';
    openSheet(h);
  }
  function askHcReset() {
    let h = sheetHead('Reset Roll Call?', '');
    h += '<div class="p-5 flex flex-col gap-3 text-sm font-medium text-slate-700"><p>This clears every check mark on this phone.</p>' +
      '<div class="flex gap-3 mt-2"><button data-act="sheet-close" class="flex-1 bg-gray-100 text-gray-700 font-bold py-3.5 rounded-2xl">Cancel</button><button data-act="hc-reset-yes" class="flex-1 bg-blue-600 text-white font-extrabold py-3.5 rounded-2xl">Reset</button></div></div>';
    openSheet(h);
  }
  function signOut(why) {
    S.stopped = true;
    clearTimeout(Sync.timer);
    closeSheet();
    if (why === 'removed') {
      const kept = forgetTripData();
      showGate('Link not recognized', 'This link isn\'t on the chaperone list right now, so the trip data was removed from this phone. If that\'s a mistake, ask the trip leader to check the Chaperones tab, then open your link again.' +
        (kept ? ' ' + plural(kept, 'tap') + ' that hadn\'t been sent ' + (kept === 1 ? 'is' : 'are') + ' still saved and will send then.' : ''));
    } else {
      // Nobody would be left on this phone to turn it off. With no signal, the server forgets by itself in 3 hours.
      if (Share.on || Share.off) callServer(S.cred, { dataV: 'skip', liveV: S.liveV, spotOff: true }).catch(function () { /* see above */ });
      Share.on = Share.off = false;
      store.wipe();
      showGate('Signed out', 'The trip data was removed from this phone. Open your personal link from your email to sign in again.');
    }
  }
  /**
   * Removes the roster, meds and logs from this phone but keeps taps that
   * haven't been sent. If the Chaperones tab was only changed by mistake,
   * they still go out once the link works again. Returns how many were kept.
   */
  function forgetTripData() {
    const keep = {};
    ['cred', 'outbox', 'orphan', 'prefs'].forEach(function (k) { keep[k] = store.get(k); });
    store.wipe();
    Object.keys(keep).forEach(function (k) { if (keep[k]) store.set(k, keep[k]); });
    const ob = keep.outbox;
    return ob && Array.isArray(ob.list) ? ob.list.length : 0;
  }
  function showGate(title, msg) {
    $('gate-title').textContent = title;
    $('gate-msg').textContent = msg;
    $('gate').classList.remove('hidden');
    $('splash').classList.add('hidden');
  }
  function hideSplash() {
    const sp = $('splash');
    sp.classList.add('opacity-0');
    setTimeout(function () { sp.classList.add('hidden'); }, 300);
  }
  function splashError() {
    $('splash-msg').textContent = navigator.onLine === false ? 'No signal. Connect to the internet, then try again.' : 'Couldn\'t reach the server.';
    $('splash-retry').classList.remove('hidden');
    $('splash-dots').classList.add('hidden');
  }

  // ------------------------------------------------------------ taps
  const ACT = {
    nav: function (el) { showView(el.getAttribute('data-view')); },
    refresh: function () {
      syncNow({ force: true });
      if (Offline.stale && S.view === 'home' && !Share.asking) { location.reload(); return; }
      Offline.opened = Date.now();
      checkForUpdate(true);
    },
    eco: function () {
      S.prefs.eco = !S.prefs.eco;
      savePrefs();
      applyEco();
      toast(S.prefs.eco ? 'Power saver on: syncs less often, no animations' : 'Power saver off', 'ok');
      if (S.ix) renderRotator();
      schedule();
    },
    about: openAbout,
    share: toggleShare,
    retry: function () {
      $('splash-retry').classList.add('hidden');
      $('splash-dots').classList.remove('hidden');
      $('splash-msg').textContent = 'Loading the trip…';
      if (S.cred) syncNow({ checkData: true });
      else openNewLink();
    },
    signout: askSignout,
    'signout-yes': function () { signOut('self'); },
    'sheet-close': closeSheet,
    student: function (el) { openStudent(el.getAttribute('data-k')); },
    'student-meds': function (el) {
      const s = S.ix.stu[el.getAttribute('data-k')];
      closeSheet();
      if (!s) return;
      $('med-q').value = s.n;
      qClear('med-q');
      S.medTab = 'week';
      S.prefs.medBus = 'all';
      savePrefs();
      showView('meds');
    },
    'clear-q': function (el) {
      const input = $(el.getAttribute('data-for'));
      input.value = '';
      input.dispatchEvent(new Event('input'));
      input.focus();
    },
    'open-checks': function (el) { S.checksMode = el.getAttribute('data-mode'); showView('checks'); },
    'checks-mode': function (el) {
      S.checksMode = el.getAttribute('data-mode');
      renderChecks();
      if (isLiveView() && Date.now() - Sync.lastTry > 15000) syncNow({});
      else schedule();
    },
    'open-meds-due': function () { S.medTab = 'due'; S.medDate = ''; S.medSlot = ''; showView('meds'); },
    'itin-scope': function (el) { S.itinScope = el.getAttribute('data-scope'); renderItin(); showNow(); },
    'itin-date': function (el) { S.itinDate = el.getAttribute('data-d'); renderItin(); showNow(); },
    'med-tab': function (el) { S.medTab = el.getAttribute('data-tab'); renderMeds(); },
    'med-date': function (el) { S.medDate = el.getAttribute('data-d'); S.medSlot = currentSlot(S.medDate === today()); S.medPickAt = Date.now(); renderMeds(); },
    'med-slot': function (el) { S.medSlot = el.getAttribute('data-s'); S.medPickAt = Date.now(); renderMeds(); },
    give: function (el) { openGive(el.getAttribute('data-k'), el.getAttribute('data-d'), el.getAttribute('data-s'), el.getAttribute('data-med')); },
    'give-confirm': confirmGive,
    undo: function (el) { confirmTap(el, function () { undoMed(el.getAttribute('data-id')); }); },
    'title-pick': openTitlePick,
    'title-open': function (el) { openTitle(el.getAttribute('data-k')); },
    'title-type': function (el) { S.titleFor.y = el.getAttribute('data-y'); renderTitleType(); },
    'title-use': function (el) { $('title-text').value = el.getAttribute('data-v'); },
    'title-confirm': confirmTitle,
    'title-remove': function (el) { confirmTap(el, function () { removeTitle(el.getAttribute('data-id')); }, 'Tap again to remove'); },
    room: function (el) {
      queue({ t: 'room', id: uid(), at: nowMs(), room: el.getAttribute('data-room'), st: el.getAttribute('data-st') === 'PENDING' ? 'PENDING' : 'SECURE' });
    },
    'room-filter': function (el) { S.roomFilter = el.getAttribute('data-f'); S.prefs.roomFilter = S.roomFilter; savePrefs(); renderRooms(); },
    'room-pending': function () { S.roomPendingOnly = !S.roomPendingOnly; renderRooms(); },
    hc: function (el) { toggleHc(el); },
    'hc-missing': function () { S.hcMissingOnly = !S.hcMissingOnly; renderHeadcount(); },
    'hc-reset': askHcReset,
    'hc-reset-yes': function () { S.rc.present = dict(); saveRc(); closeSheet(); renderHeadcount(); },
    'data-check': openDataCheck,
    'games-open': openGames,
    'games-close': closeGames,
    boards: openBoards,
    board: function (el) { board[el.getAttribute('data-what')] = el.getAttribute('data-v'); drawBoards('Loading the scores…'); },
    'game-retry': function () { loadGame(Game.id); },
    game: function (el) { loadGame(el.getAttribute('data-game')); }
  };

  function onClick(e) {
    const el = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el) return;
    const fn = ACT[el.getAttribute('data-act')];
    if (fn) fn(el, e);
  }
  function qClear(id) {
    const input = $(id);
    const btn = document.querySelector('[data-for="' + id + '"]');
    if (btn) btn.classList.toggle('hidden', !input.value);
  }

  function bindEvents() {
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeSheet(); return; }
      const t = e.target;
      if (e.key === 'Enter' && t && t.id === 'title-text') { confirmTitle(); return; }
      if ((e.key === 'Enter' || e.key === ' ') && t && t.getAttribute && t.getAttribute('role') === 'button') { e.preventDefault(); onClick(e); }
    });
    $('roster-q').addEventListener('input', debounce(function () { qClear('roster-q'); if (S.ix) renderRoster(); }, 150));
    $('game-frame').addEventListener('load', gameLoaded);
    $('sheet-body').addEventListener('input', function (e) { if (e.target.id === 'title-q') renderTitlePeople(); });
    $('roster-sort').addEventListener('change', function () { if (S.ix) renderRoster(); });
    $('med-q').addEventListener('input', debounce(function () { qClear('med-q'); if (S.ix) renderMeds(); }, 150));
    $('med-bus').addEventListener('change', function (e) { S.prefs.medBus = e.target.value; savePrefs(); renderMeds(); updateBadges(); });
    $('hc-type').addEventListener('change', function (e) { S.rc.type = e.target.value; S.rc.value = ''; saveRc(); renderHeadcount(); });
    $('hc-value').addEventListener('change', function (e) { S.rc.value = e.target.value; saveRc(); renderHeadcount(); });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { Sync.hiddenAt = Date.now(); clearTimeout(Sync.timer); return; }
      const away = Date.now() - (Sync.hiddenAt || Date.now());
      if (Offline.stale && away > 300000 && !busyScreen()) { location.reload(); return; }
      if (away > 60000) Offline.opened = Date.now();
      checkForUpdate();
      shareIfDue();
      updateStatus();
      if (S.ix && S.view === 'itinerary' && away > 600000) showView('itinerary');
      else if (S.ix) render(S.view); // clocks and "tonight" may have moved on
      if (S.outbox.length || Date.now() - Sync.lastTry > 10000) syncNow({ checkData: away > 60000 });
      else schedule();
    });
    window.addEventListener('online', function () { updateStatus(); syncNow({}); });
    window.addEventListener('offline', updateStatus);
  }

  // ------------------------------------------------------------ sharing the bus's location
  /*
   * Off until this chaperone turns it on. Then, on trip days, the phone sends where it is when the
   * app opens and about every 15 minutes while it stays open. The server keeps only the latest spot.
   *   on:   the switch           off:  turned off, but the server hasn't been told yet
   *   spot: waiting to be sent   last: when the server last took one
   *   why:  what went wrong      tried, asking: so the phone is asked once at a time
   */
  const Share = { on: false, off: false, spot: null, last: 0, why: '', tried: 0, asking: false };
  function saveShare() { store.set('share', { u: owner(), on: Share.on, off: Share.off, last: Share.last }); }

  function toggleShare() {
    Share.on = !Share.on;
    Share.off = !Share.on;
    Share.spot = null;
    Share.why = '';
    Share.last = 0;
    saveShare();
    if (Share.on) findSpot(true); // asks for permission now, not in the middle of the trip
    else syncSoon();
    renderShare();
  }

  /** Sends a new spot if it's time for one. */
  function shareIfDue() {
    if (!Share.on || !S.bundle || document.hidden || !tripDay(today())) return;
    // Refused: asking again could bring up the phone's question every 15 minutes, so wait until the app is next opened.
    if (Share.why === 'refused' || Date.now() - Share.tried < TIMING.spotEvery) return;
    findSpot(false);
  }

  /**
   * Asks the phone where it is. Don't check navigator.permissions first: an iPhone
   * said "denied" there and then gave the location.
   */
  function findSpot(first) {
    if (Share.asking) return;
    if (!navigator.geolocation) { Share.why = 'refused'; renderShare(); return; }
    Share.asking = true;
    Share.tried = Date.now();
    const done = function (why, pos) {
      if (!Share.asking) return;
      Share.asking = false;
      clearTimeout(timer);
      if (!Share.on) return; // turned off while the phone was looking
      Share.why = why;
      if (pos && tripDay(today())) {
        const round = function (n) { return Math.round(n * 1000) / 1000; }; // about a block: enough for a bus
        Share.spot = { lat: round(pos.coords.latitude), lng: round(pos.coords.longitude), at: nowMs() };
        syncSoon();
      }
      if (first && why === 'refused') { Share.on = false; Share.off = true; saveShare(); syncSoon(); }
      renderShare();
    };
    const timer = setTimeout(function () { done('lost'); }, 60000); // some iPhones never answer
    navigator.geolocation.getCurrentPosition(function (pos) { done('', pos); }, function (err) { done(err.code === 1 ? 'refused' : 'lost'); }, { maximumAge: 300000, timeout: 30000 });
  }

  /** After a sync: what the server took. */
  function shareSent(res, spot) {
    if (res.spotOff && !Share.on) { Share.off = false; saveShare(); }
    if (spot && typeof res.spot === 'boolean') {
      if (Share.spot === spot) Share.spot = null;
      if (res.spot && Share.on) { Share.last = spot.at; saveShare(); }
    }
    renderShare();
  }

  function renderShare() {
    const el = $('home-share');
    const bus = S.user && S.user.bus;
    if (!bus && !Share.on) { el.innerHTML = ''; return; }
    let text = 'On trip days, sends Mr. DiGaudio roughly where Bus ' + bus + ' is while this app is open. Families won\'t see your name. Your phone may ask for permission the first few times.';
    let tone = 'text-gray-500';
    if (Share.why === 'refused') {
      text = 'Your phone didn\'t allow it. Turn on location for this app in your phone\'s settings, then ' + (Share.on ? 'close the app and open it again.' : 'try again.');
      tone = 'text-red-600';
    } else if (Share.on && !bus) text = 'You don\'t have a bus right now, so nothing is sent.';
    else if (Share.on && Share.asking) text = 'Finding your location. If your phone asks, tap Allow.';
    else if (Share.on && Share.why === 'lost') text = 'Couldn\'t find your location just now. It will try again.';
    else if (Share.on && S.bundle && !tripDay(today())) {
      const d = S.bundle.trip.dates;
      text = d.length && today() < d[0] ? '' : 'It only sends on trip days.';
    }
    else if (Share.on && Share.spot) text = 'Waiting to send.';
    else if (Share.on && Share.last) text = 'Bus ' + bus + ' last sent ' + agoText(Share.last) + '.';
    el.innerHTML = '<button data-act="share" role="switch" aria-checked="' + Share.on + '" ' + (text ? 'aria-describedby="share-text" ' : '') + 'class="w-full bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex items-center gap-3 text-left">' +
      '<span class="text-2xl text-blue-500">' + ic('map-location-dot') + '</span><span class="flex-1 text-base font-bold text-gray-700 leading-tight">Share my bus\'s location</span>' +
      '<span class="flex-shrink-0 w-12 h-7 rounded-full p-1 transition-colors ' + (Share.on ? 'bg-blue-600' : 'bg-gray-300') + '"><span class="block w-5 h-5 rounded-full bg-white shadow-sm transition-transform' + (Share.on ? ' translate-x-5' : '') + '"></span></span></button>' +
      (text ? '<p id="share-text" class="mt-2 px-4 text-xs font-medium ' + tone + '">' + esc(text) + '</p>' : '');
  }

  // ------------------------------------------------------------ opening with no signal
  const Offline = { ready: false, failed: false, stale: false, reg: null, checked: Date.now(), opened: Date.now() };
  function setUpOffline() {
    if (!('serviceWorker' in navigator)) { Offline.failed = true; return; }
    // A new version takes over by itself, but this page still runs the old one. If they only just
    // opened the app or tapped refresh, switch now. Otherwise wait until they come back to it.
    const hadOne = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadOne) return;
      Offline.stale = true;
      if (Date.now() - Offline.opened < 15000 && S.view === 'home' && !busyScreen() && !Share.asking) location.reload();
    });
    navigator.serviceWorker.register('sw.js').then(function (reg) { Offline.reg = reg; })
      .catch(function (err) {
        if (hadOne) return; // already saved, just no signal to check for a new version
        if (window.console) console.warn('Offline copy failed: ' + err);
        if (navigator.onLine !== false) { Offline.failed = true; Health.note('Save the app for no signal', err); renderOffline(); }
      });
    navigator.serviceWorker.ready.then(function () { Offline.ready = true; Offline.failed = false; Health.checkVersion('chaperone'); renderOffline(); });
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () { /* the phone decides */ });
  }
  /** An iPhone can keep the app open in the background for days, so opening it often doesn't load the page again. */
  function checkForUpdate(now) {
    if (!Offline.reg || navigator.onLine === false || (!now && Date.now() - Offline.checked < 300000)) return;
    Offline.checked = Date.now();
    Offline.reg.update().catch(function () { /* no signal */ });
  }
  function busyScreen() {
    return !$('sheet').classList.contains('hidden') || !$('games').classList.contains('hidden');
  }

  // ------------------------------------------------------------ start
  let newKey = ''; // a link this phone hasn't used before, until the server says it's good
  function goodKey(k) { return /^[A-Za-z0-9]{20,64}$/.test(k) ? k : ''; }

  function start() {
    Health.start('chaperone');
    hydrateIcons(document);
    bindEvents();
    setUpOffline();
    S.prefs = store.get('prefs') || {};
    applyEco();

    if (!SERVER) { showGate('Not set up yet', 'This page doesn\'t have its server address yet. The trip leader needs to add it to config.js.'); return; }
    const typed = (new URLSearchParams(location.search).get('k') || '').trim();
    const saved = store.get('cred');
    const key = goodKey(typed) || (typed ? '' : goodKey(saved && saved.k || ''));
    if (!key) {
      if (typed) badLink();
      else showGate('Access Link Required', 'Please open the personal link from your email.');
      return;
    }
    // Keep the key in the address: an iPhone's Home Screen icon opens this address and can't see what Safari saved.
    if (!typed) history.replaceState(null, '', location.pathname + '?k=' + key);
    if (saved && saved.k === key) { begin(key); syncNow({ checkData: true }); }
    else { newKey = key; openNewLink(); }
  }

  function badLink() {
    showGate('Link not recognized', 'This link doesn\'t match anyone on the chaperone list. Use the link from your email, or ask the trip leader to check your key on the Chaperones tab and send you a new link.');
  }

  /** Checks a new link with the server before anything already saved on this phone is touched. */
  function openNewLink() {
    $('splash-msg').textContent = 'Loading the trip…';
    callServer({ k: newKey }, { checkData: true, split: true, dataV: '', liveV: '' }).then(function (res) {
      if (res && res.code === 'AUTH') { badLink(); return; }
      if (!res || res.ok !== true) throw new Error(res && res.msg || 'The server had a problem.');
      handOver(newKey, res.user);
      begin(newKey);
      Sync.lastTry = Sync.lastData = Date.now();
      applySync(res, true, []);
      loadScores(true);
      updateStatus();
      if (S.outbox.length) syncNow({}); else schedule();
      flushOrphan();
    }).catch(function (err) {
      if (window.console) console.warn('Opening the link failed: ' + (err && err.message || err));
      splashError();
    });
  }

  /**
   * This phone last used a different link. Clears its data but keeps unsent taps.
   * Same person with a new key: the taps carry over to the new link.
   * Someone else: they're sent under that person's own link.
   */
  function handOver(key, user) {
    const saved = store.get('cred');
    if (!saved || !saved.k || saved.k === key) return;
    const meta = store.get('meta');
    const samePerson = !!(user && user.email && meta && meta.user && meta.user.email === user.email);
    const ob = store.get('outbox');
    const old = store.get('orphan');
    const left = old && Array.isArray(old.list) ? old.list.length : 0;
    store.wipe();
    store.set('prefs', S.prefs);
    const unsent = ob && ob.u === saved.k && Array.isArray(ob.list) ? ob.list : [];
    if (unsent.length && samePerson) store.set('outbox', { u: key, list: unsent });
    if (left) store.set('orphan', old);
    else if (unsent.length && !samePerson) store.set('orphan', { cred: { k: saved.k }, list: unsent });
  }

  /** Shows what's saved on this phone and starts the clocks. */
  function begin(key) {
    S.cred = { k: key };
    store.set('cred', S.cred);
    loadSaved();
    if (S.bundle) {
      buildIndex();
      foldMeds();
      showView('home');
      updateBadges();
      hideSplash();
      renderOffline();
    } else {
      $('splash-msg').textContent = 'Loading the trip…';
    }
    updateStatus();
    setInterval(function () {
      // Clocks move on: "5 min ago", which med time is due now, which night it is.
      updateStatus();
      if (!S.ix || document.hidden) return;
      if (document.activeElement && document.activeElement.tagName === 'SELECT') return; // don't close an open picker
      foldMeds();
      updateBadges();
      if (S.view === 'meds' || S.view === 'itinerary' || (S.view === 'checks' && S.checksMode === 'rooms')) render(S.view);
      else if (S.view === 'home') { renderQuick(); renderShare(); }
      shareIfDue();
    }, 30000);
    shareIfDue();
    setTimeout(loadWeather, 1200);

    // For checking things from the browser console. Nothing here is secret: it's all on the phone already.
    window.DCP = { version: APP_VERSION, state: S, sync: syncNow };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
