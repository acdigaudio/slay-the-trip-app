/*
 * The student app - the screens
 *
 * The data and the code that reads the sheet stay in Google Apps Script
 * (Student/Code.js in the private slay-the-trip repo). This page talks to it
 * only through callServer(). No student information belongs in this repo.
 *
 * sw.js keeps a copy of these files on the phone, so the app opens with no
 * signal. The student's own trip data is saved in localStorage.
 *
 * Buttons say what they do with data-do="name of a function in ACTIONS", and
 * data-arg / data-arg2 for its inputs.
 */
    const SERVER = String(window.PORTAL_SERVER || '').trim();
    const DATA_VERSION = 'v24'; // change this if the shape of the saved data changes
    let injectedKey = '';
    let studentData = {};
    let titleType = 'words'; // or 'emoji', which is a whole title by itself
    let cachedItinerary = null;
    let currentTab = 'home';
    
    // Itinerary State Tracking
    let currentItineraryView = 'myBus'; 
    let currentItineraryDay = 'Monday';

    // What it says and when comes from shared/ticker.js. This page adds the weather and the looks.
    let tickerItems = [];
    let tickerTimer;
    let tickerData = null; // the last weather and scores this phone got
    let tickerTurn = 0;    // times around, so each one has a different fact and game
let currentWordlyDifficulty = 'Easy';

function setWordlyDiff(diff) {
    currentWordlyDifficulty = diff;
    renderDrawerLeaderboard();
}
    let batterySaverEnabled = safeStorageGet('hms_battery_saver') === 'true';

    function escapeHTML(str) {
        return String(str == null ? "" : str).replace(/[&<>'"]/g, c => '&#' + c.charCodeAt(0) + ';');
    }

// Central bus → color mapping. Buses 1/2/3 always get the same colors;
    // callers can override the "unknown bus" fallback for their context.
    function getBusStyle(busNum, fallbackPill = "bg-slate-50 border-slate-200 text-slate-600", fallbackIcon = "text-slate-400") {
        const styles = {
            "1": { pill: "bg-yellow-50 border-yellow-300 text-yellow-800", icon: "text-yellow-600" },
            "2": { pill: "bg-blue-50 border-blue-200 text-blue-800", icon: "text-blue-500" },
            "3": { pill: "bg-orange-50 border-orange-200 text-orange-800", icon: "text-orange-500" },
            "4": { pill: "bg-green-50 border-green-200 text-green-800", icon: "text-green-500" }
        };
        return styles[busNum] || { pill: fallbackPill, icon: fallbackIcon };
    }

    function parseFuzzyTime(timeStr) {
        if (!timeStr || timeStr === "TBD") return { start: 24, end: 24 };
        const normalized = timeStr.toLowerCase().trim();
        const periods = { 'morning': { start: 6, end: 11.99 }, 'afternoon': { start: 12, end: 17.99 }, 'noon': { start: 12, end: 12.99 }, 'midday': { start: 12, end: 12.99 }, 'evening': { start: 18, end: 20.99 }, 'night': { start: 21, end: 23.99 } };
        for (const [period, range] of Object.entries(periods)) {
            if (normalized.includes(period)) return range;
        }
        const timeMatch = normalized.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/);
        if (timeMatch) {
            let hours = parseInt(timeMatch[1], 10);
            const minutes = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
            const modifier = timeMatch[3];
            if (modifier === 'pm' && hours < 12) hours += 12;
            if (modifier === 'am' && hours === 12) hours = 0;
            const exactTime = hours + (minutes / 60);
            return { start: exactTime, end: exactTime + 1.5 };
        }
        return { start: 0, end: 24 };
    }

    function safeStorageGet(key) { try { return localStorage.getItem(key); } catch(e) { return null; } }
    function safeStorageSet(key, val) { try { localStorage.setItem(key, val); } catch(e) { Health.note('Save on this phone', e); } }
    
    // ------------------------------------------------------------ server calls
    // The only place that talks to the server. The body goes as plain text because
    // Apps Script can't answer the check browsers make before sending JSON.
    // Fails with err.fromServer = true when the server itself said no.
    // health is what the phone tells the dashboard about itself. See shared/health.js.
    function callServer(fn, args) {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 45000);
        const health = Health.report({ saved: isSaved() });
        return fetch(SERVER, { method: 'POST', body: JSON.stringify({ cred: { k: injectedKey }, fn: fn, args: args || {}, health: health }), credentials: 'omit', cache: 'no-store', signal: ctl.signal })
            .then(r => r.json())
            .then(res => {
                if (res && res.ok) { Health.sent(health); return res.data; }
                throw Object.assign(new Error(res && res.msg || 'The server had a problem.'), { fromServer: true });
            })
            .catch(err => { Health.noteCall('Reach the server', err); throw err; })
            .finally(() => clearTimeout(timer));
    }

    // ------------------------------------------------------------ opening with no signal
    const offline = { ready: false, failed: false, stale: false, reg: null, checked: Date.now(), opened: Date.now() };
    function setUpOffline() {
        if (!('serviceWorker' in navigator)) { offline.failed = true; return; }
        // A new version takes over by itself, but this page still runs the old one. If they only just
        // opened the app or tapped refresh, switch now. Otherwise wait until they come back to it.
        const hadOne = !!navigator.serviceWorker.controller;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (!hadOne) return;
            offline.stale = true;
            if (Date.now() - offline.opened < 15000 && currentTab === 'home' && !isBusy()) location.reload();
        });
        navigator.serviceWorker.register('sw.js').then(reg => { offline.reg = reg; })
            .catch(err => {
                if (hadOne) return; // already saved, just no signal to check for a new version
                console.warn('Offline copy failed: ' + err);
                if (navigator.onLine !== false) { offline.failed = true; Health.note('Save the app for no signal', err); showOfflineNote(); }
            });
        navigator.serviceWorker.ready.then(() => { offline.ready = true; offline.failed = false; Health.checkVersion('student'); showOfflineNote(); });
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    }
    // An iPhone can keep the app open in the background for days, so opening it often doesn't load the page again.
    function checkForUpdate(now) {
        if (!offline.reg || navigator.onLine === false || (!now && Date.now() - offline.checked < 300000)) return;
        offline.checked = Date.now();
        offline.reg.update().catch(() => {});
    }

    // Whether the app will open with no signal: both the screens and the student's data are on the phone.
    function isSaved() { return offline.ready && !!safeStorageGet('hms_local_student_' + DATA_VERSION + '_' + injectedKey); }

    // The line at the bottom of Home that says whether the app will open with no signal.
    function showOfflineNote() {
        const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) && !navigator.standalone;
        let text = 'Saving the app to this phone…';
        if (isSaved()) text = 'Saved on this phone. Opens without signal.' + (iphone ? ' If you add it to your Home Screen, open it from there once on wifi too.' : '');
        else if (offline.failed || offline.ready) text = "This phone couldn't save the app, so it needs a signal to open. Private browsing or full storage can cause this.";
        document.getElementById('offline-note').textContent = studentData.success ? text : '';
    }
    function showOfflineBadge(on) { document.getElementById('offline-badge').classList.toggle('hidden', !on); }

    // ------------------------------------------------------------ start
    const goodKey = k => /^[A-Za-z0-9]{20,64}$/.test(k || '') ? k : '';

    Health.start('student');
    window.onload = function() {
        setUpOffline();
        if (batterySaverEnabled) applyBatterySaverState(true);
        if (!SERVER) { showRetryUI("Not Set Up Yet", "This page doesn't have its server address yet. Mr. DiGaudio needs to add it.", false); return; }

        const typed = (new URLSearchParams(location.search).get('k') || '').trim();
        injectedKey = typed ? goodKey(typed) : goodKey(safeStorageGet('hms_saved_key'));
        if (!injectedKey) {
            showRetryUI(typed ? "This Link Doesn't Work" : "Magic Link Required", "Please click the personalized access link sent to your school email to securely enter the portal.", false);
            return;
        }
        // Keep the key in the address: an iPhone's Home Screen icon opens this address and can't see what Safari saved.
        if (!typed) history.replaceState(null, '', location.pathname + '?k=' + injectedKey);

        const localStudentData = safeStorageGet('hms_local_student_' + DATA_VERSION + '_' + injectedKey);
        if (localStudentData) {
            try { cachedItinerary = JSON.parse(safeStorageGet('hms_itinerary')); } catch(e) {}
            try { games = JSON.parse(safeStorageGet('hms_games')) || {}; } catch(e) {}
            Games.start(games, injectedKey, showGamesNote).then(() => Games.setTrip(tripDates(studentData && studentData.settings)));
            try { initializeData(JSON.parse(localStudentData), true); } catch(e) { console.error("Cache parsing error", e); Health.note('Open the saved data', e); }
            try {
                const ticker = JSON.parse(safeStorageGet('hms_ticker'));
                if (ticker) { globalLeaderboardCache = ticker.leaderboards || null; buildTickerSlides(ticker); }
            } catch(e) {}
            showOfflineNote();
        }

        const firstLoad = canRetry => loadPortalData(ok => {
            if (ok) {
                // Tells the dashboard this phone is ready, once it's had time to save the app.
                const randomDelay = Math.floor(Math.random() * 20000) + 5000;
                setTimeout(() => { callServer('logLogin').catch(() => {}); }, randomDelay);
            } else if (canRetry && navigator.onLine !== false) {
                // Google runs about 30 calls at once. If everyone opens together, try once more
                // at a random moment, so the phones spread out.
                setTimeout(() => firstLoad(false), 3000 + Math.random() * 7000);
            } else if (!studentData.success) showRetryUI();
            // With saved data on the phone, keep showing it without a message.
        });
        firstLoad(true);
    };

    // Gets the latest trip data and shows it. Calls done(true) when it worked.
    // refresh is true for the refresh button, which also gets changes from the last two minutes.
    let lastLoadAt = 0;
    let lastLoadFailed = false;
    let games = {}; // each game's address, by name
    function loadPortalData(done, refresh = false) {
        lastLoadAt = Date.now();
        return callServer('load', { refresh: refresh }).then(payload => {
            lastLoadFailed = false;
            if (!payload.student.success) {
                // Not on the list any more, or a link that never worked. Only this link's data goes.
                try { localStorage.removeItem('hms_local_student_' + DATA_VERSION + '_' + injectedKey); localStorage.removeItem('hms_local_student_titles_' + injectedKey); } catch(e) {}
                if (safeStorageGet('hms_saved_key') === injectedKey) try { localStorage.removeItem('hms_saved_key'); } catch(e) {}
                document.getElementById('main-app').classList.add('hidden');
                showRetryUI("Access Denied", payload.student.error, false);
                return;
            }

            if (safeStorageGet('hms_saved_key') !== injectedKey) forgetOtherStudents();
            safeStorageSet('hms_saved_key', injectedKey);
            safeStorageSet('hms_local_student_' + DATA_VERSION + '_' + injectedKey, JSON.stringify(payload.student));
            safeStorageSet('hms_itinerary', JSON.stringify(payload.itinerary));
            if (payload.ticker && !payload.ticker.at) payload.ticker.at = Date.now();
            safeStorageSet('hms_ticker', JSON.stringify(payload.ticker));
            safeStorageSet('hms_games', JSON.stringify(payload.games));
            games = payload.games || {};
            Games.start(games, injectedKey, showGamesNote).then(() => Games.setTrip(tripDates(payload.student.settings))).then(() => Games.setPaused(payload.paused)).then(() => Games.prepare());
            showOfflineBadge(false);
            const shownBefore = JSON.stringify([studentData && studentData.bus, cachedItinerary]);
            cachedItinerary = payload.itinerary;
            initializeData(payload.student, false);
            showOfflineNote();
            // Redraw the itinerary if it's on the screen and something changed
            const changed = JSON.stringify([payload.student.bus, cachedItinerary]) !== shownBefore;
            if (currentTab === 'itinerary' && changed) switchItineraryDay(currentItineraryDay);
            if (payload.ticker && !globalLeaderboardCache) globalLeaderboardCache = payload.ticker.leaderboards || null;
            buildTickerSlides(payload.ticker);
            done(true);
        }).catch(err => {
            lastLoadFailed = true;
            showOfflineBadge(true);
            done(false);
        });
    }

    // This phone last used someone else's link.
    function forgetOtherStudents() {
        try {
            Object.keys(localStorage).filter(k => k.startsWith('hms_local_student_')).forEach(k => localStorage.removeItem(k));
        } catch(e) {}
    }

    const isOpen = id => !document.getElementById(id).classList.contains('hidden');
    const isBusy = () => isOpen('game-overlay') || isOpen('title-modal');

    // Signal is back. Everyone on a bus gets it at the same moment, so spread out.
    window.addEventListener('online', () => {
        if (!lastLoadFailed) return;
        setTimeout(() => { if (lastLoadFailed && !document.hidden && !isBusy()) loadPortalData(() => {}); }, Math.random() * 8000);
    });
    window.addEventListener('offline', () => { if (studentData.success) showOfflineBadge(true); });

    // Coming back to the app after two minutes or more gets the latest data quietly.
    document.addEventListener('visibilitychange', () => {
        if (document.hidden || !lastLoadAt) return;
        if (Date.now() - lastLoadAt < (lastLoadFailed ? 15000 : 120000)) return;
        if (isBusy()) return; // don't interrupt
        if (offline.stale) { location.reload(); return; }
        offline.opened = Date.now();
        checkForUpdate();
        loadPortalData(() => {});
    });

    window.addEventListener('scroll', () => {
        const btn = document.getElementById('back-to-top');
        if (window.scrollY > 280) btn.classList.remove('opacity-0', 'translate-y-4', 'pointer-events-none');
        else btn.classList.add('opacity-0', 'translate-y-4', 'pointer-events-none');
    });
    function scrollToTop() { window.scrollTo({ top: 0, behavior: 'smooth' }); }

    function toggleBatterySaver() {
        batterySaverEnabled = !batterySaverEnabled;
        safeStorageSet('hms_battery_saver', batterySaverEnabled.toString());
        applyBatterySaverState(false);
    }

    function applyBatterySaverState(isInit = false) {
        const btn = document.getElementById('battery-saver-btn');
        if (batterySaverEnabled) {
            btn.classList.add('text-emerald-400', 'bg-emerald-900/40');
            btn.classList.remove('text-slate-400', 'hover:bg-slate-800');
            document.body.classList.add('battery-saver-active');
            clearTimeout(tickerTimer);
            document.getElementById('ticker-widget').classList.add('hidden');
            if (!isInit) showToast("Power Saver ON: Animations paused.", "success");
        } else {
            btn.classList.remove('text-emerald-400', 'bg-emerald-900/40');
            btn.classList.add('text-slate-400', 'hover:bg-slate-800');
            document.body.classList.remove('battery-saver-active');
            buildTickerSlides(tickerData);
            if (!isInit) showToast("Power Saver OFF: Animations are back.", "success");
        }
    }

    function manualRefresh() {
        const btn = document.getElementById('manual-refresh-btn');
        const icon = document.getElementById('manual-refresh-icon');
        if (btn && btn.disabled) return;
        if (offline.stale && currentTab === 'home' && !isBusy()) { location.reload(); return; }
        offline.opened = Date.now();
        checkForUpdate(true);
        if(icon) icon.classList.add('animate-spin', 'text-emerald-400');
        if(btn) { btn.disabled = true; btn.classList.add('opacity-50', 'cursor-not-allowed'); btn.classList.remove('hover:bg-slate-800'); }
        loadPortalData(ok => {
            showToast(ok ? "You're up to date!" : "Couldn't refresh. Check your signal and try again.", ok ? "success" : "error");
            if(icon) icon.classList.remove('animate-spin', 'text-emerald-400'); 
            if(btn) { btn.disabled = false; btn.classList.remove('opacity-50', 'cursor-not-allowed'); btn.classList.add('hover:bg-slate-800'); }
        }, true);
    }

    function switchTab(tabId) {
        if (currentTab === tabId) return;
        const oldTab = document.getElementById('tab-' + currentTab);
        if (oldTab) {
            oldTab.classList.add('opacity-0', 'translate-y-4');
            setTimeout(() => {
                oldTab.classList.add('hidden');
                const newTab = document.getElementById('tab-' + tabId);
                if (newTab) {
                    newTab.classList.remove('hidden');
                    void newTab.offsetWidth; 
                    newTab.classList.remove('opacity-0', 'translate-y-4');
                    window.scrollTo({top: 0, behavior: 'smooth'});
                }
            }, 75);
        }
        
        currentTab = tabId;
        
        ['home', 'itinerary', 'games'].forEach(t => {
            const el = document.getElementById('nav-' + t);
            if(el) {
               el.querySelector('.nav-icon').className = 'nav-icon material-symbols-outlined text-[26px] text-slate-400 transition-colors duration-300';
               el.querySelector('.nav-text').className = 'nav-text text-[10px] font-bold text-slate-400 transition-colors duration-300 uppercase tracking-widest';
            }
        });

        const activeNav = document.getElementById('nav-' + tabId);
        if (activeNav) {
            let color = tabId === 'home' ? 'text-indigo-600' : tabId === 'itinerary' ? 'text-emerald-500' : 'text-amber-500';
            const icon = activeNav.querySelector('.nav-icon');
            icon.classList.replace('text-slate-400', color);
            icon.classList.add('animate-bounce-short');
            activeNav.querySelector('.nav-text').classList.replace('text-slate-400', color);
        }

        if (tabId === 'itinerary') loadItinerary();
        if (tabId === 'games') loadGames();
    }

function getWeatherIcon(code) {
        if (code === undefined || code === null) return 'partly_cloudy_day';
        if (code === 0) return 'clear_day';
        if (code === 1 || code === 2) return 'partly_cloudy_day';
        if (code === 3) return 'cloud';
        if (code === 45 || code === 48) return 'foggy';
        if (code >= 51 && code <= 67) return 'rainy';
        if (code >= 71 && code <= 77) return 'snowing';
        if (code >= 80 && code <= 82) return 'rainy';
        if (code >= 85 && code <= 86) return 'snowing';
        if (code >= 95) return 'thunderstorm';
        return 'partly_cloudy_day'; 
    }

// Starts the ticker with new weather and scores.
function buildTickerSlides(data) {
    tickerData = data;
    fillTicker();
    document.getElementById('ticker-widget').classList.toggle('hidden', !tickerItems.length || batterySaverEnabled);
    startTickerLoop();
}

function tickerWeather() {
    const w = tickerData && tickerData.weather;
    if (!w || Date.now() - tickerData.at > 3 * 3600000) return ''; // old weather is worse than none
    return `<span class="inline-flex items-center flex-wrap justify-center gap-1.5"><span class="material-symbols-outlined text-[22px] text-sky-400">${getWeatherIcon(w.dcCode)}</span> <span class="text-sky-100">DC:</span> <strong class="text-white">${w.dc}°F</strong> <span class="mx-1.5 text-slate-600">|</span> <span class="material-symbols-outlined text-[22px] text-sky-400">${getWeatherIcon(w.hanCode)}</span> <span class="text-sky-100">Hanover:</span> <strong class="text-white">${w.hanover}°F</strong></span>`;
}

const TRIP_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday'];

// Works out what to show right now. Runs each time around, so it follows the clock.
function fillTicker() {
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const settings = studentData.settings || {};
    // Demo Day, or a sheet with no Trip Start Date, goes by the day of the week.
    let tripDay = null;
    if (settings.demoDay) tripDay = TRIP_DAYS.indexOf(getTripDay());
    else if (!settings.tripStart) tripDay = studentData.tripActive === false ? -1 : TRIP_DAYS.indexOf(getTripDay());

    const events = [];
    TRIP_DAYS.forEach((name, day) => ((cachedItinerary || {})[name] || []).forEach(ev => events.push({ day: day, time: ev.time, item: ev.event, bus: ev.bus })));

    const boards = (tickerData && tickerData.leaderboards) || {};
    const scores = ['Trivia', 'Artsy', 'Artifact', 'Wordly_Easy', 'Wordly_Medium', 'Wordly_Hard'].map(game => ({
        game: game,
        players: (boards[game] || []).map(s => s.name),
        buses: (boards[game + '_Buses'] || []).map(b => ({ bus: b.bus, score: b.total }))
    }));
    const at = tickerData && tickerData.at;
    const old = at && Date.now() - at > 30 * 60000;

    tickerItems = TripTicker.build({
        audience: 'student',
        date: now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()),
        hour: now.getHours() + now.getMinutes() / 60,
        tripStart: settings.tripStart, tripDay: tripDay,
        events: events, bus: studentData.bus, scores: scores,
        scoresNote: old ? 'as of ' + new Date(at).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '',
        turn: tickerTurn++
    }).map(tickerSlide).filter(Boolean);
}

// The icon and color for something on the itinerary.
function eventLook(name) {
    if (/\beat|lunch|dinner|breakfast|meal|food|snack|\bbreak|party/i.test(name)) return { icon: 'restaurant', colorKey: 'orange' };
    if (/hotel|check/i.test(name)) return { icon: 'hotel', colorKey: 'indigo' };
    if (/\bbus|depart|arrive|travel/i.test(name)) return { icon: 'directions_bus', colorKey: 'blue' };
    if (/museum|tour|visit|memorial|monument|smithsonian|theat/i.test(name)) return { icon: 'account_balance', colorKey: 'purple' };
    return { icon: 'schedule', colorKey: 'emerald' };
}

// One message as HTML.
function tickerSlide(m) {
    if (m.kind === 'weather') return tickerWeather();
    const icon = (name, color) => `<span class="material-symbols-outlined text-[22px] ${color}">${name}</span>`;

    if (m.kind === 'plan') {
        const look = eventLook(m.item);
        const color = { orange: 'text-orange-400', indigo: 'text-indigo-400', blue: 'text-blue-400', purple: 'text-purple-400', emerald: 'text-emerald-400' }[look.colorKey];
        const [label, labelColor] = { now: ['Now:', 'text-red-400 animate-pulse'], next: ['Up Next:', 'text-amber-400'], later: ['Later:', 'text-slate-400'] }[m.state];
        return `<span class="inline-flex items-center flex-wrap justify-center gap-1.5 cursor-pointer hover:opacity-80 transition" data-do="navigateToItineraryEvent" data-arg="${TRIP_DAYS[m.day]}" data-arg2="${encodeURIComponent(m.item).replace(/'/g, '%27')}">${icon(look.icon, color)} <span class="${labelColor} font-bold">${label}</span> <strong class="text-white">${escapeHTML((m.time ? m.time + ' - ' : '') + m.item)}</strong></span>`;
    }

    // A small heading with something under it
    const card = (name, color, labelColor, label, body) => `<div class="flex flex-col items-center justify-center gap-1"><div class="flex items-center gap-1.5"><span class="material-symbols-outlined text-[18px] ${color}">${name}</span> <span class="${labelColor} font-bold uppercase tracking-wider text-[11px]">${escapeHTML(label)}</span></div><div class="flex flex-wrap items-center justify-center gap-y-1">${body}</div></div>`;

    if (m.kind === 'players' || m.kind === 'buses') {
        const [name, color, labelColor] = {
            Artsy: ['palette', 'text-indigo-400', 'text-indigo-100'],
            Artifact: ['travel_explore', 'text-emerald-400', 'text-emerald-100'],
            Trivia: ['quiz', 'text-rose-400', 'text-rose-100']
        }[m.game] || ['match_word', 'text-amber-400', 'text-amber-100'];
        const rows = m.places.map((p, i) => `<span class="whitespace-nowrap"><span class="${['text-amber-400', 'text-slate-300', 'text-orange-400'][i]} font-black text-[11px]">${['1st', '2nd', '3rd'][i]}</span> <strong class="text-white">${escapeHTML(p.name)}</strong>${p.score ? ` <span class="${color} font-extrabold">${p.score}</span>` : ''}</span>`);
        return card(m.kind === 'buses' ? 'directions_bus' : name, color, labelColor, m.label + (m.note ? ' ' + m.note : ''), rows.join('<span class="mx-1.5 text-slate-600">|</span>'));
    }
    if (m.label) {
        const [name, color, labelColor] = { fact: ['lightbulb', 'text-amber-400', 'text-amber-100'], recap: ['map', 'text-emerald-400', 'text-emerald-100'], tomorrow: ['schedule', 'text-sky-400', 'text-sky-100'] }[m.kind];
        return card(name, color, labelColor, m.label, `<span class="text-white">${escapeHTML(m.text)}</span>`);
    }
    const [name, color] = { hello: ['wb_sunny', 'text-amber-400'], night: ['bedtime', 'text-indigo-400'], countdown: ['luggage', 'text-sky-400'], tip: ['info', 'text-sky-400'], quiet: ['account_balance', 'text-slate-400'] }[m.kind];
    return `<div class="flex items-center justify-center gap-3">${icon(name, color)}<span class="text-white">${escapeHTML(m.text)}</span></div>`;
}

    function startTickerLoop() {
        clearTimeout(tickerTimer);
        if (batterySaverEnabled) return; 

        let idx = 0;
        const content = document.getElementById('ticker-content');
        
        const renderSlide = () => {
            content.style.opacity = 0;
            content.style.transform = "translateY(5px)";
            tickerTimer = setTimeout(() => {
                if (idx >= tickerItems.length) { idx = 0; fillTicker(); }
                if (!tickerItems.length) { document.getElementById('ticker-widget').classList.add('hidden'); return; }
                content.innerHTML = tickerItems[idx++];
                
                const words = content.innerText.trim();
                const size = words.length > 90 ? 'text-[12px] sm:text-[13px]' : words.length > 60 ? 'text-[13px] sm:text-[14px]' : 'text-[15px] sm:text-base';
                content.className = "absolute w-full h-full flex items-center justify-center px-4 py-2 transition-all duration-500 " + size + " font-medium text-center leading-snug";

                content.style.opacity = 1; content.style.transform = "translateY(0)";
                tickerTimer = setTimeout(renderSlide, TripTicker.readingTime(words));
            }, 400); 
        };
        renderSlide(); 
    }

    function navigateToItineraryEvent(day, encodedEventName) {
        switchTab('itinerary');
        const targetEventName = decodeURIComponent(encodedEventName);
        
        const performFocusAnimation = () => {
            switchItineraryDay(day);
            setTimeout(() => {
                const cards = document.querySelectorAll('.itin-card-wrapper');
                for (let cardWrapper of cards) {
                    if (cardWrapper.getAttribute('data-event-name') === targetEventName) {
                        cardWrapper.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        const innerCard = cardWrapper.querySelector('.itin-card');
                        if (innerCard) {
                            innerCard.classList.add('ring-4', 'ring-emerald-400/50', 'border-emerald-400');
                            setTimeout(() => { innerCard.classList.remove('ring-4', 'ring-emerald-400/50', 'border-emerald-400'); }, 2500);
                        }
                        break;
                    }
                }
            }, 300); 
        };

        if (cachedItinerary) {
            document.getElementById('itinerary-loading').classList.add('hidden');
            performFocusAnimation();
        } else {
            loadItinerary();
        }
    }

    function showToast(msg, type = 'error') {
        const container = document.getElementById('toast-container');
        const toast = document.createElement('div');
        const bgClass = type === 'error' ? 'bg-red-600' : 'bg-emerald-600';
        const icon = type === 'error' ? 'error' : 'check_circle';
        
        toast.className = bgClass + " text-white px-5 py-3.5 rounded-2xl shadow-xl flex items-center gap-3 transition-all duration-300 transform -translate-y-10 opacity-0";
        toast.innerHTML = '<span class="material-symbols-outlined">' + icon + '</span><span class="text-[15px] font-bold tracking-wide">' + escapeHTML(msg) + '</span>';
        
        container.appendChild(toast);
        setTimeout(() => { toast.classList.remove('-translate-y-10', 'opacity-0'); }, 10);
        setTimeout(() => { toast.classList.add('-translate-y-10', 'opacity-0'); setTimeout(() => toast.remove(), 300); }, 3000);
    }

function showRetryUI(title = "Connection Is Slow", msg = "The server is taking a bit longer to respond.", showBtn = true) {
    const appLoading = document.getElementById('app-loading');
    
    appLoading.style.display = 'flex'; 

    let btnHtml = showBtn ? '<button data-do="reloadPage" class="bg-slate-900 hover:bg-black text-white font-bold px-8 py-3.5 rounded-2xl transition active:scale-95 shadow-md w-full">Retry Connection</button>' : '';
    
    appLoading.innerHTML = 
        '<div class="bg-white p-8 rounded-3xl mx-4 border border-slate-200 text-center shadow-xl flex flex-col items-center mt-20">' +
        '<span class="material-symbols-outlined text-5xl mb-4 text-amber-500 animate-bounce">wifi_find</span>' +
        '<p class="font-extrabold text-xl text-slate-900 tracking-tight">' + escapeHTML(title) + '</p>' +
        '<p class="text-sm text-slate-500 mb-6 mt-2 font-medium">' + escapeHTML(msg) + '</p>' +
        btnHtml + '</div>';
}

    function getTripDay() {
        if (studentData.settings && studentData.settings.demoDay) {
            let d = studentData.settings.demoDay.trim();
            return d.charAt(0).toUpperCase() + d.slice(1).toLowerCase();
        }
        return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date().getDay()];
    }

    function initializeData(data, isCached) {
        if (!data.success) { showRetryUI("Access Denied", data.error, false); return; }
        studentData = data;
        
        const busStr = data.bus ? data.bus.toString().trim() : "";
        const busMatch = busStr.match(/\d+/);
        document.body.setAttribute('data-bus', busMatch ? busMatch[0] : "default");

        document.getElementById('app-loading').style.display = 'none';
        const mainApp = document.getElementById('main-app');
        mainApp.classList.remove('hidden');
        setTimeout(() => mainApp.classList.remove('opacity-0'), 10);

        document.getElementById('display-name').innerText = data.name;
        showTitle(document.getElementById('display-title'), titleText(data.currentTitle), '18px');
        document.getElementById('display-points').innerText = data.points + ' pts';
        document.getElementById('display-room').innerText = data.room;
        document.getElementById('display-bus').innerText = data.bus;
        document.getElementById('display-chap').innerText = data.chaperone;

        const rmContainer = document.getElementById('display-roommates');
        if (data.roommates && data.roommates.length > 0) {
            rmContainer.innerHTML = '';
            data.roommates.forEach(r => {
                const el = document.createElement('div');
                el.className = "bg-slate-50 border border-slate-200 px-3 py-3 rounded-xl shadow-sm flex flex-col justify-center";
                
                const nameSpan = document.createElement('span');
                nameSpan.className = "text-sm font-bold text-slate-800 leading-tight truncate";
                nameSpan.textContent = r.name;
                
                const titleSpan = document.createElement('span');
                titleSpan.className = "text-[9px] font-bold text-indigo-500 bg-white px-2 py-0.5 rounded-md w-max mt-1.5 uppercase tracking-wider border border-indigo-100";
                showTitle(titleSpan, r.title, '16px');
                
                el.appendChild(nameSpan); el.appendChild(titleSpan); rmContainer.appendChild(el);
            });
        } else {
            rmContainer.innerHTML = '<span class="text-slate-400 italic text-sm font-medium">None assigned yet</span>';
        }

        if (data.masterTitles) showTitles();
    }

    // An emoji title has no root
    function titleText(t) { return (t.prefix + ' ' + t.root).trim(); }
    // Titles are in small print, too small for an emoji by itself
    function isEmojiTitle(text) { return !!text && !/[\p{L}]/u.test(text); }
    function showTitle(el, text, emojiSize) {
        el.textContent = text;
        el.style.fontSize = isEmojiTitle(text) ? emojiSize : '';
    }

    // The server says which titles are unlocked, and how to earn the rest.
    // Data saved on the phone by an older version doesn't, so only the starters show until the next load.
    function isUnlocked(t) { return t.unlocked === undefined ? ['', 'default', 'starter'].includes(String(t.unlockType).toLowerCase()) : t.unlocked; }

    function showTitles() {
        const { prefixes, roots, emojis = [] } = studentData.masterTitles;
        document.getElementById('title-types').classList.toggle('hidden', !emojis.length);
        populateDropdown('emoji-select', emojis, studentData.currentTitle.prefix);
        populateDropdown('prefix-select', prefixes, studentData.currentTitle.prefix);
        populateDropdown('root-select', roots, studentData.currentTitle.root);
        showTitlesToEarn([].concat(
            prefixes.map(t => ({ ...t, type: 'Adjective' })),
            roots.map(t => ({ ...t, type: 'Root' })),
            emojis.map(t => ({ ...t, type: 'Emoji' }))
        ).filter(t => t.group)); // starters have no group
        celebrateNewTitles([].concat(prefixes, roots, emojis).filter(t => t.unlocked).map(t => t.name));
    }

    function populateDropdown(id, titles, selected) {
        const selectEl = document.getElementById(id);
        selectEl.innerHTML = '';
        titles.filter(isUnlocked).forEach(t => {
            const opt = document.createElement('option');
            opt.value = t.name;
            opt.textContent = t.name;
            if (t.name === selected) opt.selected = true;
            selectEl.appendChild(opt);
        });
    }

    // One fold-out per game, with how to earn each title. Secret ones stay ??? until they're earned.
    const TITLE_GROUPS = ['DC Trivia', 'Wordly', 'Artifact Investigator', 'Artsy Idler', 'The DC Trail', 'Every game', 'More ways'];
    function showTitlesToEarn(titles) {
        const box = document.getElementById('titles-to-earn');
        const open = Array.from(box.querySelectorAll('details[open]')).map(d => d.dataset.group);
        const groups = TITLE_GROUPS.map(name => {
            const all = titles.filter(t => t.group === name);
            return { name, all, earned: all.filter(t => t.unlocked).length };
        }).filter(g => g.all.length);
        document.getElementById('titles-to-earn-box').classList.toggle('hidden', !groups.length);
        box.innerHTML = groups.map(g => {
            const rank = t => t.unlocked ? 2 : t.secret ? 1 : 0;
            const rows = g.all.slice().sort((a, b) => rank(a) - rank(b)).map(t => {
                const note = t.unlocked ? (t.secret ? 'Secret title found!' : 'Unlocked!') : t.secret ? 'Secret. Play to find out!' : t.hint;
                const count = t.need && !t.unlocked ? `<span class="text-xs font-extrabold text-indigo-500 shrink-0">${Number(t.now)}/${Number(t.need)}</span>` : '';
                return `<div class="flex items-center gap-3 py-2.5 border-t border-slate-100">
                    <span class="w-5 text-center shrink-0">${t.unlocked ? '✅' : t.secret ? '❓' : '🔒'}</span>
                    <div class="flex-1 min-w-0"><p class="font-bold text-slate-800 text-sm">${escapeHTML(t.name)} <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider">${t.type}</span></p>
                    <p class="text-xs font-medium text-slate-500">${escapeHTML(note || '')}</p></div>${count}</div>`;
            }).join('');
            return `<details data-group="${g.name}" ${open.includes(g.name) ? 'open' : ''} class="bg-white border border-slate-200 rounded-2xl px-4">
                <summary class="py-3 flex items-center justify-between cursor-pointer font-bold text-sm text-slate-800"><span>${g.name}</span><span class="text-xs font-bold text-slate-500">${g.earned} of ${g.all.length}</span></summary>${rows}</details>`;
        }).join('');
    }

    // Says so when a title has been unlocked since the last time. Saved per phone, by student.
    function celebrateNewTitles(names) {
        const key = 'hms_local_student_titles_' + injectedKey; // starts like the student's data, so it's cleared with it
        let before = null;
        try { before = JSON.parse(safeStorageGet(key)); } catch(e) {}
        if (!names.length) return;
        // Added to what was there, so a game whose scores couldn't be read for a while isn't announced again
        safeStorageSet(key, JSON.stringify(Array.from(new Set((Array.isArray(before) ? before : []).concat(names)))));
        if (!Array.isArray(before)) return;
        const fresh = names.filter(n => !before.includes(n));
        if (fresh.length === 1) showToast(`New title: ${fresh[0]}! Tap your title to wear it.`, 'success');
        else if (fresh.length) showToast(`${fresh.length} new titles! Tap your title to try them.`, 'success');
    }

    function pickedTitle() {
        const value = id => document.getElementById(id).value;
        return titleType === 'emoji' ? { prefix: value('emoji-select'), root: '' } : { prefix: value('prefix-select'), root: value('root-select') };
    }
    function updatePreview() { showTitle(document.getElementById('modal-preview'), titleText(pickedTitle()) || '🔒', '32px'); }
    function setTitleType(type) {
        titleType = type;
        document.getElementById('title-words').classList.toggle('hidden', type !== 'words');
        document.getElementById('title-emoji').classList.toggle('hidden', type !== 'emoji');
        document.querySelectorAll('#title-types button').forEach(b => {
            const on = b.getAttribute('data-arg') === type;
            b.setAttribute('aria-pressed', on);
            ['bg-white', 'shadow-sm', 'text-indigo-700'].forEach(c => b.classList.toggle(c, on));
            b.classList.toggle('text-slate-500', !on);
        });
        updatePreview();
    }
    function openTitleModal() { document.getElementById('title-modal').classList.remove('hidden'); setTimeout(() => { document.getElementById('title-modal-content').classList.remove('translate-y-full'); }, 10); setTitleType(!studentData.currentTitle.root && (studentData.masterTitles.emojis || []).length ? 'emoji' : 'words'); }
    function closeTitleModal() { document.getElementById('title-modal-content').classList.add('translate-y-full'); setTimeout(() => { document.getElementById('title-modal').classList.add('hidden'); }, 300); }
    
    function saveTitle() {
        const btn = document.getElementById('save-title-btn');
        const pick = pickedTitle();
        if (!pick.prefix) { showToast("You haven't unlocked an emoji yet.", "error"); return; }
        btn.innerHTML = '<span class="material-symbols-outlined text-sm animate-spin">refresh</span> Saving...'; 
        btn.disabled = true; btn.classList.add('opacity-70', 'cursor-not-allowed');

        callServer('saveTitle', pick).then(res => {
            showTitle(document.getElementById('display-title'), titleText(res), '18px');
            studentData.currentTitle = {prefix: res.prefix, root: res.root};
            safeStorageSet('hms_local_student_' + DATA_VERSION + '_' + injectedKey, JSON.stringify(studentData));
            closeTitleModal(); showToast("Title updated!", "success");
        }).catch(err => {
            showToast(err.fromServer ? err.message : "Titles need a signal to save. Try again when you have one.", "error");
        }).finally(() => {
            btn.innerHTML = 'Save Title'; btn.disabled = false; btn.classList.remove('opacity-70', 'cursor-not-allowed');
        });
    }

    function loadItinerary() {
        if (cachedItinerary) {
            document.getElementById('itinerary-loading').classList.add('hidden');
            let day = getTripDay();
            if (!['Monday', 'Tuesday', 'Wednesday', 'Thursday'].includes(day)) day = 'Monday';
            switchItineraryDay(day);
        } else {
            document.getElementById('itinerary-loading').classList.remove('hidden');
            document.getElementById('itinerary-content').classList.add('hidden');
            loadPortalData(ok => { if (ok && currentTab === 'itinerary') loadItinerary(); });
        }
    }
    
    function toggleItineraryView(view) {
        if (currentItineraryView === view) return; 
        currentItineraryView = view;

        const btnMyBus = document.getElementById('btn-itin-mybus');
        const btnAll = document.getElementById('btn-itin-all');

        if (view === 'myBus') {
            btnMyBus.className = "flex-1 py-2 text-sm font-bold rounded-lg bg-white shadow-sm text-slate-800 transition-all uppercase tracking-wider";
            btnAll.className = "flex-1 py-2 text-sm font-bold rounded-lg text-slate-500 hover:text-slate-800 transition-all uppercase tracking-wider";
        } else {
            btnAll.className = "flex-1 py-2 text-sm font-bold rounded-lg bg-white shadow-sm text-slate-800 transition-all uppercase tracking-wider";
            btnMyBus.className = "flex-1 py-2 text-sm font-bold rounded-lg text-slate-500 hover:text-slate-800 transition-all uppercase tracking-wider";
        }

        if (cachedItinerary && currentItineraryDay) {
            switchItineraryDay(currentItineraryDay); 
        }
    }

    function switchItineraryDay(day) {
        currentItineraryDay = day; 
        
        ['Monday', 'Tuesday', 'Wednesday', 'Thursday'].forEach(t => {
            const tab = document.getElementById('tab-' + t);
            if (t === day) tab.className = "flex-1 py-2.5 px-4 rounded-xl text-sm font-bold bg-slate-900 text-white shadow-md transition scale-[1.02]";
            else tab.className = "flex-1 py-2.5 px-4 rounded-xl text-sm font-bold bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-700 transition";
        });

        const content = document.getElementById('itinerary-content');
        content.classList.remove('hidden');
        
        const allEvents = cachedItinerary[day] || [];
        
        const events = allEvents.filter(ev => {
            if (currentItineraryView === 'allBuses') return true;
            
            let evBus = (ev.bus || "All").toString().toLowerCase().trim();
            if (evBus === "all" || evBus === "") return true;
            
            let myBus = studentData.bus ? studentData.bus.toString().trim() : "";
            return evBus.includes(myBus);
        });

        if (!events.length) return content.innerHTML = '<div class="text-center py-12 bg-slate-50 rounded-3xl border border-slate-200 mt-4"><p class="text-slate-400 font-bold">Nothing scheduled.</p></div>';
        
        content.innerHTML = '';
        const timelineBox = document.createElement('div');
        timelineBox.className = "relative pl-6 border-l-[3px] border-slate-200 space-y-6 mt-4";
        
        const cardTemplate = document.getElementById('tmpl-itin-card');
        const fragment = document.createDocumentFragment();

        const now = new Date();
        const currentFloatTime = now.getHours() + (now.getMinutes() / 60);
        const realToday = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][now.getDay()];
        const demoDay = studentData.settings && studentData.settings.demoDay ? studentData.settings.demoDay.trim() : null;
        const formattedDemoDay = demoDay ? demoDay.charAt(0).toUpperCase() + demoDay.slice(1).toLowerCase() : null;
        const isActuallyToday = formattedDemoDay ? (day === formattedDemoDay) : (day === realToday);

        const styles = {
            orange: { border: 'border-orange-400', dot: 'bg-orange-500 ring-orange-200', text: 'text-orange-600', ring: 'ring-orange-300', badge: 'bg-orange-500' },
            indigo: { border: 'border-indigo-400', dot: 'bg-indigo-500 ring-indigo-200', text: 'text-indigo-600', ring: 'ring-indigo-300', badge: 'bg-indigo-500' },
            blue:   { border: 'border-blue-400', dot: 'bg-blue-500 ring-blue-200', text: 'text-blue-600', ring: 'ring-blue-300', badge: 'bg-blue-500' },
            purple: { border: 'border-purple-400', dot: 'bg-purple-500 ring-purple-200', text: 'text-purple-600', ring: 'ring-purple-300', badge: 'bg-purple-500' },
            emerald:{ border: 'border-emerald-400', dot: 'bg-emerald-500 ring-emerald-200', text: 'text-emerald-600', ring: 'ring-emerald-300', badge: 'bg-emerald-500' }
        };

        events.forEach(ev => {
            const clone = document.importNode(cardTemplate.content, true);
            const wrapper = clone.querySelector('.itin-card-wrapper');
            const card = clone.querySelector('.itin-card');
            const dot = clone.querySelector('.itin-dot');
            const timeMarker = clone.querySelector('.itin-time-marker');
            
            const { icon, colorKey } = eventLook(ev.event);
            const style = styles[colorKey];

            card.classList.replace('border-slate-200', style.border);
            dot.className = `itin-dot w-3 h-3 rounded-full shadow-[0_0_0_3px_rgba(241,245,249,1)] ring-2 ${style.dot}`;
            timeMarker.classList.add(style.text);
            wrapper.setAttribute('data-event-name', ev.event);
            clone.querySelector('.itin-icon').textContent = icon;
            clone.querySelector('.itin-time-text').textContent = ev.time || 'TBD';
            clone.querySelector('.itin-title').textContent = ev.event;

            const busBadge = clone.querySelector('.itin-bus-badge');
            const busText = clone.querySelector('.itin-bus-text');
            const evBusStr = (ev.bus || "All").toString().trim();
            
            if (busBadge && busText) {
                const busIcon = busBadge.querySelector('.material-symbols-outlined');
                
                if (currentItineraryView === 'allBuses' && evBusStr.toLowerCase() !== 'all' && evBusStr !== '') {
                    busBadge.classList.remove('hidden');
                    busText.textContent = 'Bus ' + evBusStr;
                    
                    const busMatch = evBusStr.match(/\d+/);
                    const busNum = busMatch ? busMatch[0] : "default";
                    
const style = getBusStyle(busNum, "bg-indigo-50 border-indigo-200 text-indigo-800", "text-indigo-500");
                    let badgeClass = style.pill;
                    let iconClass = style.icon;
                    
                    busBadge.className = `itin-bus-badge text-[9px] font-bold px-1.5 py-0.5 rounded flex items-center gap-0.5 uppercase tracking-wider border ${badgeClass}`;
                    if (busIcon) busIcon.className = `material-symbols-outlined text-[11px] ${iconClass}`;
                }
            }

            if (isActuallyToday && ev.time && ev.time !== "TBD") {
                const timeRange = parseFuzzyTime(ev.time);
                if (currentFloatTime > timeRange.end) {
                    wrapper.classList.add('opacity-50', 'scale-[0.98]');
                    card.classList.remove('bg-white'); card.classList.add('bg-slate-50/50');
                } else if (currentFloatTime >= timeRange.start && currentFloatTime <= timeRange.end) {
                    card.classList.add('ring-4', style.ring, 'shadow-md');
                    const badge = clone.querySelector('.itin-now-badge');
                    badge.classList.remove('hidden'); badge.classList.add(style.badge);
                }
            }

            if (ev.notes) {
                const notesWrap = clone.querySelector('.itin-notes-wrap');
                notesWrap.className = "itin-notes-wrap mt-2 mb-3";
                let linkifiedNotes = escapeHTML(ev.notes).replace(/(https?:\/\/[^\s]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer" class="text-indigo-500 underline font-bold">Link</a>');
                notesWrap.innerHTML = '<p class="text-[13px] text-slate-600 font-medium leading-relaxed">' + linkifiedNotes + '</p>';
            }

            if (ev.location) {
                const locWrap = clone.querySelector('.itin-location-wrap');
                let mapsUrl = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(ev.location);
                locWrap.innerHTML = `<a href="${mapsUrl}" target="_blank" rel="noopener noreferrer" class="w-full bg-slate-50 hover:bg-slate-100 text-slate-700 py-3 px-4 rounded-xl font-extrabold flex items-center justify-center gap-2 mt-3 transition active:scale-95 shadow-sm border border-slate-200/80 text-sm tracking-tight"><span class="material-symbols-outlined text-[20px] text-slate-400">location_on</span>Open Map</a>`;
            }
            fragment.appendChild(clone);
        });
        timelineBox.appendChild(fragment);
        content.appendChild(timelineBox);
    }

/* ==========================================
 * GAMES HUB ROUTING
 * ========================================== */
function loadGames() { Games.hurry(); }

// When the games are open. See setTrip in shared/games.js.
function tripDates(settings) {
    if (!settings) return null;
    const [y, m, d] = (settings.tripStart || '').split('-').map(Number);
    const dates = settings.tripStart ? TRIP_DAYS.map((name, i) => new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10)) : [];
    const demo = (settings.demoDay || '').trim();
    return { dates, active: settings.tripActive !== false, demoDay: demo.charAt(0).toUpperCase() + demo.slice(1).toLowerCase() };
}

// The games are saved on the phone by shared/games.js.
function showGamesNote() {
    Games.statusLine().then(text => {
        document.getElementById('games-note').textContent = text;
        document.getElementById('games-closed').textContent = Games.isClosed() ? Games.closedText() : '';
        document.querySelectorAll('[data-do=launchGame]').forEach(button => {
            const about = button.querySelector('[data-about]');
            if (!about.dataset.text) about.dataset.text = about.textContent;
            about.textContent = !Games.isClosed() && Games.whyNot(button.dataset.arg2) || about.dataset.text; // paused
        });
    });
}

function launchGame(title, name) {
    const baseUrl = games[name] || '';
    const saved = Games.address(name);
    if (!saved && Games.whyNot(name)) { showToast(Games.whyNot(name), "error"); return; } // the old page doesn't know
    if (baseUrl && !saved && navigator.onLine === false) { showToast("This game isn't on your phone yet. It needs a signal the first time.", "error"); return; }
    const overlay = document.getElementById('game-overlay');
    const iframe = document.getElementById('game-frame');
    
    document.getElementById('game-overlay-title').innerText = title;
    
    if (saved) {
        iframe.src = saved;
    } else if (baseUrl) { // the game's page in Apps Script, until this phone has saved the game
        // Determine whether to use '?' or '&' based on the base URL
        const separator = baseUrl.includes('?') ? '&' : '?';
        
        // Construct the magic link with the student's key
        const magicUrl = `${baseUrl}${separator}k=${encodeURIComponent(injectedKey)}`;
        
        // Load the authenticated URL into the iframe
        iframe.src = magicUrl;
    } else {
        showToast("This game is locked or coming soon!", "success");
        return; 
    }
    
    overlay.classList.remove('hidden');
    setTimeout(() => {
        overlay.classList.remove('translate-y-full');
    }, 10);
}
function closeGame() {
    const overlay = document.getElementById('game-overlay');
    overlay.classList.add('translate-y-full');
    
    setTimeout(() => {
        overlay.classList.add('hidden');
        document.getElementById('game-frame').src = "about:blank"; // Nuke the src to save memory
        showGamesNote();
    }, 300);
}

let currentDrawerGame = 'Artsy';
let globalLeaderboardCache = null;
let currentLbView = 'individuals'; // 'individuals' or 'buses'

function switchLbView(view) {
    currentLbView = view;
    renderDrawerLeaderboard();
}



function openLeaderboardDrawer() {
    const drawer = document.getElementById('leaderboard-drawer');
    const content = document.getElementById('leaderboard-drawer-content');
    
    drawer.classList.remove('hidden');
    setTimeout(() => {
        content.classList.remove('translate-y-full');
    }, 10);

    // Fetch fresh data asynchronously whenever drawer opens
    renderDrawerLeaderboard(); // the last scores this phone saw, if any
    callServer('leaderboards').then(data => {
        globalLeaderboardCache = data;
        renderDrawerLeaderboard();
    }).catch(() => {
        if (globalLeaderboardCache) { showToast("No signal. These are the last scores this phone saw.", "error"); return; }
        document.getElementById('drawer-lb-list').innerHTML = `<p class="text-center text-slate-400 py-4 text-sm font-medium">Failed to load scores. Check cell service!</p>`;
    });
}

function closeLeaderboardDrawer() {
    const content = document.getElementById('leaderboard-drawer-content');
    content.classList.add('translate-y-full');
    setTimeout(() => {
        document.getElementById('leaderboard-drawer').classList.add('hidden');
    }, 300);
}

function switchDrawerGame(gameKey) {
    currentDrawerGame = gameKey;
    
    // Reset all chips
    document.querySelectorAll('.game-chip').forEach(btn => {
        btn.className = "game-chip shrink-0 px-4 py-2 text-xs font-bold rounded-xl transition-all uppercase tracking-wider bg-slate-100 text-slate-600";
    });
    
    // Highlight selected chip
    const activeBtn = document.getElementById(`chip-${gameKey}`);
    let activeClass = "bg-indigo-600 text-white shadow-sm";
    if (gameKey === 'Artifact') activeClass = "bg-emerald-600 text-white shadow-sm";
    if (gameKey === 'Trivia') activeClass = "bg-rose-600 text-white shadow-sm";
    if (gameKey.includes('Wordly')) activeClass = "bg-amber-600 text-white shadow-sm";
    
    activeBtn.className = `game-chip shrink-0 px-4 py-2 text-xs font-bold rounded-xl transition-all uppercase tracking-wider ${activeClass}`;
    
    renderDrawerLeaderboard();
}

// Helper function to format large numbers (k, M, B, T)
function formatAbbreviatedNumber(num) {
    if (num >= 1e12) return (num / 1e12).toFixed(1).replace(/\.0$/, '') + 'T';
    if (num >= 1e9) return (num / 1e9).toFixed(1).replace(/\.0$/, '') + 'B';
    if (num >= 1e6) return (num / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    if (num >= 1e3) return (num / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
    return num.toString();
}

function renderDrawerLeaderboard() {
    if (!globalLeaderboardCache) return;
    
    const listContainer = document.getElementById('drawer-lb-list');
    
    let boardData = [];
    let subNavHtml = '';

    // 1. Wordly Sub-navigation logic
    if (currentDrawerGame === 'Wordly') {
        boardData = globalLeaderboardCache['Wordly_' + currentWordlyDifficulty] || [];
        subNavHtml = `
        <div class="flex justify-center gap-2 mb-3">
            <button data-do="setWordlyDiff" data-arg="Easy" class="px-4 py-1.5 rounded-full text-xs font-bold transition-colors ${currentWordlyDifficulty === 'Easy' ? 'bg-green-100 text-green-700 border border-green-300 shadow-sm' : 'bg-slate-50 text-slate-500 border border-slate-200 hover:bg-slate-100'}">Easy</button>
            <button data-do="setWordlyDiff" data-arg="Medium" class="px-4 py-1.5 rounded-full text-xs font-bold transition-colors ${currentWordlyDifficulty === 'Medium' ? 'bg-amber-100 text-amber-700 border border-amber-300 shadow-sm' : 'bg-slate-50 text-slate-500 border border-slate-200 hover:bg-slate-100'}">Medium</button>
            <button data-do="setWordlyDiff" data-arg="Hard" class="px-4 py-1.5 rounded-full text-xs font-bold transition-colors ${currentWordlyDifficulty === 'Hard' ? 'bg-red-100 text-red-700 border border-red-300 shadow-sm' : 'bg-slate-50 text-slate-500 border border-slate-200 hover:bg-slate-100'}">Hard</button>
        </div>
        `;
    } else {
        boardData = globalLeaderboardCache[currentDrawerGame] || [];
    }

    // 2. Add the Individual vs. Bus Toggle UI
    subNavHtml += `
    <div class="flex bg-slate-100 p-1 rounded-xl w-full max-w-[200px] mx-auto mb-4 border border-slate-200/60">
        <button data-do="switchLbView" data-arg="individuals" class="flex-1 py-1.5 text-[11px] font-extrabold rounded-lg transition-all uppercase tracking-wider ${currentLbView === 'individuals' ? 'bg-white shadow-sm text-slate-800' : 'text-slate-500 hover:text-slate-700'}">Students</button>
        <button data-do="switchLbView" data-arg="buses" class="flex-1 py-1.5 text-[11px] font-extrabold rounded-lg transition-all uppercase tracking-wider ${currentLbView === 'buses' ? 'bg-white shadow-sm text-slate-800' : 'text-slate-500 hover:text-slate-700'}">Buses</button>
    </div>
    `;

    if (boardData.length === 0 && currentLbView === 'individuals') {
        listContainer.innerHTML = subNavHtml + '<p class="text-center text-slate-400 py-4 text-sm font-medium">No scores yet!</p>';
        return;
    }

    let listHtml = '';


    if (currentLbView === 'buses') {
        const busKey = currentDrawerGame === 'Wordly'
            ? ('Wordly_' + currentWordlyDifficulty + '_Buses')
            : (currentDrawerGame + '_Buses');
        const busList = globalLeaderboardCache[busKey] || [];

        if (busList.length === 0) {
            listContainer.innerHTML = subNavHtml + '<p class="text-center text-slate-400 py-4 text-sm font-medium">No scores yet!</p>';
            return;
        }

        const isWordly = currentDrawerGame === 'Wordly';

        listHtml = busList.map((b, index) => {
            let rankClass = index === 0 ? "bg-amber-100 text-amber-600 border-amber-300 shadow-sm" : "bg-slate-100 text-slate-500 border-slate-200";
            
            const busMatch = b.bus.toString().match(/\d+/);
            const busNum = busMatch ? busMatch[0] : "default";

const style = getBusStyle(busNum);
            let busPillClass = style.pill;
            let busIconColor = style.icon;

            let scoreLabel = isWordly ? "avg guesses" : "total pts";
            let rawVal = isWordly ? b.score : b.total;
            let displayScore = currentDrawerGame === 'Artsy' ? '$' + formatAbbreviatedNumber(rawVal) : rawVal;
            let playerCountLabel = isWordly ? (b.days + ' player-days') : (b.count + ' active players');

            return `
            <div class="flex items-center justify-between bg-white border border-slate-100 p-4 rounded-2xl shadow-sm mb-2">
                <div class="flex items-center gap-4">
                    <div class="w-8 h-8 rounded-full flex items-center justify-center font-black text-sm border ${rankClass} shrink-0">${index + 1}</div>
                    <div>
                        <span class="${busPillClass} text-[11px] font-extrabold px-2.5 py-1 rounded-lg flex items-center gap-1 uppercase tracking-wider border shadow-sm">
                            <span class="material-symbols-outlined text-[14px] ${busIconColor}">directions_bus</span> Bus ${escapeHTML(b.bus)}
                        </span>
                        <div class="text-[10px] text-slate-400 font-semibold mt-1 ml-1">${playerCountLabel}</div>
                    </div>
                </div>
                <div class="shrink-0 text-right">
                    <span class="font-black text-lg text-slate-800 block leading-none">${displayScore}</span>
                    <span class="text-[9px] font-bold text-slate-400 uppercase tracking-widest">${scoreLabel}</span>
                </div>
            </div>`;
        }).join('');
    } 

    else {
        listHtml = boardData.map((s, index) => {
            let rankClass = "bg-slate-100 text-slate-500 border-slate-200";
            if (index === 0) rankClass = "bg-amber-100 text-amber-600 border-amber-300 shadow-sm";
            else if (index === 1) rankClass = "bg-slate-200 text-slate-700 border-slate-300 shadow-sm"; 
            else if (index === 2) rankClass = "bg-orange-100 text-orange-700 border-orange-300 shadow-sm"; 
            
            let displayScore = s.score;
            let scoreLabel = "pts";
            let playsContextHtml = ""; 
            
            if (currentDrawerGame === 'Artsy') { 
                displayScore = '$' + formatAbbreviatedNumber(s.score); 
                scoreLabel = ""; 
            } else if (currentDrawerGame === 'Wordly') { 
                scoreLabel = "total guesses"; 
                
                let playsCount = s.days || 1; 
                playsContextHtml = `<div class="text-[9px] font-bold text-slate-400 mt-1 uppercase tracking-wider text-right">${playsCount} Day${playsCount !== 1 ? 's' : ''}</div>`;
            }
            
            let titleHtml = s.studentTitle ? `<div class="text-[10px] text-indigo-500 font-semibold uppercase tracking-wider flex items-center gap-1 mt-0.5"><span class="material-symbols-outlined text-[12px]">stars</span> <span${isEmojiTitle(s.studentTitle) ? ' style="font-size:16px"' : ''}>${escapeHTML(s.studentTitle)}</span></div>` : '';

            const busMatch = s.bus ? s.bus.toString().trim().match(/\d+/) : null;
            const busNum = busMatch ? busMatch[0] : "default";

let busPillClass = getBusStyle(busNum).pill;
            return `
            <div class="flex items-center justify-between bg-white border border-slate-100 p-3 rounded-2xl shadow-sm mb-2">
                <div class="flex items-center gap-3 min-w-0">
                    <div class="w-8 h-8 rounded-full flex items-center justify-center font-black text-sm border ${rankClass} shrink-0">${index + 1}</div>
                    <div class="flex flex-col min-w-0">
                        <div class="flex items-center gap-2">
                            <span class="font-extrabold text-slate-800 text-sm truncate">${escapeHTML(s.name)}</span>
                            <span class="${busPillClass} text-[9px] font-bold px-1.5 py-0.5 rounded flex items-center gap-0.5 uppercase shrink-0 border">
                                <span class="material-symbols-outlined text-[11px]">directions_bus</span> ${escapeHTML(s.bus)}
                            </span>
                        </div>
                        ${titleHtml}
                    </div>
                </div>
                <div class="shrink-0 ml-2 flex flex-col items-end justify-center">
                    <span class="font-extrabold px-2.5 py-1 rounded-lg text-xs border bg-slate-50 border-slate-200 text-slate-700 whitespace-nowrap shadow-sm">
                        ${displayScore} ${scoreLabel}
                    </span>
                    ${playsContextHtml}
                </div>
            </div>`;
        }).join('');
    }
    listContainer.innerHTML = subNavHtml + listHtml;
}

/* ==========================================
 * TAPS
 * ========================================== */
const ACTIONS = { closeGame, closeLeaderboardDrawer, closeTitleModal, launchGame, manualRefresh, navigateToItineraryEvent, openLeaderboardDrawer, openTitleModal, reloadPage, saveTitle, scrollToTop, setTitleType, setWordlyDiff, switchDrawerGame, switchItineraryDay, switchLbView, switchTab, toggleBatterySaver, toggleItineraryView };
function reloadPage() { location.reload(); }

document.addEventListener('click', e => {
    const el = e.target.closest('[data-do]');
    if (!el || el.disabled) return;
    const fn = ACTIONS[el.getAttribute('data-do')];
    if (fn) fn(...['data-arg', 'data-arg2'].filter(a => el.hasAttribute(a)).map(a => el.getAttribute(a)));
});
['prefix-select', 'root-select', 'emoji-select'].forEach(id => document.getElementById(id).addEventListener('change', updatePreview));
