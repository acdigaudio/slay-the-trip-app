  // On iPhones a tap that slides a little can drag the page, or the student app around it.
  // Only lists with more to show, and sliders, may follow a finger.
  document.addEventListener('touchmove', (e) => {
      const list = e.target.closest('.overflow-y-auto, #play');
      const canMove = e.target.closest('input[type=range]') || (list && list.scrollHeight > list.clientHeight);
      if (!canMove && e.cancelable) e.preventDefault();
  }, { passive: false });

  // --- Drawers ---
  const mainArea = document.getElementById('mainInteraction');

  function openDrawer(id, render) {
      if (render) render();
      document.getElementById(id).classList.remove('translate-y-full');
      mainArea.classList.add('-translate-y-4', 'scale-[0.98]');
  }

  function closeDrawer(id) {
      document.getElementById(id).classList.add('translate-y-full');
      mainArea.classList.remove('-translate-y-4', 'scale-[0.98]');
  }

  document.getElementById('openShop').addEventListener('click', () => openDrawer('shopDrawer', renderShop));
  document.getElementById('closeShop').addEventListener('click', () => closeDrawer('shopDrawer'));
  document.getElementById('openSketchbook').addEventListener('click', () => openDrawer('sketchbookDrawer', () => showSketchTab('concepts')));
  document.getElementById('closeSketchbook').addEventListener('click', () => closeDrawer('sketchbookDrawer'));
  document.querySelectorAll('[data-sketch-tab]').forEach(btn => {
      btn.addEventListener('click', () => showSketchTab(btn.dataset.sketchTab));
  });

  function showSketchTab(name) {
      if (name === 'concepts') renderGallery(); else renderMilestones();
      document.querySelectorAll('[data-sketch-panel]').forEach(p => p.classList.toggle('hidden', p.dataset.sketchPanel !== name));
      document.querySelectorAll('[data-sketch-tab]').forEach(b => {
          const on = b.dataset.sketchTab === name;
          b.classList.toggle('bg-indigo-600', on); b.classList.toggle('text-white', on);
          b.classList.toggle('bg-stone-100', !on); b.classList.toggle('text-stone-600', !on);
      });
  }

// Saving to the game's sheet, in case a player changes phones. The phone keeps its own copy every few seconds.
// The sheet takes one save at a time, and all the apps share Google's limit, so these are few and spread out.
const MINUTE = 60000;
let autosaveTimer = null;
function autosaveIn(ms) {
    autosaveTimer = setTimeout(() => { autoSaveGame(); autosaveIn((10 + Math.random()) * MINUTE); }, ms);
}

function isCloudStateMoreAdvanced(cloudState, localState) {
    const cPrestige = cloudState.prestigeCount || 0;
    const lPrestige = localState.prestigeCount || 0;
    if (cPrestige !== lPrestige) return cPrestige > lPrestige;

    const cLifetime = cloudState.lifetimePoints || 0;
    const lLifetime = localState.lifetimePoints || 0;
    if (cLifetime !== lLifetime) return cLifetime > lLifetime;

    const cPoints = cloudState.points || 0;
    const lPoints = localState.points || 0;
    return cPoints > lPoints;
}

// The save on the sheet, from this phone or another one. It's only used if it's further along than this phone's,
// and never while this phone has something newer to send, such as an erased save.
function mergeCloudSave(saveDataStr, recent) {
    if (!saveDataStr || recent.some(i => i.fn === 'progress')) return;
    let saved;
    try { saved = JSON.parse(saveDataStr); } catch (e) { Health.note('Read the save on the sheet', e); return; }
    const cloudState = saved.state || saved;
    if (!isCloudStateMoreAdvanced(cloudState, state)) return;

    adoptSave(cloudState);
    if (saved.drawSettings) Object.assign(drawSettings, saved.drawSettings);
    showToast("☁️ Progress loaded from your last save.");
    updateBackgroundEra();
    updateUI();
    renderDrawingTools();
    showStageIntro();
}

window.autoSaveGame = function() {
    return Play.save('progress', { data: JSON.stringify({ state: state, drawSettings: drawSettings }) }, { replace: true });
};

  function getAllAbilities() { return coreAbilities; }
  
  function getUnlockedAbilities(type) { 
      return coreAbilities.filter(a => {
          if (a.type !== type) return false;
          if (a.req && !state.unlockedGallery.includes(a.req)) return false;
          return true;
      }); 
  }
  
  function getAbilityLevel(id) { return state.abilityLevels[id] || 0; }
  function getAbilityCost(ability) { return Math.floor(ability.baseCost * Math.pow(1.15, getAbilityLevel(ability.id))); }
  function getAbilityEffect(ability) { return ability.baseEffect * getAbilityLevel(ability.id); }

  // The strongest tool a player owns works at full power and the rest at 15%.
  function getBestAbility(type) {
      return getUnlockedAbilities(type)
          .filter(a => !a.isSynergy && getAbilityLevel(a.id) > 0)
          .reduce((best, a) => !best || getAbilityEffect(a) > getAbilityEffect(best) ? a : best, null);
  }

  // How much one more level adds to each tap or second, bonuses included.
  function getUpgradeGain(ability) {
      const power = ability.type === 'tap' ? getTapPower : getEffectiveSec;
      const level = getAbilityLevel(ability.id);
      const before = power();
      state.abilityLevels[ability.id] = level + 1;
      const gain = power() - before;
      state.abilityLevels[ability.id] = level;
      return gain;
  }

  function upgradeAbilityBtn(id) {
      const ability = getAllAbilities().find(a => a.id === id);
      if (!ability) return;
      const cost = getAbilityCost(ability);
      if (state.points >= cost) {
          state.points -= cost;
          state.abilityLevels[ability.id] = getAbilityLevel(ability.id) + 1;
          updateUI();
          renderShop();
      }
  }

  function getStage() { return stages[Math.min(state.prestigeCount || 0, 4)]; }
  function getTierConfig() { return getStage().concepts; }
  function getPrestigeMax() { return getStage().goal; } // points to earn before the stage's show

  function updateBackgroundEra() {
    const body = document.getElementById('gameBody');
    body.className = body.className.replace(/bg-era-\w+/g, '').trim();
    body.classList.add(`bg-era-${['elements', 'principles', 'movements', 'professional', 'master'][stages.indexOf(getStage())]}`);
    applyLook();
  }

  function formatNumber(num) {
    if (num >= 1000000000000000) return (num / 1000000000000000).toFixed(1) + 'Q';
    if (num >= 1000000000000) return (num / 1000000000000).toFixed(1) + 'T';
    if (num >= 1000000000) return (num / 1000000000).toFixed(1) + 'B';
    if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
    return Math.floor(num).toLocaleString(); 
  }

  function formatGain(num) { return num < 10 && num % 1 ? num.toFixed(1) : formatNumber(num); }

  function getMilestoneMults() {
    let clickM = 1.0; let idleM = 1.0;
    gameMilestones.forEach(m => {
      if (!state.unlockedMilestones.includes(m.id)) return;
      clickM *= m.tap || 1;
      idleM *= m.idle || 1;
    });
    return { clickM, idleM };
  }

  function earnPoints(amount) {
      state.points += amount;
      state.lifetimePoints += amount;
      state.stageEarned += amount;
  }

  // Adds up a player's tools, not counting the ones that feed off the other kind.
  function sumAbilities(type) {
      const best = getBestAbility(type);
      return getUnlockedAbilities(type).reduce((sum, a) =>
          a.isSynergy ? sum : sum + getAbilityEffect(a) * (a === best ? 1 : 0.15), 0);
  }

  function getRawTap() { return 1 + sumAbilities('tap'); }
  function getRawIdle() { return sumAbilities('idle'); }

  function getBaseTapBeforeMults() {
      let base = getRawTap();
      const rawIdle = getRawIdle();
      const lvl = getAbilityLevel('t_critique');
      if (lvl > 0) base += (lvl * 0.01) * rawIdle;
      return base;
  }

  function getBaseIdleBeforeMults() {
      let base = getRawIdle();
      const rawTap = getRawTap();
      const lvl = getAbilityLevel('i_essay');
      if (lvl > 0) base += (lvl * 0.01) * rawTap;
      return base;
  }

  function getPerk(id) { return Math.pow(1.5, state.perks[id]); }

  function getTapPower() { return getBaseTapBeforeMults() * state.prestigeMultiplier * getMilestoneMults().clickM * getPerk('tap'); }

  function getEffectiveClick() {
      const { clickFrenzy, newTool } = activeBuffs;
      return getTapPower() * Math.max(1, clickFrenzy.active ? clickFrenzy.mult : 1, newTool.timer > 0 ? newTool.mult : 1);
  }

  function getEffectiveSec() { return getBaseIdleBeforeMults() * state.prestigeMultiplier * getMilestoneMults().idleM * getPerk('idle'); }

  function checkMilestones() {
    let unlockedAny = false;
    gameMilestones.forEach(m => {
      if (!state.unlockedMilestones.includes(m.id) && m.req()) {
        state.unlockedMilestones.push(m.id); unlockedAny = true;
        showToast(`Trophy: ${m.name}`, 'success');
      }
    });
    if (unlockedAny) { renderMilestones(); updateUI(); }
  }
// Often, so little is lost if the phone closes the game by itself. The drawing is big, so it goes once a minute, with saveGame.
  function saveProgress() {
    // Include drawSettings in your local payload
    const saveData = { state: state, drawSettings: drawSettings, lastPlayed: Date.now() };
    try { localStorage.setItem('artsy-save-' + Play.key, JSON.stringify(saveData)); } catch(e) { Health.note('Save on this phone', e); }
  }

  function saveGame() { saveProgress(); saveArt(); }

  function loadGame() {
    try {
      const saved = localStorage.getItem('artsy-save-' + Play.key);
      if (saved) {
        const parsed = JSON.parse(saved);
        adoptSave(parsed.state);
        
        // Extract drawSettings if they exist in the local save
        if (parsed.drawSettings) {
            Object.assign(drawSettings, parsed.drawSettings);
        }

        if(!drawSettings.movement) drawSettings.movement = null;
        
        if (parsed.lastPlayed) {
            const now = Date.now();
            let elapsedMs = now - parsed.lastPlayed;
            
            if (elapsedMs > 60000) {
                elapsedMs = Math.min(elapsedMs, 7200000);
                const elapsedSecs = elapsedMs / 1000;
                const offlineGain = elapsedSecs * getEffectiveSec();
                
                if (offlineGain > 0) {
                    earnPoints(offlineGain);
                    setTimeout(() => { showToast(`Welcome back! Your studio earned +${formatNumber(offlineGain)} while you were away.`, 'success'); }, 1500);
                }
            }
        }
      }
    } catch (e) { }

    clearCanvas();
    loadArt();
    updateBackgroundEra();
  }

  // Saves made before stageEarned existed count the points in hand instead.
  function adoptSave(saved) {
    state = { ...newState(), ...saved };
    if (saved.stageEarned === undefined) state.stageEarned = state.points;
    if (saved.introPending === undefined) state.introPending = false; // they started this stage before openings existed
  }

  function clearCanvas() {
    const artCtx = document.getElementById('artCanvas').getContext('2d');
    artCtx.clearRect(0, 0, 400, 400);
    artCtx.fillStyle = 'rgba(253, 252, 240, 0.6)';
    artCtx.fillRect(0, 0, 400, 400);
    artwork = { marks: 0, recent: [] };
  }

  setInterval(saveGame, 60000);
  setInterval(() => { if (Play.isPlaying()) saveProgress(); }, 5000);
  // A phone short on memory can wipe a canvas. Put the last saved drawing back.
  document.getElementById('artCanvas').addEventListener('contextrestored', () => { clearCanvas(); loadArt(); });
  window.addEventListener('pagehide', saveGame);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveGame(); });

  // Messages wait their turn in one card below the score, and while a menu or popup is open.
  const notices = [];
  let noticeShowing = false;
  const noticeLooks = {
    error: { icon: '⚠️', border: 'border-red-400' },
    success: { icon: '✨', border: 'border-emerald-400' },
    info: { icon: '🎨', border: 'border-stone-300' },
    unlock: { icon: '💡', border: 'border-indigo-400' }
  };

  function showToast(message, type = 'info') { queueNotice({ title: message, type, ms: 2800 }); }

  function queueNotice(notice) {
    notices.push(notice);
    if (!noticeShowing) showNextNotice();
  }

  function isScreenBusy() {
    return !Play.isPlaying() || !!document.querySelector('[id$="Drawer"]:not(.translate-y-full)')
      || ['quizModal', 'prestigeOverlay'].some(id => !document.getElementById(id).classList.contains('opacity-0'))
      || ['auctionHouseUI', 'stageIntro'].some(id => !document.getElementById(id).classList.contains('hidden'));
  }

  function showNextNotice() {
    noticeShowing = notices.length > 0;
    if (!noticeShowing) return;
    if (isScreenBusy()) { setTimeout(showNextNotice, 500); return; }

    const { title, desc = '', type, ms } = notices.shift();
    const look = noticeLooks[type];
    const card = document.getElementById('notice');
    document.getElementById('noticeIcon').innerText = look.icon;
    document.getElementById('noticeTitle').innerText = title;
    document.getElementById('noticeDesc').innerText = desc;
    document.getElementById('noticeDesc').classList.toggle('hidden', !desc);
    card.classList.remove('border-red-400', 'border-emerald-400', 'border-stone-300', 'border-indigo-400', 'opacity-0', '-translate-y-2');
    card.classList.add(look.border);
    setTimeout(() => {
      card.classList.add('opacity-0', '-translate-y-2');
      setTimeout(showNextNotice, 350);
    }, ms);
  }

  const canvas = document.getElementById('canvas'); const ctx = canvas.getContext('2d');

  const scoreDisplay = document.getElementById('scoreDisplay');
  const artCanvas = document.getElementById('artCanvas');
  const flowerContainer = document.getElementById('flowerContainer');
  const tierProgressBar = document.getElementById('tierProgressBar');
  const tierLabel = document.getElementById('tierLabel');
  const tapAffordance = document.getElementById('tapAffordance');

  document.getElementById('valSlider').oninput = (e) => { drawSettings.value = e.target.value; renderDrawingTools(); };
  document.getElementById('btnSpace').onclick = () => { drawSettings.isEraser = !drawSettings.isEraser; renderDrawingTools(); };
  
  document.getElementById('sliderMovement').oninput = (e) => { drawSettings.modifiers.movementVal = e.target.value; renderDrawingTools(); };
  document.getElementById('sliderProportion').oninput = (e) => { drawSettings.modifiers.proportionVal = e.target.value; renderDrawingTools(); };

  document.getElementById('toolClear').onclick = () => {
      clearCanvas();
      showToast('Canvas reset!', 'info');
  };

  function updateScoreUI() {
      scoreDisplay.innerText = formatNumber(state.points);
      updateProgress();
      updateShop();
  }

  // Fast tapping lands several taps in one frame. The screen only needs updating once for all of them.
  let updateWaiting = false;
  function updateSoon() {
    if (updateWaiting) return;
    updateWaiting = true;
    requestAnimationFrame(() => { updateWaiting = false; updateScoreUI(); checkMilestones(); });
  }

  function updateUI() {
    updateScoreUI();
    
    if (state.points > 0 || state.prestigeCount > 0 || state.totalClicks > 0) {
        tapAffordance.style.opacity = '0';
        setTimeout(() => tapAffordance.classList.add('hidden'), 300);
    } else {
        tapAffordance.classList.remove('hidden');
        tapAffordance.style.opacity = '1';
    }

    document.getElementById('statTaps').innerText = `Taps: ${formatNumber(state.totalClicks)}`;
    document.getElementById('statSparks').innerText = `Sparks: ${formatNumber(state.sparksCaught)}`;
  }

  // Levels go by points earned this stage, so buying things never sets a player back.
  function updateProgress() {
      const concepts = getTierConfig();
      state.currentTier = concepts.findLastIndex(c => state.stageEarned >= c.min);

      const learned = concepts.slice(0, state.currentTier + 1)
          .filter(c => c.name !== 'True Master' && !state.unlockedGallery.includes(c.name));
      if (learned.length) {
          learned.forEach(c => {
              state.unlockedGallery.push(c.name);
              if (c.name !== 'Dot') celebrateUnlock(c);
          });
          renderDrawingTools();
          renderShop();
      }
      updateGoal(concepts);
  }

  function celebrateUnlock(concept) {
      const tools = coreAbilities.filter(a => a.req === concept.name).map(a => a.name);
      queueNotice({
          title: `New: ${concept.name}!`,
          desc: `${concept.desc} Draw with it now for x${activeBuffs.newTool.mult} points!`
              + (tools.length ? ` Also new to buy: ${tools.join(' and ')}.` : ''),
          type: 'unlock',
          ms: 5500
      });
      pickUpTool(concept.name);
      activeBuffs.newTool.ready = true;
      flowerContainer.classList.remove('pop-anim'); void flowerContainer.offsetWidth; flowerContainer.classList.add('pop-anim');
  }

  // Puts a new tool in the player's hand. The eraser isn't here: it would rub out their art.
  function pickUpTool(name) {
      const mods = drawSettings.modifiers;
      const principle = name.toLowerCase();
      const isPrinciple = designPrinciples.some(c => c.name === name);
      const isMovement = modernMovements.some(c => c.name === name);
      activeToolTab = ['Value', 'Color'].includes(name) ? 'Color' : isPrinciple ? 'Design' : isMovement ? 'Style' : 'Brush';
      if (name !== 'Space') drawSettings.isEraser = false;

      if (['Line', 'Shape', 'Form', 'Texture'].includes(name)) drawSettings.tool = name;
      else if (name === 'Value') drawSettings.value = 190;
      else if (name === 'Color') drawSettings.color = '#3b82f6';
      else if (name === 'Movement') mods.movementVal = 45;
      else if (name === 'Proportion') mods.proportionVal = 60;
      else if (isPrinciple) {
          ['balance', 'unity', 'pattern', 'rhythm', 'contrast', 'emphasis'].forEach(m => { mods[m] = m === principle; });
      }
      else if (isMovement) drawSettings.movement = movementId(name);
      else if (name === 'Master') drawSettings.tool = 'Signature';
      else {
          const look = {
              'Apprentice': ['material', 'paper'], 'Studio Assistant': ['material', 'canvas'], 'Emerging Artist': ['material', 'marble'],
              'Gallery Exhibitor': ['lighting', 'spotlight'], 'Up & Coming': ['lighting', 'blinds'], 'Established Artist': ['lighting', 'neon'],
              'Visionary': ['frameOverride', 'museum']
          }[name];
          if (look) state.exhibition[look[0]] = look[1];
      }
  }

  // What the top of the screen shows: the stage, and one goal until the show opens. Then, the buyers.
  function updateGoal(concepts) {
      const stage = getStage();
      const current = concepts[state.currentTier];
      const next = concepts[state.currentTier + 1];
      const goal = next ? next.min : getPrestigeMax();
      const isShowOpen = canOpenShow();
      const setText = (id, text) => { const el = document.getElementById(id); if (el.innerText !== text) el.innerText = text; };

      const { clickFrenzy, newTool } = activeBuffs;
      const buff = clickFrenzy.active ? `⚡ x${clickFrenzy.mult} taps, ${clickFrenzy.timer}s`
          : newTool.timer > 0 ? `✨ x${newTool.mult} taps, ${newTool.timer}s` : '';
      setText('stageLabel', stage.name);
      setText('levelLabel', buff || (state.prestigeCount >= 4 ? 'Endless' : `Level ${state.currentTier + 1} of ${concepts.length}`));

      document.getElementById('goalBox').classList.toggle('hidden', isShowOpen);
      document.getElementById('buyerBox').classList.toggle('hidden', !isShowOpen);
      document.getElementById('challengeTag').classList.toggle('hidden', isShowOpen);
      document.getElementById('openShow').classList.toggle('hidden', !isShowOpen);
      if (isShowOpen) {
          setText('openShow', `Go to the ${stage.show}`);
          const html = getBuyers().map(buyerLineHtml).join('');
          const box = document.getElementById('buyerBox');
          if (box.dataset.shown !== html) { box.dataset.shown = html; box.innerHTML = html; }
          return;
      }

      const percent = Math.min(100, (state.stageEarned - current.min) / (goal - current.min) * 100);
      setText('tierLabel', next ? `Next: ${next.name}, unlocks ${next.unlock}` : `Next: ${stage.show}`);
      setText('goalCount', `${Math.floor(percent)}%`);
      tierProgressBar.style.width = `${percent}%`;
      tierProgressBar.className = `h-full rounded-full transition-all duration-300 bg-gradient-to-r ${current.barGrad}`;
      setText('challengeTag', getChallengeText(current));
  }

  function canOpenShow() { return state.prestigeCount >= 4 || state.stageEarned >= getPrestigeMax(); }

  function buyerLineHtml(buyer) {
      return `<div>${buyer.icon} 👍 ${buyer.likes.map(t => (artHas(t) ? '✅ ' : '') + t).join(', ')}`
          + (buyer.hates ? ` · 👎 ${artHas(buyer.hates) ? '❌ ' : ''}${buyer.hates}` : '') + '</div>';
  }

  // --- An optional art challenge for each level ---
  function getChallengeGoal(concept) { return concept.name === 'Space' ? 5 : 15; }

  function getChallengeText(concept) {
      if (state.challenge.concept !== concept.name) state.challenge = { concept: concept.name, marks: 0, done: false };
      const { marks, done } = state.challenge;
      if (done) return '✅ Challenge done!';
      const goal = getChallengeGoal(concept);
      const task = concept.name === 'Space' ? `Erase ${goal} times`
          : `${goal} marks with ${concept.name === 'Master' ? 'the Golden Pen' : concept.practice || concept.name}`;
      return `🎯 ${task}: ${marks}/${goal}`;
  }

  // A tenth of the way to the next goal.
  function getChallengeReward(concept, nextGoal) { return (nextGoal - concept.min) * 0.1; }

  function countChallengeMark(tags) {
      const concepts = getTierConfig();
      const concept = concepts[state.currentTier];
      const challenge = state.challenge;
      if (state.prestigeCount >= 4 || challenge.done || challenge.concept !== concept.name) return;
      if (!tags.includes(concept.practice || concept.name)) return;

      challenge.marks += 1;
      if (challenge.marks < getChallengeGoal(concept)) return;
      const next = concepts[state.currentTier + 1];
      const reward = getChallengeReward(concept, next ? next.min : getPrestigeMax());
      challenge.done = true;
      earnPoints(reward);
      showToast(`Challenge done! +${formatNumber(reward)} points`, 'success');
  }

  flowerContainer.addEventListener('pointerdown', (e) => {
    e.preventDefault(); isDrawing = true; handleCanvasInteraction(e, false);
  });

window.addEventListener('pointerup', () => { isDrawing = false; lastSigX = null; lastSigY = null; });
  window.addEventListener('pointercancel', () => { isDrawing = false; lastSigX = null; lastSigY = null; });

let lastSigX = null, lastSigY = null;

  flowerContainer.addEventListener('pointermove', (e) => {
    if (!isDrawing) return;
    if (!drawSettings.modifiers.pattern && !drawSettings.modifiers.rhythm && drawSettings.tool !== 'Signature') return; 
    e.preventDefault(); 
    handleCanvasInteraction(e, true);
  });

  function handleCanvasInteraction(e, isDrag) {
      const activeConfig = getTierConfig();
      const juiceColor = state.prestigeCount >= 4 ? '#6366f1' : activeConfig[state.currentTier].particle;
      
      if (tapAffordance && !tapAffordance.classList.contains('hidden')) {
          tapAffordance.style.opacity = '0';
          setTimeout(() => tapAffordance.classList.add('hidden'), 150);
      }
      
      const rect = document.getElementById('artCanvasFrame').getBoundingClientRect();
      const relativeX = ((e.clientX - rect.left) / rect.width) * 400; 
      const relativeY = ((e.clientY - rect.top) / rect.height) * 400;
      const artCtx = artCanvas.getContext('2d');
      
if (!isDrag) {
          if (activeBuffs.newTool.ready) {
              activeBuffs.newTool.ready = false;
              activeBuffs.newTool.timer = activeBuffs.newTool.seconds;
          }
          const effectiveClick = getEffectiveClick();
          earnPoints(effectiveClick); state.totalClicks += 1;
          countMark();
          createBurst(e.clientX, e.clientY, juiceColor);
          spawnText(e.clientX, e.clientY, `+${formatNumber(effectiveClick)}`, juiceColor);
          updateSoon();
          lastSigX = null; lastSigY = null; // fresh stroke starting
      }

      if (drawSettings.tool === 'Signature' && !drawSettings.isEraser) {
          executeDraw(artCtx, relativeX, relativeY, lastSigX, lastSigY);
          lastSigX = relativeX; lastSigY = relativeY;

          for(let i=0; i<2; i++) {
              particlePool[pIndex].init(e.clientX + (Math.random()*10-5), e.clientY + (Math.random()*10-5), '#fef08a', 'drop'); 
              pIndex = (pIndex + 1) % MAX_PARTICLES;
          }
          triggerAnimation();
      } else {
          executeDraw(artCtx, relativeX, relativeY);
      }
  }
  
  setInterval(() => {
    const effectiveSec = getEffectiveSec();
    if (effectiveSec > 0) {
      earnPoints(effectiveSec);
    }
    if (activeBuffs.clickFrenzy.active) {
      activeBuffs.clickFrenzy.timer -= 1;
      if (activeBuffs.clickFrenzy.timer <= 0) activeBuffs.clickFrenzy.active = false;
    }
    if (activeBuffs.newTool.timer > 0) activeBuffs.newTool.timer -= 1;
    updateScoreUI(); checkMilestones(); 
  }, 1000);

  let sparkTimeout = null; let sparkHideTimeout = null; let clickEventCache = null; 

  function scheduleNextSpark() {
    const delay = (Math.random() * 60 + 60) * 1000 / getPerk('spark');
    clearTimeout(sparkTimeout); sparkTimeout = setTimeout(spawnSpark, delay);
  }

  function spawnSpark() {
    const spark = document.getElementById('inspirationSpark');
    const maxLeft = window.innerWidth - 80; const maxTop = window.innerHeight - 300; 
    spark.style.left = `${Math.max(20, Math.random() * maxLeft)}px`; spark.style.top = `${Math.max(100, Math.random() * maxTop)}px`;
    spark.classList.remove('hidden'); 
    
    let duration = 15000; if (state.unlockedMilestones.includes('m2')) duration += 5000;
    clearTimeout(sparkHideTimeout);
    sparkHideTimeout = setTimeout(() => { spark.classList.add('hidden'); scheduleNextSpark(); }, duration);
  }

  document.getElementById('inspirationSpark').addEventListener('pointerdown', (e) => {
    e.preventDefault(); document.getElementById('inspirationSpark').classList.add('hidden'); clearTimeout(sparkHideTimeout);
    state.sparksCaught += 1; checkMilestones();
    
    for(let i=0; i<4; i++) createBurst(e.clientX, e.clientY, '#fbbf24');
    clickEventCache = { x: e.clientX, y: e.clientY };
    if (state.unlockedGallery.length >= 3) triggerQuiz(); else grantSparkReward(Math.random() > 0.5); 
  });

function triggerQuiz() {
    const validUnlockedGallery = state.unlockedGallery.filter(name => 
        !professionalArtist.some(pro => pro.name === name)
    );
    
    if (validUnlockedGallery.length === 0) { 
        grantSparkReward(false); 
        return; 
    }

    const correctName = validUnlockedGallery[Math.floor(Math.random() * validUnlockedGallery.length)];
    const correctConcept = allConcepts.find(c => c.name === correctName);
    if(!correctConcept) { grantSparkReward(false); return; }
    
    let options = [correctConcept];
    while(options.length < 3) {
        let randomWrong = allConcepts[Math.floor(Math.random() * allConcepts.length)];
        let isPro = professionalArtist.some(pro => pro.name === randomWrong.name);
        
        if (randomWrong.name !== 'True Master' && !isPro && !options.includes(randomWrong)) {
            options.push(randomWrong);
        }
    }
    options.sort(() => Math.random() - 0.5); 
    
    document.getElementById('quizQuestion').innerText = `Which concept is described as: "${correctConcept.desc}"?`;
    const optionsContainer = document.getElementById('quizOptions'); optionsContainer.innerHTML = '';
    
    options.forEach(opt => {
        const btn = document.createElement('button');
        btn.className = "w-full py-3 rounded-xl font-bold text-stone-600 bg-stone-50 hover:bg-indigo-50 hover:text-indigo-700 active:scale-95 transition-all duration-150 border border-stone-200 shadow-sm text-lg";
        btn.innerText = opt.name; btn.onclick = () => handleQuizAnswer(opt.name === correctName);
        optionsContainer.appendChild(btn);
    });
    
    const modal = document.getElementById('quizModal');
    modal.classList.remove('opacity-0', 'pointer-events-none'); modal.firstElementChild.classList.remove('scale-95');
  }

  function handleQuizAnswer(isCorrect) {
    const modal = document.getElementById('quizModal');
    modal.classList.add('opacity-0', 'pointer-events-none'); modal.firstElementChild.classList.add('scale-95');
    if (isCorrect) { state.quizCorrect += 1; checkMilestones(); }
    grantSparkReward(isCorrect);
  }

  function grantSparkReward(isFrenzy) {
      const x = clickEventCache ? clickEventCache.x : canvas.width/2;
      const y = clickEventCache ? clickEventCache.y : canvas.height/2;
      if (!isFrenzy) {
          const gain = Math.max(100, getEffectiveSec() * 120); 
          earnPoints(gain);
          spawnText(x, y, `+${formatNumber(gain)}!`, '#fbbf24'); showToast('Inspiration Boost! Bonus points!', 'info');
      } else {
          activeBuffs.clickFrenzy.active = true; activeBuffs.clickFrenzy.timer = 15; 
          spawnText(x, y, `FRENZY!`, '#fbbf24'); showToast('Creative Frenzy: x7 Tap Power!', 'success');
      }
      updateScoreUI(); scheduleNextSpark();
  }
  setTimeout(scheduleNextSpark, 15000);

  function getMastery(prestigeCount) { return 1 + prestigeCount * 0.5; }

  // --- The end of a stage: the sale, then the next stage's opening ---

  // A tenth of the sale, but never so little that a rough auction ruins the next stage.
  function getHeadStart(sale) {
      const usual = getPrestigeMax() * 0.1;
      return Math.min(usual * 3, Math.max(usual * 0.5, sale * 0.1));
  }

  function finishSale(bid, title, winnerName, image) {
      const overlay = document.getElementById('prestigeOverlay');
      const heading = document.getElementById('prestigeOverlayText');
      const stamp = document.getElementById('auctionSoldStamp');

      heading.innerText = getStage().show;
      document.getElementById('prestigeOverlayImg').src = image;
      document.getElementById('prestigeOverlayTitle').innerText = `"${title}"`;
      document.getElementById('auctionSoldDetails').innerHTML = `For $${formatNumber(bid)}<br><span class="text-sm font-medium text-rose-100 mt-1 block">to ${winnerName}</span>`;
      stamp.classList.remove('hidden');
      overlay.classList.remove('opacity-0', 'pointer-events-none');
      setTimeout(() => heading.classList.replace('scale-90', 'scale-110'), 50);
      setTimeout(() => {
          stamp.classList.replace('opacity-0', 'opacity-100');
          stamp.classList.replace('scale-150', 'scale-100');
      }, 850);

      state.salesHistory = [...(state.salesHistory || []), { timestamp: new Date().toISOString(), bid, tier: state.currentTier, prestige: state.prestigeCount }].slice(-50);

      if (state.prestigeCount >= 4) {
          state.points = bid * 0.1;
          state.lifetimePoints += bid;
      } else {
          postPortfolio(state.prestigeCount, bid, title, image);
          state.points = getHeadStart(bid);
          state.prestigeCount += 1;
          state.prestigeMultiplier = getMastery(state.prestigeCount);
          state.stageEarned = 0;
          state.introPending = true;
          // A new canvas starts plain, so the last stage's effects don't pile onto it.
          drawSettings.movement = null;
          designPrinciples.forEach(c => { drawSettings.modifiers[c.name.toLowerCase()] = false; });
      }
      state.buyers = null;
      state.currentTier = 0;

      setTimeout(() => {
          clearCanvas();
          saveGame();
          updateBackgroundEra();
          updateUI();
          renderDrawingTools();
          showStageIntro();

          overlay.classList.add('opacity-0', 'pointer-events-none');
          heading.classList.replace('scale-110', 'scale-90');
          stamp.classList.replace('opacity-100', 'opacity-0');
          stamp.classList.replace('scale-100', 'scale-150');
      }, 4500);
  }

  let chosenPerk = null;

  // After a graduation: one line of story, what it earned and a perk to pick.
  // It stays until the player starts the stage, even if they close the game first.
  function showStageIntro() {
      if (state.prestigeCount === 0) state.introPending = false; // saves from when the first stage had one
      const intro = document.getElementById('stageIntro');
      intro.classList.toggle('hidden', !state.introPending);
      intro.classList.toggle('flex', state.introPending);
      if (!state.introPending) return;

      const stage = getStage();
      document.getElementById('introTitle').innerText = stage.name;
      document.getElementById('introStory').innerText = stage.story;
      document.getElementById('introReward').innerHTML = `
          <p class="text-sm bg-emerald-50 rounded-xl py-2 px-3 mt-4">You start with <b>${formatNumber(state.points)}</b> points from your sale, and everything now earns <b>${state.prestigeMultiplier}x</b>.</p>
          <h3 class="text-sm font-bold mt-4 mb-2">Pick a perk to keep</h3>
          <div class="grid grid-cols-3 gap-2">${graduationPerks.map(p => `
              <button data-do="choosePerk" data-arg="${p.id}" aria-pressed="${chosenPerk === p.id}" class="p-2 rounded-xl border-2 ${chosenPerk === p.id ? 'border-indigo-600 bg-indigo-50' : 'border-stone-200'}">
                  <span class="block text-2xl">${p.icon}</span><span class="block text-xs font-bold leading-tight">${p.name}</span><span class="block text-xs text-stone-600 leading-tight mt-0.5">${p.desc}</span>
              </button>`).join('')}
          </div>`;
      document.getElementById('startStage').disabled = !chosenPerk;
  }

  function choosePerk(id) { chosenPerk = id; showStageIntro(); }

  document.getElementById('startStage').addEventListener('click', () => {
      if (chosenPerk) state.perks[chosenPerk] += 1;
      chosenPerk = null;
      state.introPending = false;
      showStageIntro();
      updateUI();
      saveGame();
      autoSaveGame();
  });

  // Puts a stage's art and sale price in the Gallery and on the leaderboard.
  function postPortfolio(stage, score, title, imageData) {
    Play.save('show', { stage, score, title, image: imageData.replace(/^data:image\/png;base64,/, "") });
  }

  document.getElementById('hardResetBtn').addEventListener('click', () => {
    if (!confirm('Are you sure you want to completely erase all progress? This cannot be undone.')) return;
    state = newState();
    Object.assign(drawSettings, JSON.parse(newDrawSettings));
    activeBuffs.clickFrenzy.active = activeBuffs.newTool.ready = false;
    activeBuffs.newTool.timer = 0;
    clearCanvas();
    saveGame();
    autoSaveGame(); // or the next visit would bring the old game back
    updateBackgroundEra();
    updateUI();
    renderDrawingTools();
    closeDrawer('sketchbookDrawer');
    showStageIntro();
  });

  loadGame(); updateUI(); renderDrawingTools(); showStageIntro();

  Play.actions({ choosePerk, upgradeAbilityBtn, useBrush, toggleDesign, toggleStyle, usePaint, chooseLook, likeArt, likeLightboxArt, openAuctionGalleryDrawer, closeAuctionGalleryDrawer });

  Play.start({
    endless: true,
    ready(data, recent) {
      sheetPieces = data.mine;
      mergeCloudSave(data.save, recent);
      if (!autosaveTimer) autosaveIn((2 + Math.random() * 4) * MINUTE); // sooner the first time, so a short visit is saved too
    },
    screen: () => ({
      record: state.lifetimePoints > 0 ? [['Stage', getStage().name], ['Points', formatNumber(state.points)]] : [],
      buttons: [{ text: state.lifetimePoints > 0 ? 'Back to the studio' : 'Start creating', go: Play.hide }]
    })
  });
