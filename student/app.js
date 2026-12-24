/*
 * HMS in DC Student Portal - the screens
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
    let unlockedTitles = { prefixes: [], roots: [] };
    let cachedItinerary = null;
    let currentTab = 'home';
    
    // Itinerary State Tracking
    let currentItineraryView = 'myBus'; 
    let currentItineraryDay = 'Monday';

    let tickerItems = [];
    let tickerInterval;
let currentWordlyDifficulty = 'Easy';
let tickerWeatherHtml = null;
let tickerItinerarySlides = [];
let tickerIndividualPool = [];
let tickerBusPool = [];
let lastIndividualKey = null;
let lastBusKey = null; 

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

    // Shared ticker leaderboard helpers (hoisted so they aren't rebuilt on every refresh)
    const TICKER_ORDINAL = ['1st', '2nd', '3rd'];
    const TICKER_ORDINAL_COLOR = ['text-amber-400', 'text-slate-300', 'text-orange-400'];
    const TICKER_SEP = '<span class="mx-1.5 text-slate-600">|</span>';

    // A single ranked name — place + name, no stats (the drawer already shows those)
    function tickerRankRow(i, nameHtml) {
        return `<span class="whitespace-nowrap"><span class="${TICKER_ORDINAL_COLOR[i]} font-black text-[11px]">${TICKER_ORDINAL[i]}</span> <strong class="text-white">${nameHtml}</strong></span>`;
    }

    // Wraps a header (icon + label) around a row of ranked entries
    function tickerLeaderCard(icon, iconColor, labelColor, label, rowsHtml) {
        return `<div class="flex flex-col items-center justify-center gap-1"><div class="flex items-center gap-1.5"><span class="material-symbols-outlined text-[18px] ${iconColor}">${icon}</span> <span class="${labelColor} font-bold uppercase tracking-wider text-[11px]">${label}</span></div><div class="flex flex-wrap items-center justify-center gap-y-1">${rowsHtml}</div></div>`;
    }

    function parseFuzzyTime(timeStr) {
        if (!timeStr || timeStr === "TBD") return { start: 24, end: 24 };
        const normalized = timeStr.toLowerCase().trim();
        const periods = { 'morning': { start: 6, end: 11.99 }, 'noon': { start: 12, end: 12.99 }, 'afternoon': { start: 12, end: 17.99 }, 'evening': { start: 18, end: 20.99 }, 'night': { start: 21, end: 23.99 } };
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
    function safeStorageSet(key, val) { try { localStorage.setItem(key, val); } catch(e) {} }
    
    // ------------------------------------------------------------ server calls
    // The only place that talks to the server. The body goes as plain text because
    // Apps Script can't answer the check browsers make before sending JSON.
    // Fails with err.fromServer = true when the server itself said no.
    function callServer(fn, args) {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 45000);
        return fetch(SERVER, { method: 'POST', body: JSON.stringify({ cred: { k: injectedKey }, fn: fn, args: args || {} }), credentials: 'omit', cache: 'no-store', signal: ctl.signal })
            .then(r => r.json())
            .then(res => {
                if (res && res.ok) return res.data;
                throw Object.assign(new Error(res && res.msg || 'The server had a problem.'), { fromServer: true });
            })
            .finally(() => clearTimeout(timer));
    }
    function logProblem(where, err) {
        if (err.fromServer) callServer('logError', { msg: where + ': ' + err.message }).catch(() => {});
    }

    // ------------------------------------------------------------ opening with no signal
    const offline = { ready: false, failed: false, stale: false, reg: null, checked: Date.now() };
    function setUpOffline() {
        if (!('serviceWorker' in navigator)) { offline.failed = true; return; }
        // A new version takes over by itself. This page keeps running the old one until it's next opened.
        const hadOne = !!navigator.serviceWorker.controller;
        navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadOne) offline.stale = true; });
        navigator.serviceWorker.register('sw.js').then(reg => { offline.reg = reg; })
            .catch(err => {
                if (hadOne) return; // already saved, just no signal to check for a new version
                console.warn('Offline copy failed: ' + err);
                if (navigator.onLine !== false) { offline.failed = true; showOfflineNote(); }
            });
        navigator.serviceWorker.ready.then(() => { offline.ready = true; offline.failed = false; showOfflineNote(); });
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    }
    function checkForUpdate() {
        if (!offline.reg || navigator.onLine === false || Date.now() - offline.checked < 3600000) return;
        offline.checked = Date.now();
        offline.reg.update().catch(() => {});
    }

    // The line at the bottom of Home that says whether the app will open with no signal.
    function showOfflineNote() {
        const saved = !!safeStorageGet('hms_local_student_' + DATA_VERSION + '_' + injectedKey);
        const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) && !navigator.standalone;
        let text = 'Saving the app to this phone…';
        if (offline.ready && saved) text = 'Saved on this phone. Opens without signal.' + (iphone ? ' If you add it to your Home Screen, open it from there once on wifi too.' : '');
        else if (offline.failed || offline.ready) text = "This phone couldn't save the app, so it needs a signal to open. Private browsing or full storage can cause this.";
        document.getElementById('offline-note').textContent = studentData.success ? text : '';
    }
    function showOfflineBadge(on) { document.getElementById('offline-badge').classList.toggle('hidden', !on); }

    // ------------------------------------------------------------ start
    const goodKey = k => /^[A-Za-z0-9]{20,64}$/.test(k || '') ? k : '';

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
            try { initializeData(JSON.parse(localStudentData), true); } catch(e) { console.error("Cache parsing error", e); }
            try {
                const ticker = JSON.parse(safeStorageGet('hms_ticker'));
                if (ticker) { globalLeaderboardCache = ticker.leaderboards || null; buildTickerSlides(ticker); }
            } catch(e) {}
            showOfflineNote();
        }

        const firstLoad = canRetry => loadPortalData(ok => {
            if (ok) {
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
                try { localStorage.removeItem('hms_local_student_' + DATA_VERSION + '_' + injectedKey); } catch(e) {}
                if (safeStorageGet('hms_saved_key') === injectedKey) try { localStorage.removeItem('hms_saved_key'); } catch(e) {}
                document.getElementById('main-app').classList.add('hidden');
                showRetryUI("Access Denied", payload.student.error, false);
                return;
            }

            if (safeStorageGet('hms_saved_key') !== injectedKey) forgetOtherStudents();
            safeStorageSet('hms_saved_key', injectedKey);
            safeStorageSet('hms_local_student_' + DATA_VERSION + '_' + injectedKey, JSON.stringify(payload.student));
            safeStorageSet('hms_itinerary', JSON.stringify(payload.itinerary));
            safeStorageSet('hms_ticker', JSON.stringify(payload.ticker));
            safeStorageSet('hms_games', JSON.stringify(payload.games));
            games = payload.games || {};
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
            logProblem('Load', err);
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
            if (tickerInterval) clearInterval(tickerInterval);
            document.getElementById('ticker-widget').classList.add('hidden');
            if (!isInit) showToast("Power Saver ON: Animations paused.", "success");
        } else {
            btn.classList.remove('text-emerald-400', 'bg-emerald-900/40');
            btn.classList.add('text-slate-400', 'hover:bg-slate-800');
            document.body.classList.remove('battery-saver-active');
            if (tickerItems.length > 0) {
                document.getElementById('ticker-widget').classList.remove('hidden');
                startTickerLoop();
            }
            if (!isInit) showToast("Power Saver OFF: Animations are back.", "success");
        }
    }

    function manualRefresh() {
        const btn = document.getElementById('manual-refresh-btn');
        const icon = document.getElementById('manual-refresh-icon');
        if (btn && btn.disabled) return;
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

function buildTickerSlides(data) {
    tickerWeatherHtml = null;
    tickerItinerarySlides = [];
    tickerIndividualPool = [];
    tickerBusPool = [];

    if (data.weather) {
        let dcIcon = getWeatherIcon(data.weather.dcCode);
        let hanIcon = getWeatherIcon(data.weather.hanCode);
        tickerWeatherHtml = `<span class="inline-flex items-center flex-wrap justify-center gap-1.5"><span class="material-symbols-outlined text-[22px] text-sky-400">${dcIcon}</span> <span class="text-sky-100">DC:</span> <strong class="text-white">${data.weather.dc}°F</strong> <span class="mx-1.5 text-slate-600">|</span> <span class="material-symbols-outlined text-[22px] text-sky-400">${hanIcon}</span> <span class="text-sky-100">Hanover:</span> <strong class="text-white">${data.weather.hanover}°F</strong></span>`;
    }

    // --- Itinerary: exactly 2 slots max (Now/Up Next, then Later) ---
    if (cachedItinerary) {
        let activeDay = getTripDay();
        if (!['Monday', 'Tuesday', 'Wednesday', 'Thursday'].includes(activeDay)) activeDay = 'Monday';
        const events = cachedItinerary[activeDay] || [];
        const now = new Date();
        const currentFloat = now.getHours() + (now.getMinutes() / 60);

        let upcoming = [];
        events.forEach(ev => {
            if (!ev.time || ev.time === "TBD") return;
            const timeRange = parseFuzzyTime(ev.time);

            let evBusStr = (ev.bus || "All").toString().toLowerCase().trim();
            let myBusStr = studentData.bus ? studentData.bus.toString().toLowerCase().trim() : "";
            if (evBusStr !== "all" && evBusStr !== "" && myBusStr !== "" && !evBusStr.includes(myBusStr)) return;

            if (timeRange.end < currentFloat) return; // already finished
            const isNow = currentFloat >= timeRange.start && currentFloat <= timeRange.end;
            upcoming.push({ ev, isNow, activeDay });
        });

        upcoming.slice(0, 2).forEach((item, i) => {
            const ev = item.ev;
            const evText = ev.event.toLowerCase();
            let icon = "schedule", iconColor = "text-emerald-400";
            if (evText.match(/eat|lunch|dinner|breakfast|meal|food|snack|break|party/)) { icon = "restaurant"; iconColor = "text-orange-400"; }
            else if (evText.match(/hotel|check/)) { icon = "hotel"; iconColor = "text-indigo-400"; }
            else if (evText.match(/bus|depart|arrive|travel/)) { icon = "directions_bus"; iconColor = "text-blue-400"; }
            else if (evText.match(/museum|tour|visit|memorial|monument|smithsonian/)) { icon = "account_balance"; iconColor = "text-purple-400"; }

            let stateLabel, labelColor;
            if (i === 0) {
                stateLabel = item.isNow ? "Now:" : "Up Next:";
                labelColor = item.isNow ? "text-red-400 animate-pulse" : "text-amber-400";
            } else {
                stateLabel = "Later:";
                labelColor = "text-slate-400";
            }

            let escapedEventName = encodeURIComponent(ev.event).replace(/'/g, "%27");
            tickerItinerarySlides.push({
                type: 'static',
                html: `<span class="inline-flex items-center flex-wrap justify-center gap-1.5 cursor-pointer hover:opacity-80 transition" data-do="navigateToItineraryEvent" data-arg="${item.activeDay}" data-arg2="${escapedEventName}"><span class="material-symbols-outlined text-[22px] ${iconColor}">${icon}</span> <span class="${labelColor} font-bold">${stateLabel}</span> <strong class="text-white">${escapeHTML(ev.time)} - ${escapeHTML(ev.event)}</strong></span>`
            });
        });
    }

    // --- Leaderboard pools (randomly sampled each loop) ---
    if (data.leaderboards) {
        const lb = data.leaderboards;

        const gameConfigs = [
            { key: 'Artsy',    label: 'Artsy Idler',           icon: 'palette',        color: 'text-indigo-400',  labelColor: 'text-indigo-100',  fmt: s => '$' + formatAbbreviatedNumber(s), unit: '' },
            { key: 'Artifact', label: 'Artifact Investigator', icon: 'travel_explore', color: 'text-emerald-400', labelColor: 'text-emerald-100', fmt: s => formatAbbreviatedNumber(s), unit: 'pts' },
            { key: 'Trivia',   label: 'DC Trivia',             icon: 'quiz',           color: 'text-rose-400',    labelColor: 'text-rose-100',    fmt: s => formatAbbreviatedNumber(s), unit: 'pts' }
        ];

        // Individuals: Artsy / Artifact / Trivia — place + name only
        gameConfigs.forEach(cfg => {
            const top3 = (lb[cfg.key] || []).slice(0, 3);
            if (top3.length === 0) return;
            const rowsHtml = top3.map((s, i) => tickerRankRow(i, escapeHTML(s.name))).join(TICKER_SEP);
            tickerIndividualPool.push({ key: cfg.key, html: tickerLeaderCard(cfg.icon, cfg.color, cfg.labelColor, cfg.label + ' Leaders', rowsHtml) });
        });

        // Bus totals: Artsy / Artifact / Trivia — these keep their score,
        // since the bus slide's whole job is comparing point totals.
        gameConfigs.forEach(cfg => {
            const busList = (lb[cfg.key + '_Buses'] || []).slice(0, 3);
            if (busList.length === 0) return;
            const rowsHtml = busList.map(b =>
                `<span class="whitespace-nowrap"><strong class="text-white">Bus ${escapeHTML(b.bus)}</strong> <span class="${cfg.color} font-extrabold">${cfg.fmt(b.total)}${cfg.unit ? ' ' + cfg.unit : ''}</span></span>`
            ).join(TICKER_SEP);
            tickerBusPool.push({ key: cfg.key, html: tickerLeaderCard('directions_bus', cfg.color, cfg.labelColor, cfg.label + ' Bus Leaders', rowsHtml) });
        });

        // Wordly (all 3 difficulties): individuals + bus, place + name only
        ['Easy', 'Medium', 'Hard'].forEach(diff => {
            const top3 = (lb['Wordly_' + diff] || []).slice(0, 3);
            if (top3.length > 0) {
                const rowsHtml = top3.map((s, i) => tickerRankRow(i, escapeHTML(s.name))).join(TICKER_SEP);
                tickerIndividualPool.push({ key: 'Wordly_' + diff, html: tickerLeaderCard('match_word', 'text-amber-400', 'text-amber-100', `Wordly ${diff} Leaders`, rowsHtml) });
            }

            const busList = (lb['Wordly_' + diff + '_Buses'] || []).slice(0, 3);
            if (busList.length > 0) {
                const rowsHtml = busList.map((b, i) => tickerRankRow(i, 'Bus ' + escapeHTML(b.bus))).join(TICKER_SEP);
                tickerBusPool.push({ key: 'Wordly_' + diff, html: tickerLeaderCard('directions_bus', 'text-amber-400', 'text-amber-100', `Wordly ${diff} Bus Leaders`, rowsHtml) });
            }
        });
    }

    regenerateTickerCycle();

    if (tickerItems.length > 0) {
        if (!batterySaverEnabled) {
            document.getElementById('ticker-widget').classList.remove('hidden');
            startTickerLoop();
        }
    } else {
        document.getElementById('ticker-widget').classList.add('hidden');
        if (tickerInterval) clearInterval(tickerInterval);
    }
}

function pickRandomFromPool(pool, lastKey) {
    if (pool.length === 0) return null;
    if (pool.length === 1) return pool[0];
    let candidates = pool.filter(p => p.key !== lastKey);
    if (candidates.length === 0) candidates = pool;
    return candidates[Math.floor(Math.random() * candidates.length)];
}

function regenerateTickerCycle() {
    tickerItems = [];
    if (tickerWeatherHtml) tickerItems.push({ type: 'static', html: tickerWeatherHtml });
    tickerItinerarySlides.forEach(s => tickerItems.push(s));

    const individualPick = pickRandomFromPool(tickerIndividualPool, lastIndividualKey);
    if (individualPick) { tickerItems.push({ type: 'static', html: individualPick.html }); lastIndividualKey = individualPick.key; }

    const busPick = pickRandomFromPool(tickerBusPool, lastBusKey);
    if (busPick) { tickerItems.push({ type: 'static', html: busPick.html }); lastBusKey = busPick.key; }
}

    function startTickerLoop() {
        if (tickerInterval) clearInterval(tickerInterval);
        if (batterySaverEnabled) return; 

        let idx = 0;
        const content = document.getElementById('ticker-content');
        
        const renderSlide = () => {
            content.style.opacity = 0;
            content.style.transform = "translateY(5px)";
            setTimeout(() => {
                if (tickerItems.length === 0 || !tickerItems[idx]) {
                    document.getElementById('ticker-widget').classList.add('hidden');
                    if (tickerInterval) clearInterval(tickerInterval);
                    return;
                }
                let slideHTML = tickerItems[idx].html || "";
                
                content.innerHTML = slideHTML;
                
                const charCount = content.innerText.trim().length;
                if (charCount > 90) {
                    content.className = "absolute w-full h-full flex items-center justify-center px-4 py-2 transition-all duration-500 text-[12px] sm:text-[13px] font-medium text-center leading-snug";
                } else if (charCount > 60) {
                    content.className = "absolute w-full h-full flex items-center justify-center px-4 py-2 transition-all duration-500 text-[13px] sm:text-[14px] font-medium text-center leading-snug";
                } else {
                    content.className = "absolute w-full h-full flex items-center justify-center px-4 py-2 transition-all duration-500 text-[15px] sm:text-base font-medium text-center leading-snug";
                }

                content.style.opacity = 1; content.style.transform = "translateY(0)";
idx = idx + 1;
            if (idx >= tickerItems.length) {
                idx = 0;
                regenerateTickerCycle(); // fresh random leaderboard picks for the next loop
            }            }, 400); 
        };
        renderSlide(); 
        tickerInterval = setInterval(renderSlide, 5000); 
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
        document.getElementById('display-title').innerText = data.currentTitle.prefix + ' ' + data.currentTitle.root;
        document.getElementById('display-points').innerText = data.points + ' pts';
        document.getElementById('display-room').innerText = data.room;
        document.getElementById('display-bus').innerText = data.bus;
        document.getElementById('display-chap').innerText = data.chaperone;

        if (data.hawkAwards > 0) {
            document.getElementById('hawk-badge-container').classList.remove('hidden');
            document.getElementById('display-hawk-awards').innerText = data.hawkAwards;
        }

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
                titleSpan.textContent = r.title;
                
                el.appendChild(nameSpan); el.appendChild(titleSpan); rmContainer.appendChild(el);
            });
        } else {
            rmContainer.innerHTML = '<span class="text-slate-400 italic text-sm font-medium">None assigned yet</span>';
        }

        if (data.masterTitles) calculateUnlockedTitles();
    }

    function calculateUnlockedTitles() {
        unlockedTitles = { prefixes: [], roots: [] };
        const weekDays = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
        const now = new Date();
        const realCurrentDayStr = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][now.getDay()];
        let currentDayIdx = weekDays.indexOf(realCurrentDayStr);
        if (studentData.settings && studentData.settings.demoDay) currentDayIdx = weekDays.indexOf(studentData.settings.demoDay.toLowerCase().trim());
        const currentMins = (now.getHours() * 60) + now.getMinutes();

const qualifies = (titleObj) => {
    let cat = titleObj.unlockType.toLowerCase();
    let threshStr = titleObj.unlockThreshold.toString().toLowerCase().trim();
    if (cat === 'starter' || cat === 'default' || cat === '') return true;
    
    // IF THE TRIP HASN'T STARTED, KEEP ALL CHALLENGE TITLES LOCKED
    if (studentData.tripActive === false) return false;

    if (cat === 'trivia') return studentData.points >= (parseInt(threshStr.replace(/[^0-9]/g, '')) || 0);
    if (cat === 'hawk') return studentData.hawkAwards >= (parseInt(threshStr.replace(/[^0-9]/g, '')) || 0);
    if (cat === 'time') {
        let parts = threshStr.match(/(monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?:\s+(\d+)(?::(\d+))?\s*(am|pm))?/i);
        if (parts) {
            let threshDayIdx = weekDays.indexOf(parts[1].toLowerCase());
            if (currentDayIdx > threshDayIdx) return true;
            if (currentDayIdx === threshDayIdx) {
                let h = parts[2] ? parseInt(parts[2]) : 0;
                let m = parts[3] ? parseInt(parts[3]) : 0;
                let ampm = parts[4] ? parts[4].toLowerCase() : 'am';
                if (ampm === 'pm' && h < 12) h += 12;
                if (ampm === 'am' && h === 12) h = 0;
                if (currentMins >= ((h * 60) + m)) return true;
            }
        }
    }
    if (cat === 'admin') {
        // Whole names only, so "Ann Lee" doesn't get a title given to "Joann Lee"
        const tidy = v => "," + String(v || "").toLowerCase().trim().replace(/\s*[,;\n]\s*/g, ",") + ",";
        return tidy(studentData.name) !== ",," && tidy(threshStr).includes(tidy(studentData.name));
    }
    return false;
};

        studentData.masterTitles.prefixes.forEach(t => { if(qualifies(t)) unlockedTitles.prefixes.push(t.name); });
        studentData.masterTitles.roots.forEach(t => { if(qualifies(t)) unlockedTitles.roots.push(t.name); });
        populateDropdown('prefix-select', studentData.masterTitles.prefixes, unlockedTitles.prefixes, studentData.currentTitle.prefix);
        populateDropdown('root-select', studentData.masterTitles.roots, unlockedTitles.roots, studentData.currentTitle.root);
    }

    function populateDropdown(id, masterList, unlockedList, selected) {
        const selectEl = document.getElementById(id);
        selectEl.innerHTML = '';
        // A title can be listed twice, once to earn and once given by a chaperone. Show it once.
        const sortedList = masterList.filter((t, i) => masterList.findIndex(x => x.name === t.name) === i).sort((a, b) => {
            const aUnlocked = unlockedList.includes(a.name);
            const bUnlocked = unlockedList.includes(b.name);
            if (aUnlocked && !bUnlocked) return -1;
            if (!aUnlocked && bUnlocked) return 1;
            return 0; 
        });

        sortedList.forEach(obj => {
            let opt = document.createElement('option');
            opt.value = obj.name;
            if (unlockedList.includes(obj.name)) { opt.textContent = obj.name; if (obj.name === selected) opt.selected = true; } 
            else { opt.textContent = '🔒 ' + obj.name; opt.disabled = true; }
            selectEl.appendChild(opt);
        });
    }

    function updatePreview() { document.getElementById('modal-preview').innerText = document.getElementById('prefix-select').value + ' ' + document.getElementById('root-select').value; }
    function openTitleModal() { document.getElementById('title-modal').classList.remove('hidden'); setTimeout(() => { document.getElementById('title-modal-content').classList.remove('translate-y-full'); }, 10); updatePreview(); }
    function closeTitleModal() { document.getElementById('title-modal-content').classList.add('translate-y-full'); setTimeout(() => { document.getElementById('title-modal').classList.add('hidden'); }, 300); }
    
    function saveTitle() {
        const btn = document.getElementById('save-title-btn');
        const pre = document.getElementById('prefix-select').value, root = document.getElementById('root-select').value;
        btn.innerHTML = '<span class="material-symbols-outlined text-sm animate-spin">refresh</span> Saving...'; 
        btn.disabled = true; btn.classList.add('opacity-70', 'cursor-not-allowed');

        callServer('saveTitle', { prefix: pre, root: root }).then(res => {
            document.getElementById('display-title').innerText = res.prefix + ' ' + res.root;
            studentData.currentTitle = {prefix: res.prefix, root: res.root};
            safeStorageSet('hms_local_student_' + DATA_VERSION + '_' + injectedKey, JSON.stringify(studentData));
            closeTitleModal(); showToast("Title updated!", "success");
        }).catch(err => {
            logProblem('Save Title', err);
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
            
            const evText = ev.event.toLowerCase();
            let icon = "schedule"; let colorKey = "emerald";

            if (evText.match(/eat|lunch|dinner|breakfast|meal|food|snack|break|party/)) { icon = "restaurant"; colorKey = "orange"; }
            else if (evText.match(/hotel|check/)) { icon = "hotel"; colorKey = "indigo"; }
            else if (evText.match(/bus|depart|arrive|travel/)) { icon = "directions_bus"; colorKey = "blue"; }
            else if (evText.match(/museum|tour|visit|memorial|monument|smithsonian/)) { icon = "account_balance"; colorKey = "purple"; }
            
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
function loadGames() {
    // We can add initialization logic here later when the 4 games are ready
}

function launchGame(title, name) {
    const baseUrl = games[name] || '';
    if (baseUrl && navigator.onLine === false) { showToast("Games need a signal to open.", "error"); return; }
    const overlay = document.getElementById('game-overlay');
    const iframe = document.getElementById('game-frame');
    
    document.getElementById('game-overlay-title').innerText = title;
    
    if (baseUrl && baseUrl !== '') {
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
            
            let titleHtml = s.studentTitle ? `<div class="text-[10px] text-indigo-500 font-semibold uppercase tracking-wider flex items-center gap-1 mt-0.5"><span class="material-symbols-outlined text-[12px]">stars</span> ${escapeHTML(s.studentTitle)}</div>` : '';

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
const ACTIONS = { closeGame, closeLeaderboardDrawer, closeTitleModal, launchGame, manualRefresh, navigateToItineraryEvent, openLeaderboardDrawer, openTitleModal, reloadPage, saveTitle, scrollToTop, setWordlyDiff, switchDrawerGame, switchItineraryDay, switchLbView, switchTab, toggleBatterySaver, toggleItineraryView };
function reloadPage() { location.reload(); }

document.addEventListener('click', e => {
    const el = e.target.closest('[data-do]');
    if (!el || el.disabled) return;
    const fn = ACTIONS[el.getAttribute('data-do')];
    if (fn) fn(...['data-arg', 'data-arg2'].filter(a => el.hasAttribute(a)).map(a => el.getAttribute(a)));
});
['prefix-select', 'root-select'].forEach(id => document.getElementById(id).addEventListener('change', updatePreview));
