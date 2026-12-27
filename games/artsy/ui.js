  // --- Tools: a tray that takes the bottom bar's place, one tab at a time ---
  let activeToolTab = 'Brush';

  // Label, the concept that unlocks it, and which kind of that brush.
  const brushes = [
    ['Dot', 'Dot'], ['Line', 'Line'],
    ['Circle', 'Shape', 'circle'], ['Square', 'Shape', 'square'], ['Triangle', 'Shape', 'triangle'],
    ['Cube', 'Form', 'cube'], ['Sphere', 'Form', 'sphere'], ['Pyramid', 'Form', 'pyramid'],
    ['Sponge', 'Texture', 'sponge'], ['Dandelion', 'Texture', 'dandelion'], ['Hatch', 'Texture', 'crosshatch']
  ];
  // Only one of each pair can be on.
  const designPairs = { balance: 'unity', unity: 'balance', pattern: 'rhythm', rhythm: 'pattern', contrast: 'emphasis', emphasis: 'contrast' };

  function useBrush(tool, kind) {
    drawSettings.tool = tool;
    if (kind) drawSettings[tool.toLowerCase()] = kind;
    drawSettings.isEraser = false;
    renderDrawingTools();
  }

  function toggleDesign(name) {
    const mods = drawSettings.modifiers;
    mods[name] = !mods[name];
    if (mods[name]) mods[designPairs[name]] = false;
    renderDrawingTools();
  }

  function toggleStyle(id) {
    drawSettings.movement = drawSettings.movement === id ? null : id;
    renderDrawingTools();
  }

  function usePaint(color) {
    drawSettings.color = color;
    drawSettings.isEraser = false;
    renderDrawingTools();
  }

  function toggleTools(open) {
    document.getElementById('navButtons').classList.toggle('hidden', open);
    document.getElementById('toolTray').classList.toggle('hidden', !open);
    document.body.classList.toggle('tools-open', open);
  }

  document.getElementById('openTools').addEventListener('click', () => toggleTools(true));
  document.getElementById('closeTools').addEventListener('click', () => toggleTools(false));
  document.querySelectorAll('[data-tool-tab]').forEach(btn => {
    btn.addEventListener('click', () => { activeToolTab = btn.dataset.toolTab; renderDrawingTools(); });
  });

  function renderDrawingTools() {
    const has = name => state.unlockedGallery.includes(name);
    const show = (id, visible) => document.getElementById(id).classList.toggle('hidden', !visible);
    const chip = (label, on, action, arg, arg2) => `<button class="tool-chip" aria-pressed="${on}" data-do="${action}" data-arg="${arg}"${arg2 ? ` data-arg2="${arg2}"` : ''}>${label}</button>`;
    const locked = '<div class="tool-chip flex items-center justify-center opacity-60" aria-label="Locked">🔒</div>';
    const fill = (id, chips, allLearned) => { document.getElementById(id).innerHTML = chips.join('') + (allLearned ? '' : locked); };

    show('openTools', has('Line')); // nothing to choose from before that

    const tabs = { Brush: true, Color: has('Value') || has('Color'), Design: has('Balance'), Style: has('Impressionism') };
    if (!tabs[activeToolTab]) activeToolTab = 'Brush';
    document.querySelectorAll('[data-tool-tab]').forEach(btn => {
      const tab = btn.dataset.toolTab, on = tab === activeToolTab;
      btn.innerText = tab;
      btn.setAttribute('aria-pressed', on);
      btn.className = `flex-1 py-2 rounded-lg text-sm font-bold ${on ? 'bg-white text-indigo-700 shadow-sm' : 'text-stone-600'}${tabs[tab] ? '' : ' hidden'}`;
    });
    document.querySelectorAll('[data-tool-panel]').forEach(panel => {
      panel.classList.toggle('hidden', !tabs[panel.dataset.toolPanel]);
      panel.classList.toggle('invisible', panel.dataset.toolPanel !== activeToolTab);
    });

    const { tool, modifiers, isEraser } = drawSettings;
    const usesBrush = (name, kind) => !isEraser && tool === name && (!kind || drawSettings[name.toLowerCase()] === kind);
    fill('brushChips', [
      ...brushes.filter(([, concept]) => has(concept)).map(([label, concept, kind]) => chip(label, usesBrush(concept, kind), 'useBrush', concept, kind)),
      ...(has('Master') ? [chip('✒️ Gold', usesBrush('Signature'), 'useBrush', 'Signature')] : [])
    ], has('Texture'));

    const principles = designPrinciples.map(c => c.name).filter(name => designPairs[name.toLowerCase()]);
    fill('designChips', principles.filter(has).map(name => chip(name, modifiers[name.toLowerCase()], 'toggleDesign', name.toLowerCase())), principles.every(has));
    fill('styleChips', modernMovements.filter(m => has(m.name)).map(m => chip(m.name, drawSettings.movement === movementId(m.name), 'toggleStyle', movementId(m.name))), modernMovements.every(m => has(m.name)));

    show('btnSpace', has('Space'));
    document.getElementById('btnSpace').setAttribute('aria-pressed', isEraser);
    document.getElementById('btnSpace').classList.toggle('bg-indigo-600', isEraser);
    document.getElementById('btnSpace').classList.toggle('text-white', isEraser);
    document.getElementById('toolsIcon').className = isEraser ? 'ph-fill ph-eraser text-indigo-600' : 'ph-fill ph-paint-brush';

    show('paletteBox', has('Color'));
    document.getElementById('paletteBox').innerHTML = Object.entries(colorNames).map(([color, name]) =>
        `<button aria-label="${name}" aria-pressed="${color === drawSettings.color}" data-do="usePaint" data-arg="${color}" style="background:${color}" class="w-9 h-9 rounded-full ${color === drawSettings.color ? 'ring-2 ring-offset-2 ring-stone-800' : ''}"></button>`).join('');

    show('valueBox', has('Value'));
    const color = has('Color') ? drawSettings.color : null;
    const atValue = v => { const kept = drawSettings.value; drawSettings.value = v; const style = getDrawStyle(); drawSettings.value = kept; return style; };
    document.getElementById('valSlider').style.background = `linear-gradient(to right, ${color && color !== '#1c1917' ? [0, 128, 255].map(atValue).join(', ') : '#000000, #ffffff'})`;
    document.getElementById('valSlider').value = drawSettings.value;

    // The angle and size sliders are always on once learned.
    modifiers.movement = has('Movement');
    modifiers.proportion = has('Proportion');
    show('wrapSliderMovement', has('Movement'));
    show('wrapSliderProportion', has('Proportion'));
    document.getElementById('sliderMovement').value = modifiers.movementVal;
    document.getElementById('sliderProportion').value = modifiers.proportionVal;

    applyLook();
  }

  // --- Shop ---

  // Tools a player has outgrown keep working but leave the shop.
  function getShopAbilities() {
    return coreAbilities.filter(a => (!a.req || state.unlockedGallery.includes(a.req))
        && !(a.hideAtPrestige && state.prestigeCount >= a.hideAtPrestige));
  }

  // The tool that pays for itself soonest, from those the player can afford, or from all of them.
  // Counts three taps for each second.
  function getBestBuy() {
    const payback = a => getAbilityCost(a) / Math.max(getUpgradeGain(a) * (a.type === 'tap' ? 3 : 1), 1e-9);
    const shop = getShopAbilities();
    const affordable = shop.filter(a => state.points >= getAbilityCost(a));
    return (affordable.length ? affordable : shop).reduce((best, a) => payback(a) < payback(best) ? a : best);
  }

  function shopCardHtml(ability, prefix) {
    return `
      <div class="flex justify-between items-center gap-2">
          <div class="font-black text-sm text-stone-700">${ability.name}</div>
          <span class="bg-stone-100 text-stone-500 text-[10px] px-1.5 py-0.5 rounded border border-stone-200 shrink-0">Lv. ${getAbilityLevel(ability.id)}</span>
      </div>
      <div class="text-xs text-stone-500 leading-tight">${ability.desc}</div>
      <button id="${prefix}-${ability.id}" data-do="upgradeAbilityBtn" data-arg="${ability.id}"><span></span><span></span></button>`;
  }

  function renderShop() {
    const groups = [['tap', 'Tap tools: more points each tap'], ['idle', 'Idle studios: points while you wait']];
    document.getElementById('shopList').innerHTML = groups.map(([type, title]) => `<h3 class="text-xs font-bold text-stone-500 mt-2">${title}</h3>`
        + getShopAbilities().filter(a => a.type === type)
            .map(a => `<div class="flex flex-col bg-white p-3 rounded-xl border border-stone-200 shadow-sm gap-2">${shopCardHtml(a, 'buy')}</div>`).join('')).join('');
    document.getElementById('bestBuy').dataset.shown = '';
    updateShop();
  }

  // Runs every second and after each tap, so it only touches what's on screen.
  function updateShop() {
    document.getElementById('shopDot').classList.toggle('hidden', !getShopAbilities().some(a => state.points >= getAbilityCost(a)));
    if (document.getElementById('shopDrawer').classList.contains('translate-y-full')) return;

    document.getElementById('growthRate').innerText = `+${formatGain(getEffectiveClick())} per tap, +${formatGain(getEffectiveSec())} per second`;
    const best = getBestBuy();
    const box = document.getElementById('bestBuy');
    if (box.dataset.shown !== best.id) {
      box.dataset.shown = best.id;
      box.innerHTML = `<div class="flex flex-col bg-white p-3 rounded-xl border-2 border-emerald-600 shadow-md gap-2"><div class="text-xs font-bold text-emerald-700">⭐ Best buy</div>${shopCardHtml(best, 'best')}</div>`;
    }
    updateBuyButton(best, 'best');
    getShopAbilities().forEach(a => updateBuyButton(a, 'buy'));
  }

  function updateBuyButton(ability, prefix) {
    const btn = document.getElementById(`${prefix}-${ability.id}`);
    if (!btn) return;
    const cost = getAbilityCost(ability);
    const canAfford = state.points >= cost;
    const label = `Buy: +${formatGain(getUpgradeGain(ability))} per ${ability.type === 'tap' ? 'tap' : 'second'}`;
    const price = `${formatNumber(cost)} points`;

    btn.disabled = !canAfford;
    btn.className = `w-full py-2.5 px-3 rounded-lg text-xs font-bold flex justify-between items-center gap-2 ${canAfford ? 'bg-emerald-700 text-white active:scale-95 transition-transform shadow-sm' : 'bg-stone-200 text-stone-500 cursor-not-allowed'}`;
    if (btn.children[0].innerText !== label) btn.children[0].innerText = label;
    if (btn.children[1].innerText !== price) btn.children[1].innerText = price;
  }

function renderGallery() {
    const list = document.getElementById('galleryList'); list.innerHTML = '';
    allConcepts.forEach(c => {
      if(c.name === 'True Master') return; 
      const isUnlocked = state.unlockedGallery.includes(c.name); const div = document.createElement('div');
      let bgStyle = isUnlocked ? 'bg-white border-stone-200 shadow-sm' : 'bg-stone-50/50 border-stone-100/50 opacity-60 grayscale';
      let titleColor = isUnlocked ? 'text-indigo-800' : 'text-stone-400';
      div.className = `w-full flex items-center gap-4 p-4 rounded-xl border text-left transition-all ${bgStyle}`;
      div.innerHTML = `
        <div class="w-12 h-12 rounded-full bg-white flex items-center justify-center shrink-0 border ${isUnlocked ? 'border-indigo-100 shadow-inner' : 'border-stone-200'}">
          ${isUnlocked ? '<i class="ph-fill ph-check-circle text-2xl text-emerald-500"></i>' : '<i class="ph-bold ph-lock-key text-2xl text-stone-300"></i>'}
        </div>
        <div class="min-w-0 pr-2 flex-1">
          <div class="font-serif font-bold truncate ${titleColor} text-lg leading-tight mb-0.5">${isUnlocked ? c.name : 'Undiscovered Concept'}</div>
          <div class="text-xs ${isUnlocked ? 'text-stone-600 font-medium' : 'text-stone-400'} leading-snug">${isUnlocked ? c.desc : 'Keep creating to unlock this concept.'}</div>
        </div>
      `;
      list.appendChild(div);
    });
  }



  function renderMilestones() {
    const list = document.getElementById('milestonesList'); list.innerHTML = '';
    gameMilestones.forEach(m => {
      const isUnlocked = state.unlockedMilestones.includes(m.id);
      let bgStyle = isUnlocked ? 'bg-indigo-50/50 border-indigo-200 shadow-sm' : 'bg-stone-50/40 border-stone-100 opacity-60 grayscale';
      let titleColor = isUnlocked ? 'text-indigo-700' : 'text-stone-500'; let iconColor = isUnlocked ? 'text-amber-400 drop-shadow-sm' : 'text-stone-300';
      let rewardMarkup = '';
      if (isUnlocked) {
          if (typeof m.rewardDesc === 'function') rewardMarkup = m.rewardDesc();
          else rewardMarkup = `<div class="text-[10px] uppercase font-black text-emerald-600 shrink-0 ml-auto bg-emerald-50 px-2 py-1.5 rounded-lg border border-emerald-100 text-right">${m.rewardDesc}</div>`;
      }
      const div = document.createElement('div'); div.className = `w-full flex items-center gap-4 p-4 rounded-xl border text-left transition-all ${bgStyle}`;
      div.innerHTML = `
        <div class="w-10 h-10 rounded-full bg-white flex items-center justify-center shrink-0 border ${isUnlocked ? 'border-indigo-200 shadow-inner' : 'border-stone-200'}"><i class="${isUnlocked ? 'ph-fill' : 'ph'} ${m.icon} ${iconColor} text-2xl"></i></div>
        <div class="min-w-0 pr-2 flex-1"><div class="font-bold truncate ${titleColor} text-sm">${isUnlocked ? m.name : '???'}</div><div class="text-[11px] ${isUnlocked ? 'text-indigo-500/90 font-medium' : 'text-stone-400'}">${m.desc}</div></div>${rewardMarkup}
      `;
      list.appendChild(div);
    });
  }
