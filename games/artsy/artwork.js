  // --- How the finished art looks. The screen and the saved picture both use these. ---

  // Each movement recolors the art with these CSS filters, in order.
  const movementFilters = {
    impressionism: [['sepia', 0.1], ['saturate', 1.8], ['contrast', 1.1], ['brightness', 1.1]],
    expressionism: [['sepia', 0.6], ['hue-rotate', 320], ['saturate', 2.5], ['contrast', 1.8], ['brightness', 0.8]],
    cubism: [['sepia', 0.8], ['saturate', 0.4], ['contrast', 1.4], ['hue-rotate', 10]],
    surrealism: [['hue-rotate', 240], ['saturate', 1.5], ['contrast', 1.2]],
    popart: [['saturate', 3], ['contrast', 1.5], ['brightness', 1.1], ['hue-rotate', 15]],
    postmodernism: [['invert', 0.8], ['hue-rotate', 180], ['contrast', 2]]
  };

  function getMovementCss() {
    const filters = movementFilters[drawSettings.movement] || [];
    return filters.map(([name, v]) => `${name}(${v}${name === 'hue-rotate' ? 'deg' : ''})`).join(' ') || 'none';
  }

  // What a player can choose before selling. The third item is the concept that unlocks it.
  const curationChoices = [
    { label: 'Paper', key: 'material', options: [['default', 'Classic'], ['paper', 'Watercolor', 'Apprentice'], ['canvas', 'Woven', 'Studio Assistant'], ['marble', 'Marble', 'Emerging Artist']] },
    { label: 'Light', key: 'lighting', options: [['none', 'Flat'], ['spotlight', 'Spotlight', 'Gallery Exhibitor'], ['blinds', 'Blinds', 'Up & Coming'], ['neon', 'Neon', 'Established Artist']] },
    { label: 'Frame', key: 'frameOverride', options: [[null, 'Classic'], ['museum', 'Ornate Gold', 'Visionary'], ['glass', 'Glass', 'Visionary'], ['led', 'LED', 'Visionary']] }
  ];

  // The player's choices, or the stage's own frame and paper.
  function getLook() {
    const stage = Math.min(state.prestigeCount || 0, 4);
    const { material, lighting, frameOverride } = state.exhibition;
    return {
      frame: frameOverride || ['tape', 'black', 'wood', 'gold', 'master'][stage],
      material: material && material !== 'default' ? material : ['default', 'paper', 'canvas', 'marble', 'marble'][stage],
      lighting: lighting || 'none'
    };
  }

  function applyLook() {
    const look = getLook();
    [['dynamicFrame', 'frame', look.frame], ['artCanvasFrame', 'mat', look.material], ['lightingOverlay', 'light', look.lighting]].forEach(([id, kind, value]) => {
      const el = document.getElementById(id);
      [...el.classList].filter(c => c.startsWith(`${kind}-`)).forEach(c => el.classList.remove(c));
      el.classList.add(`${kind}-${value}`);
    });
    document.getElementById('artCanvas').style.filter = getMovementCss();
  }

  // Safari can't use CSS filters on a canvas, so this does the same maths on each pixel.
  function filterPixels(data, filters) {
    filters.forEach(([name, v]) => {
      if (name === 'contrast' || name === 'brightness' || name === 'invert') {
        const [scale, add] = { contrast: [v, 127.5 * (1 - v)], brightness: [v, 0], invert: [1 - 2 * v, 255 * v] }[name];
        for (let i = 0; i < data.length; i++) if (i % 4 !== 3) data[i] = data[i] * scale + add;
        return;
      }
      const m = colorMatrix(name, v);
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        data[i] = m[0] * r + m[1] * g + m[2] * b;
        data[i + 1] = m[3] * r + m[4] * g + m[5] * b;
        data[i + 2] = m[6] * r + m[7] * g + m[8] * b;
      }
    });
  }

  // The matrices from the CSS Filter Effects standard.
  function colorMatrix(name, v) {
    if (name === 'sepia') {
      const k = 1 - v;
      return [0.393 + 0.607 * k, 0.769 - 0.769 * k, 0.189 - 0.189 * k, 0.349 - 0.349 * k, 0.686 + 0.314 * k, 0.168 - 0.168 * k, 0.272 - 0.272 * k, 0.534 - 0.534 * k, 0.131 + 0.869 * k];
    }
    if (name === 'saturate') {
      return [0.213 + 0.787 * v, 0.715 - 0.715 * v, 0.072 - 0.072 * v, 0.213 - 0.213 * v, 0.715 + 0.285 * v, 0.072 - 0.072 * v, 0.213 - 0.213 * v, 0.715 - 0.715 * v, 0.072 + 0.928 * v];
    }
    const c = Math.cos(v * Math.PI / 180), s = Math.sin(v * Math.PI / 180);
    return [0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928,
      0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.140, 0.072 - c * 0.072 - s * 0.283,
      0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072];
  }

  // A canvas gradient along a line from (x1, y1) to (x2, y2). Stops are colors, or [place, color].
  function lineGradient(c, x1, y1, x2, y2, stops) {
    const g = c.createLinearGradient(x1, y1, x2, y2);
    stops.forEach((s, i) => Array.isArray(s) ? g.addColorStop(s[0], s[1]) : g.addColorStop(i / (stops.length - 1), s));
    return g;
  }

  // Colors and thickness of each frame in the saved picture.
  const frameLooks = {
    tape: { width: 0 },
    black: { width: 22, colors: ['#171717', '#262626'] },
    wood: { width: 24, colors: ['#6b4423', '#4a2e1b'] },
    gold: { width: 26, colors: ['#e6c27a', '#ffe599', '#d4af37', '#fff2cd', '#aa771c'] },
    master: { width: 26, colors: ['#cbd5e1', '#f8fafc', '#94a3b8', '#e2e8f0'] },
    museum: { width: 40, colors: ['#eab308', '#fef08a', '#ca8a04', '#fef08a', '#854d0e'], edge: '#713f12' },
    glass: { width: 28, colors: ['#e2e8f0', '#f8fafc', '#cbd5e1'] },
    led: { width: 24, colors: ['#0f172a', '#0f172a'], glow: ['#06b6d4', '#ec4899'] }
  };

  function drawFrame(c, size, look) {
    const { width, colors, edge, glow } = look;
    if (!width) return;
    c.fillStyle = lineGradient(c, 0, 0, size, size, colors);
    c.fillRect(0, 0, size, size);
    c.lineWidth = 6;
    c.strokeStyle = edge || 'rgba(0,0,0,0.35)';
    c.strokeRect(3, 3, size - 6, size - 6);
    c.lineWidth = 2;
    c.strokeRect(width - 1, width - 1, size - 2 * width + 2, size - 2 * width + 2);
    (glow || []).forEach((color, i) => {
      c.save();
      c.shadowColor = c.strokeStyle = color; c.shadowBlur = 14; c.lineWidth = 3;
      const inset = 7 + i * 9;
      c.strokeRect(inset, inset, size - 2 * inset, size - 2 * inset);
      c.restore();
    });
  }

  function drawMaterial(c, s, material) {
    c.fillStyle = { default: '#fdfcf0', paper: '#f2e9d3', canvas: '#e6e3d3', marble: '#fdfdfd' }[material];
    c.fillRect(0, 0, s, s);
    if (material === 'paper') {
      for (let i = 0; i < 4000; i++) {
        c.fillStyle = `rgba(115,92,56,${Math.random() * 0.18})`;
        c.fillRect(Math.random() * s, Math.random() * s, 3, 3);
      }
    } else if (material === 'canvas') {
      c.strokeStyle = 'rgba(0,0,0,0.1)'; c.lineWidth = 2;
      for (let x = -s; x < s; x += 6) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + s, s); c.stroke(); }
    } else if (material === 'marble') {
      const vein = strength => [[0, 'transparent'], [0.35, 'transparent'], [0.45, `rgba(0,0,0,${strength})`], [0.5, 'transparent'], [1, 'transparent']];
      c.fillStyle = lineGradient(c, 0, 0, s, s, vein(0.2)); c.fillRect(0, 0, s, s);
      c.fillStyle = lineGradient(c, 0, s * 0.4, s, s * 0.1, vein(0.15)); c.fillRect(0, 0, s, s);
    }
  }

  function drawLighting(c, s, lighting) {
    const glow = (x, y, inner, outer, stops) => {
      const g = c.createRadialGradient(x, y, inner, x, y, outer);
      stops.forEach(([at, color]) => g.addColorStop(at, color));
      c.fillStyle = g; c.fillRect(0, 0, s, s);
    };
    if (lighting === 'spotlight') glow(s / 2, s / 2, s * 0.14, s * 0.85, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.6)']]);
    else if (lighting === 'blinds') {
      c.strokeStyle = 'rgba(0,0,0,0.12)'; c.lineWidth = s * 0.05;
      for (let y = 0; y < s * 1.3; y += s * 0.1) { c.beginPath(); c.moveTo(0, y); c.lineTo(s, y - s * 0.18); c.stroke(); }
    } else if (lighting === 'neon') {
      glow(s * 0.12, s * 0.12, 0, s * 0.75, [[0, 'rgba(236,72,153,0.55)'], [1, 'rgba(236,72,153,0)']]);
      glow(s * 0.88, s * 0.88, 0, s * 0.75, [[0, 'rgba(6,182,212,0.55)'], [1, 'rgba(6,182,212,0)']]);
    }
  }

  // The finished picture as a PNG: frame, paper, art with its movement's colors, then light.
  function renderArtwork() {
    const { frame, material, lighting } = getLook();
    const look = frameLooks[frame];
    const inner = 400, size = inner + look.width * 2;

    const art = document.createElement('canvas');
    art.width = art.height = inner;
    const artCtx = art.getContext('2d');
    artCtx.drawImage(document.getElementById('artCanvas'), 0, 0);
    if (drawSettings.movement) {
      const pixels = artCtx.getImageData(0, 0, inner, inner);
      filterPixels(pixels.data, movementFilters[drawSettings.movement]);
      artCtx.putImageData(pixels, 0, 0);
    }

    const out = document.createElement('canvas');
    out.width = out.height = size;
    const c = out.getContext('2d');
    drawFrame(c, size, look);
    c.translate(look.width, look.width);
    c.beginPath(); c.rect(0, 0, inner, inner); c.clip();
    drawMaterial(c, inner, material);
    c.drawImage(art, 0, 0);
    drawLighting(c, inner, lighting);
    return out.toDataURL('image/png');
  }

  // --- What went into the art: how many marks, and what each of the latest ones used. ---
  const RECENT_MARKS = 50;
  let artwork = { marks: 0, recent: [] };

  const colorNames = { '#ef4444': 'Red', '#f97316': 'Orange', '#facc15': 'Yellow', '#22c55e': 'Green', '#3b82f6': 'Blue', '#a855f7': 'Purple', '#1c1917': 'Black' };

  // Everything the next mark will use.
  function getMarkTags() {
    if (drawSettings.isEraser) return ['Space'];
    const mods = drawSettings.modifiers;
    const tags = [drawSettings.tool === 'Signature' ? 'Master' : drawSettings.tool];
    const known = name => state.unlockedGallery.includes(name);
    if (known('Color') && drawSettings.color) tags.push('Color', colorNames[drawSettings.color]);
    if (known('Value') && Math.abs(drawSettings.value - 128) > 10) tags.push('Value');
    if (known('Movement') && Number(mods.movementVal) > 0) tags.push('Movement');
    if (known('Proportion') && Number(mods.proportionVal) !== 30) tags.push('Proportion');
    ['Balance', 'Contrast', 'Emphasis', 'Pattern', 'Rhythm', 'Unity'].forEach(name => { if (mods[name.toLowerCase()]) tags.push(name); });
    const movement = modernMovements.find(m => movementId(m.name) === drawSettings.movement);
    if (movement) tags.push(movement.name);
    return tags;
  }

  function movementId(name) { return name.toLowerCase().replace(/[ -]/g, ''); }

  function countMark() {
    const tags = getMarkTags();
    if (!drawSettings.isEraser) {
      artwork.marks += 1;
      artwork.recent = [...artwork.recent, tags].slice(-RECENT_MARKS);
    }
    countChallengeMark(tags);
  }

  // Buyers look at the latest marks, which sit on top, and notice what's in a fifth of them.
  function artHas(tag) {
    const { recent } = artwork;
    return recent.filter(tags => tags.includes(tag)).length >= Math.max(5, recent.length * 0.2);
  }

  // The drawing is kept on this phone, so closing the game doesn't lose it.
  function saveArt() {
    try { localStorage.setItem('artsy-art-' + Play.key, JSON.stringify({ artwork, image: document.getElementById('artCanvas').toDataURL('image/png') })); } catch(e) {}
  }

  function loadArt() {
    try {
      const saved = JSON.parse(localStorage.getItem('artsy-art-' + Play.key));
      if (!saved) return;
      const img = new Image();
      img.onload = () => {
        const artCtx = document.getElementById('artCanvas').getContext('2d');
        artCtx.clearRect(0, 0, 400, 400);
        artCtx.drawImage(img, 0, 0);
        artwork = { marks: saved.artwork.marks, recent: saved.artwork.recent || [] };
        updateUI();
      };
      img.src = saved.image;
    } catch(e) {}
  }

  // --- The two buyers at the next show ---
  const LIKE_BONUS = 0.25, HATE_COST = 0.1;

  function knowsTag(tag) {
    return Object.values(colorNames).includes(tag) ? state.unlockedGallery.includes('Color') : state.unlockedGallery.includes(tag);
  }

  function getBuyers() {
    if (!state.buyers) {
      state.buyers = buyers.filter(b => b.likes.some(knowsTag)).sort(() => Math.random() - 0.5).slice(0, 2).map(b => b.name);
    }
    return state.buyers.map(name => buyers.find(b => b.name === name))
      .map(b => ({ ...b, likes: b.likes.filter(knowsTag), hates: knowsTag(b.hates) ? b.hates : null }));
  }

  // How much more or less this art starts at, such as 1.5 for two likes.
  function getTasteMultiplier() {
    return getBuyers().reduce((sum, b) => sum + b.likes.filter(artHas).length * LIKE_BONUS - (b.hates && artHas(b.hates) ? HATE_COST : 0), 1);
  }

  function likesHtml(buyer) {
    return buyer.likes.map(tag => artHas(tag) ? `<b class="text-emerald-300">✓ ${tag}</b>` : tag).join(', ');
  }

  function hatesHtml(buyer) {
    return artHas(buyer.hates) ? `<b class="text-rose-300">✗ ${buyer.hates}</b>` : buyer.hates;
  }
