    // --- STATE & CACHE ---
    const UI = {
        house: document.getElementById('auctionHouseUI'),
        p1: document.getElementById('auctionPhase1'),
        p2: document.getElementById('auctionPhase2'),
        sprites: document.getElementById('spriteContainer'),
        timerBar: document.getElementById('auctionTimerBar'),
        finishBtn: document.getElementById('btnFinishAuction'),
        instructions: document.getElementById('auctionInstructions'),
        bidDisplay: document.getElementById('currentBidDisplay'),
        titleDisplay: document.getElementById('displayTitle'),
        galleryList: document.getElementById('auctionGalleryList'),
        lightbox: document.getElementById('galleryLightbox')
    };
    
    let auctionImage = ""; // the finished picture, as it looked when the auction opened
    let baseAuctionBid = 0, currentAuctionBid = 0, finalTitle = "";
    let auctionTimer = 15, auctionInterval = null, spriteInterval = null, isAuctionActive = false;
    let loadedGalleryItems = [], currentLightboxIndex = -1;

    // --- DATA ---
    const madLibData = TITLE_WORDS;

    // --- CORE LOGIC ---
    function populateDropdown(id, dataArray) {
        const el = document.getElementById(id);
        el.innerHTML = '';
        [...dataArray].sort(() => 0.5 - Math.random()).slice(0, 5).forEach(word => el.add(new Option(word, word)));
    }

    function setupBidderUI(id, bidder) {
        const [icon, name, tastes] = document.getElementById(id).children;
        icon.innerText = bidder.icon;
        name.innerText = bidder.name;
        name.className = `font-bold ${bidder.color}`;
        tastes.innerHTML = tasteHtml(bidder);
    }

    function tasteHtml(buyer) {
        return `Likes ${likesHtml(buyer)}` + (buyer.hates ? `<br>Hates ${hatesHtml(buyer)}` : '');
    }

    // Every stage ends here, and a Master can come back as often as they like.
    function openShow() {
        toggleTools(false);
        document.getElementById('showTitle').innerText = getStage().show;
        Object.keys(madLibData).forEach(id => populateDropdown(id, madLibData[id]));
        renderShow();
        UI.p1.classList.remove('hidden');
        UI.p2.classList.replace('flex', 'hidden');
        UI.house.classList.replace('hidden', 'flex');
    }

    function closeShow() { UI.house.classList.replace('flex', 'hidden'); }

    function renderShow() {
        auctionImage = renderArtwork();
        document.getElementById('showArt').src = auctionImage;

        document.getElementById('showChoices').innerHTML = curationChoices.map(({ label, key, options }) => {
            const unlocked = options.filter(([, , concept]) => !concept || state.unlockedGallery.includes(concept));
            if (unlocked.length < 2) return '';
            return `<div class="flex items-center gap-2"><span class="w-11 shrink-0 text-left text-sm text-stone-300">${label}</span><div class="flex flex-wrap gap-1.5">`
                + unlocked.map(([value, name]) => {
                    const on = (state.exhibition[key] || null) === value;
                    return `<button aria-pressed="${on}" data-do="chooseLook" data-arg="${key}" data-arg2="${value || ''}" class="px-2.5 py-1.5 rounded-lg text-xs font-bold ${on ? 'bg-white text-stone-900' : 'bg-stone-700 text-stone-200'}">${name}</button>`;
                }).join('') + `</div></div>`;
        }).join('');

        document.getElementById('showBuyers').innerHTML = getBuyers().map(b =>
            `<div class="bg-stone-700/60 rounded-xl p-2"><div class="font-bold text-sm">${b.icon} ${b.name}</div><div class="text-xs text-stone-300 mt-0.5">${tasteHtml(b)}</div></div>`).join('');

        const change = Math.round((getTasteMultiplier() - 1) * 100);
        const taste = document.getElementById('showTaste');
        taste.innerText = change ? `Bidding starts ${Math.abs(change)}% ${change > 0 ? 'higher' : 'lower'}` : 'Draw what buyers like to start higher';
        taste.className = `font-bold ${change > 0 ? 'text-emerald-300' : change < 0 ? 'text-rose-300' : 'text-stone-300'}`;
    }

    function chooseLook(key, value) {
        state.exhibition[key] = value || null;
        applyLook();
        renderShow();
    }

    document.getElementById('openShow').addEventListener('click', openShow);
    document.getElementById('btnKeepDrawing').addEventListener('click', closeShow);

    document.getElementById('btnStartBidding').addEventListener('click', () => {
        finalTitle = `The ${document.getElementById('madLibAdj').value} ${document.getElementById('madLibArt').value} of ${document.getElementById('madLibNoun').value}`;
        baseAuctionBid = Math.max(100, (state.prestigeCount >= 4 ? state.points : state.stageEarned) * getTasteMultiplier());
        currentAuctionBid = baseAuctionBid;
        auctionTimer = 15;

        UI.titleDisplay.innerText = `"${finalTitle}"`;
        UI.timerBar.style.width = '100%';
        UI.finishBtn.classList.add('hidden');
        UI.finishBtn.style.pointerEvents = 'auto';
        UI.instructions.classList.remove('hidden');
        UI.sprites.innerHTML = '';
        updateBidUI();
        document.getElementById('auctionArtPreview').src = auctionImage;
        getBuyers().forEach((buyer, i) => setupBidderUI(`bidder${i + 1}`, buyer));

        UI.p1.classList.add('hidden');
        UI.p2.classList.replace('hidden', 'flex');
        startBiddingWar();
    });

    function startBiddingWar() {
        isAuctionActive = true;
        
        auctionInterval = setInterval(() => {
            auctionTimer--;
            UI.timerBar.style.width = `${(auctionTimer / 15) * 100}%`;
            
            if (Math.random() > 0.3) {
                currentAuctionBid *= 1.02;
                updateBidUI();
            }

            if (auctionTimer <= 0) endAuction();
        }, 1000);

        spriteInterval = setInterval(spawnAuctionSprite, 600);
    }

function spawnAuctionSprite() {
        if (!isAuctionActive) return;

        const sprite = document.createElement('div');
        sprite.className = `absolute bottom-0 w-12 h-12 rounded-full flex items-center justify-center font-bold text-2xl cursor-pointer shadow-lg sprite-anim pointer-events-auto color-shift-sprite`;
        sprite.style.left = `${Math.random() * 80 + 10}%`;
        sprite.style.backgroundColor = '#fbbf24';
        sprite.innerText = "💭";

        UI.sprites.appendChild(sprite);

        let state = 0;
        let isClicked = false; // Track if the player handled it

        // Phase 1: Turn Green (HYPE!)
        setTimeout(() => {
            if(!sprite.parentNode) return;
            state = 1;
            sprite.style.backgroundColor = '#34d399';
            sprite.innerText = "🔥";
            sprite.style.transform = "scale(1.2)";
        }, 800);

        // Phase 2: Turn Red (CRITIQUE!)
        setTimeout(() => {
            if(!sprite.parentNode) return;
            state = 2;
            sprite.style.backgroundColor = '#f43f5e';
            sprite.innerText = "👎";
            sprite.style.transform = "scale(0.9)";
        }, 1800);

        // Click Handler
        sprite.addEventListener('pointerdown', (e) => {
            e.stopPropagation();
            isClicked = true; // Mark as handled

            if (state === 1) {
                currentAuctionBid *= 1.08; // 8% Boost
                spawnMiniText(e.clientX, e.clientY, "+HYPE!", "#34d399");
            } else if (state === 2) {
                currentAuctionBid *= 0.95; // -5% Damage Control
                spawnMiniText(e.clientX, e.clientY, "-OUCH!", "#f43f5e");
            } else {
                currentAuctionBid *= 1.01; // 1% Impatient click
                spawnMiniText(e.clientX, e.clientY, "eh.", "#fbbf24");
            }
            updateBidUI();
            sprite.remove();
        });

        // Despawn / Penalty Handler
        setTimeout(() => {
            if (sprite.parentNode) {
                // If it floated away as a Snob without being clicked...
                if (!isClicked && state === 2) {
                    currentAuctionBid *= 0.85; // -15% Unaddressed Critic Penalty!
                    
                    // Grab its final position for the floating text before we delete it
                    const rect = sprite.getBoundingClientRect();
                    const x = rect.left || window.innerWidth / 2;
                    const y = rect.top || window.innerHeight / 2;
                    
                    spawnMiniText(x, y, "IGNORED! -15%", "#ef4444");
                    updateBidUI();
                }
                sprite.remove();
            }
        }, 3000);
    }
    function spawnMiniText(x, y, text, color) {
        const el = document.createElement('div');
        el.innerText = text;
        el.className = 'fixed z-[200] font-black text-2xl pointer-events-none drop-shadow-md';
        Object.assign(el.style, { left: `${x}px`, top: `${y}px`, color, transition: 'all 0.8s ease-out' });
        document.body.appendChild(el);

        requestAnimationFrame(() => {
            el.style.transform = 'translateY(-40px) scale(1.2)';
            el.style.opacity = '0';
        });
        setTimeout(() => el.remove(), 800);
    }

function updateBidUI() {
        UI.bidDisplay.innerText = "$" + formatNumber(currentAuctionBid);
        void UI.bidDisplay.offsetWidth; 
        UI.bidDisplay.style.animation = "pulseHype 0.2s ease";
    }

    function endAuction() {
        isAuctionActive = false;
        clearInterval(auctionInterval);
        clearInterval(spriteInterval);
        UI.sprites.innerHTML = ''; 
        
        UI.instructions.classList.add('hidden');
        UI.finishBtn.classList.remove('hidden');
        UI.finishBtn.innerText = `SOLD for $${formatNumber(currentAuctionBid)}!`;
    }

UI.finishBtn.addEventListener('click', async () => {
        // A stage's piece has its own place in the Gallery, so there's no limit to check.
        if (state.prestigeCount < 4) {
            UI.finishBtn.style.pointerEvents = 'none';
            closeAuctionAndPrestige();
            return;
        }

        UI.finishBtn.innerHTML = '<i class="ph-bold ph-spinner animate-spin"></i> Checking Gallery...';
        UI.finishBtn.style.pointerEvents = 'none';

        const pieces = await myPieces();
        if (pieces.length >= 5) promptOverwriteSelection(pieces);
        else submitAuctionSale(null);
    });

    let sheetPieces = []; // this player's auction pieces, as of the last time this phone had signal

    // Those, plus what they've sold since. A piece's time is how the sheet knows which one to replace.
    async function myPieces() {
        const pieces = sheetPieces.slice();
        (await Play.recent()).filter(i => i.fn === 'auction').forEach(({ at, args }) => {
            const old = pieces.findIndex(p => p.timestamp === args.overwriteTimestamp);
            const timestamp = old > -1 ? args.overwriteTimestamp : new Date(at).toISOString();
            if (old === -1 && pieces.some(p => p.timestamp === timestamp)) return; // already on the sheet
            const piece = { timestamp, bid: args.bid, title: args.title, imageUrl: args.image ? 'data:image/png;base64,' + args.image : '' };
            if (old > -1) pieces[old] = piece; else pieces.push(piece);
        });
        return pieces;
    }

    async function submitAuctionSale(overwriteTimestamp) {
        UI.finishBtn.style.pointerEvents = 'none';
        await Play.save('auction', {
            bid: currentAuctionBid,
            title: finalTitle,
            image: auctionImage.replace(/^data:image\/png;base64,/, ""),
            overwriteTimestamp: overwriteTimestamp || null
        });
        closeAuctionAndPrestige();
    }

    function promptOverwriteSelection(entries) {
        const modal = document.getElementById('overwriteSelectModal');
        const list = document.getElementById('overwriteSelectList');
        list.innerHTML = '';

        entries.forEach(entry => {
            const imgUrl = getDirectDriveUrl(entry.imageUrl);
            const row = document.createElement('button');
            row.className = "flex items-center gap-3 bg-stone-700/50 hover:bg-stone-700 border border-stone-600 rounded-xl p-3 text-left transition-all active:scale-95";
            row.innerHTML = `
                <img src="${imgUrl}" class="w-14 h-14 object-cover rounded-lg border border-stone-500 shrink-0 bg-stone-900">
                <div class="min-w-0 flex-1">
                    <div class="font-bold text-sm text-stone-100 truncate">"${Play.escapeHtml(entry.title)}"</div>
                    <div class="text-xs text-emerald-400 font-bold">$${formatNumber(entry.bid)}</div>
                </div>
                <i class="ph-bold ph-arrow-right text-stone-400"></i>
            `;
            row.onclick = () => {
                modal.classList.add('hidden');
                modal.classList.remove('flex');
                submitAuctionSale(entry.timestamp);
            };
            list.appendChild(row);
        });

        UI.finishBtn.innerHTML = `SOLD for $${formatNumber(currentAuctionBid)}!`;
        UI.finishBtn.style.pointerEvents = 'auto';

        modal.classList.remove('hidden');
        modal.classList.add('flex');
    }

    document.getElementById('btnCancelOverwrite').addEventListener('click', () => {
        document.getElementById('overwriteSelectModal').classList.add('hidden');
        document.getElementById('overwriteSelectModal').classList.remove('flex');
    });

function closeAuctionAndPrestige() {
        const [first, second] = getBuyers();
        const joy = buyer => buyer.likes.filter(artHas).length + Math.random() / 2;
        const winnerName = (joy(first) >= joy(second) ? first : second).name;
        finishSale(currentAuctionBid, finalTitle, winnerName, auctionImage);
        autoSaveGame();
        // The sold screen takes a second to fade in on top. Until then, this one stays behind it.
        setTimeout(closeShow, 1000);
    }

    // --- GALLERY ENGINE ---
    window.openAuctionGalleryDrawer = () => openDrawer('auctionGalleryDrawer', fetchAndRenderExhibition);
    window.closeAuctionGalleryDrawer = () => closeDrawer('auctionGalleryDrawer');

    function fetchAndRenderExhibition() {
        UI.galleryList.innerHTML = `<div class="col-span-2 text-center text-stone-400 py-12 flex flex-col items-center gap-2"><i class="ph-bold ph-spinner animate-spin text-3xl text-indigo-500"></i><span class="text-xs font-bold tracking-wider uppercase">Loading Exhibition...</span></div>`;

        Play.call('gallery').then(logs => {
            loadedGalleryItems = logs;
            renderGalleryGrid(logs);
        }).catch(() => {
            UI.galleryList.innerHTML = `<div class="col-span-2 text-center text-stone-600 py-12 text-sm font-bold">The Gallery needs a signal. Your own art is saved and will show up here later.</div>`;
        });
    }

    function renderGalleryGrid(logs) {
        UI.galleryList.innerHTML = '';

        if (!logs?.length) {
            UI.galleryList.innerHTML = `<div class="col-span-2 text-center text-stone-400 py-12 text-xs font-medium">The Auction Gallery is empty.<br>Be the first to sell a masterpiece!</div>`;
            return;
        }

        logs.forEach((item, index) => {
            const dateStr = new Date(item.timestamp).toLocaleDateString(undefined, {month: 'short', day: 'numeric'});
            const imgUrl = getDirectDriveUrl(item.imageUrl);
            
            const likesCount = item.likes;
            const likeIconColor = item.liked ? 'text-amber-500' : 'text-stone-400 hover:text-stone-200';

            const card = document.createElement('div');
            card.className = "bg-stone-50 border border-stone-200/80 rounded-xl p-2 flex flex-col shadow-sm cursor-pointer active:scale-95 transition-all hover:bg-stone-100/50";
            card.onclick = (e) => { if (!e.target.closest('.like-btn')) openMasterpieceLightbox(index); };
            
            card.innerHTML = `
                <div class="w-full aspect-square bg-white rounded-lg overflow-hidden border border-stone-200/40 relative">
                    <img src="${imgUrl}" class="w-full h-full object-cover bg-stone-50" loading="lazy">
                    <div class="absolute bottom-1 right-1 bg-stone-900/70 backdrop-blur-sm text-[9px] text-white font-bold px-1.5 py-0.5 rounded">${dateStr}</div>
                </div>
                <div class="mt-2 min-w-0 px-0.5 flex-1 flex flex-col justify-between">
                    <div>
                        <div class="font-serif font-black text-xs text-stone-800 leading-tight truncate">"${Play.escapeHtml(item.title)}"</div>
                        <div class="text-[10px] font-bold text-indigo-600 tracking-wide mt-0.5 truncate">${Play.escapeHtml(item.artist)}</div>
                    </div>
                    <div class="text-xs font-black mt-1 pt-1 border-t border-stone-200/50 flex items-center justify-between">
                        <span class="text-emerald-600 font-bold">$${formatNumber(item.bid)}</span>
                        <button class="like-btn flex items-center gap-1 ${likeIconColor} transition-colors p-1" data-do="likeArt" data-arg="${index}">
                            <span class="text-sm">👍</span>
                            <span class="font-bold text-[10px]">${likesCount || ''}</span>
                        </button>
                    </div>
                </div>
            `;
            UI.galleryList.appendChild(card);
        });
    }

    function likeArt(index) {
        const item = loadedGalleryItems[index];
        if (item.liked) return;

        item.liked = true;
        item.likes++;
        renderGalleryGrid(loadedGalleryItems);
        Play.save('like', { timestamp: item.timestamp });
    }

    // --- LIGHTBOX ENGINE ---
    function openMasterpieceLightbox(index) {
        currentLightboxIndex = index;
        updateLightboxContent();
        
        UI.lightbox.classList.remove('hidden');
        UI.lightbox.classList.add('flex');
        setTimeout(() => UI.lightbox.classList.remove('opacity-0', 'pointer-events-none'), 10);
    }

    function closeMasterpieceLightbox() {
        UI.lightbox.classList.add('opacity-0', 'pointer-events-none');
        setTimeout(() => UI.lightbox.classList.add('hidden'), 300);
    }

    function updateLightboxContent() {
        if (currentLightboxIndex < 0 || currentLightboxIndex >= loadedGalleryItems.length) return;
        
        const data = loadedGalleryItems[currentLightboxIndex];
        const likesCount = data.likes;
        
        document.getElementById('lightboxImg').src = getDirectDriveUrl(data.imageUrl);
        document.getElementById('lightboxTitle').innerText = `"${data.title}"`;
        document.getElementById('lightboxArtist').innerText = `by ${data.artist}`;
        document.getElementById('lightboxPrice').innerText = `$${formatNumber(data.bid)}`;
        
        document.getElementById('lightboxLikeBtn').className = `flex items-center gap-2 px-2 ${data.liked ? "text-amber-500 cursor-default" : "text-stone-400 hover:text-amber-400 transition-colors cursor-pointer active:scale-90"}`;
        document.getElementById('lightboxLikeCount').innerText = likesCount || '';
    }

    function likeLightboxArt() {
        likeArt(currentLightboxIndex);
        updateLightboxContent();
    }

    document.getElementById('closeLightbox')?.addEventListener('click', closeMasterpieceLightbox);

    // --- SWIPE GESTURES ---
    let touchStartX = 0, touchEndX = 0;
    const swipeZone = document.getElementById('lightboxSwipeZone');
    const cardVisual = document.getElementById('lightboxCard');

    swipeZone?.addEventListener('touchstart', e => touchStartX = e.changedTouches[0].screenX, { passive: true });
    swipeZone?.addEventListener('touchend', e => {
        touchEndX = e.changedTouches[0].screenX;
        const diff = touchStartX - touchEndX;
        if (Math.abs(diff) < 50) return;

        if (diff > 0 && currentLightboxIndex < loadedGalleryItems.length - 1) {
            animateCardTransition('translateX(-100vw) rotate(-10deg)', () => {
                currentLightboxIndex++;
                updateLightboxContent();
                animateCardReset('translateX(100vw) rotate(10deg)');
            });
        } else if (diff < 0 && currentLightboxIndex > 0) {
            animateCardTransition('translateX(100vw) rotate(10deg)', () => {
                currentLightboxIndex--;
                updateLightboxContent();
                animateCardReset('translateX(-100vw) rotate(-10deg)');
            });
        }
    }, { passive: true });

    function animateCardTransition(transformStyle, callback) {
        if (!cardVisual) return callback();
        Object.assign(cardVisual.style, { transition: 'transform 0.25s ease-out, opacity 0.25s', transform: transformStyle, opacity: '0' });
        setTimeout(callback, 250);
    }

    function animateCardReset(incomingStyle) {
        if (!cardVisual) return;
        Object.assign(cardVisual.style, { transition: 'none', transform: incomingStyle });
        void cardVisual.offsetWidth; 
        Object.assign(cardVisual.style, { transition: 'transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.3s', transform: 'translateX(0) rotate(0deg)', opacity: '1' });
    }

    // --- UTILS ---
    window.getDirectDriveUrl = function(originalUrl) {
        if (!originalUrl) return "";
        const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        if (isMobile && originalUrl.includes("id=")) {
            const fileId = originalUrl.split("id=")[1].split("&")[0];
            return `https://lh3.googleusercontent.com/d/${fileId}`;
        }
        return originalUrl;
    };
