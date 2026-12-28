  // Every title is "The <first> <second> of <third>". The script only saves art with these words,
  // so a change here must also be made in ArtsyIdler/Code.js in the slay-the-trip repo.
  const TITLE_WORDS = {
      madLibAdj: ["Melancholy", "Symmetrical", "Monochromatic", "Radiant", "Existential", "Squiggly", "Curious", "Chaotic", "Serene", "Luminous", "Pretentious", "Silly", "Sad", "Hilarious", "Shiny", "Serious", "Stressed", "Dreamy"],
      madLibArt: ["Composition", "Juxtaposition", "Rhythm", "Doodle", "Illusion", "Masterpiece", "Sketch", "Tapestry", "Study", "Vision", "Splat", "Epiphany", "Iteration", "Dream", "Dance", "Chance"],
      madLibNoun: ["Homework", "Macaroni", "Pigeons", "Unpaid Bills", "Glitter", "Loud Noises", "Life", "Dogs", "Taxes", "Toast", "Dread", "Dreams", "Contrast", "Solitude", "Greed", "Horses", "Love"]
  };

  const newState = () => ({
    points: 0,
    stageEarned: 0,        // points earned this stage, spent or not: this sets the level
    quizCorrect: 0,
    challenge: { concept: '', marks: 0, done: false },
    perks: { tap: 0, idle: 0, spark: 0 }, // how many times each was picked at graduation
    introPending: false,   // the stage's opening screen hasn't been closed yet. The first stage has none: the game's start screen is enough.
    buyers: null,          // names of the two buyers at the next show, picked when it opens
    currentTier: 0,
    prestigeMultiplier: 1.0,
    prestigeCount: 0, 
    totalClicks: 0,
    sparksCaught: 0,
    lifetimePoints: 0,
    unlockedMilestones: [],
    unlockedGallery: [],
    abilityLevels: {},     
    exhibition: { material: 'default', lighting: 'none', frameOverride: null }
  });
  let state = newState();

  let activeBuffs = {
    clickFrenzy: { active: false, timer: 0, mult: 7 },
    newTool: { ready: false, timer: 0, mult: 3, seconds: 20 } // ready on an unlock, starts at the next tap
  };
  
  // UI Global State 
  let drawSettings = {
      tool: 'Dot',
      shape: 'circle',
      form: 'cube',
      texture: 'sponge',
      color: null,
      value: 128,
      isEraser: false,
      modifiers: {
          balance: false,       
          contrast: false,      
          emphasis: false,      
          emphasisVal: 0.5,     
          movement: false,      
          movementVal: 45,      
          pattern: false,       
          proportion: false,    
          proportionVal: 30,    
          rhythm: false,        
          unity: false          
      },
      movement: null 
  };
  const newDrawSettings = JSON.stringify(drawSettings);
  
  let isDrawing = false;

  const coreAbilities = [
    { id: 't_finger', name: 'Finger Paints', type: 'tap', baseCost: 15, baseEffect: 1, desc: 'Basic, messy, but super fun and effective.', hideAtPrestige: 1 },
    { id: 't_brush', name: 'Drawing Pencil', type: 'tap', baseCost: 1000, baseEffect: 12, desc: 'Allows for more precision and better mark-making.', hideAtPrestige: 2 },
    { id: 't_stylus', name: 'Novice Brushes', type: 'tap', baseCost: 35000, baseEffect: 200, desc: 'Decent tools for the budding middle-school artist.', hideAtPrestige: 3 },
    { id: 't_quality', name: 'Quality Brushes', type: 'tap', baseCost: 2500000, baseEffect: 5000, desc: 'Professional bristles hold more pigment for smoother strokes.', hideAtPrestige: 4, req: 'Balance' },
    { id: 't_studio', name: 'Studio Time', type: 'tap', baseCost: 300000000, baseEffect: 600000, desc: 'Spend time honing your skills.', req: 'Impressionism' },
    { id: 't_master', name: 'Master Your Craft', type: 'tap', baseCost: 20000000000, baseEffect: 40000000, desc: 'Refine your lifelong signature mark.', req: 'Emerging Artist' },
    { id: 't_art', name: 'ART!', type: 'tap', baseCost: 3000000000000, baseEffect: 1200000000, desc: 'Awe the world with visual expression!', req: 'Master' },
    { id: 't_critique', name: 'Art Class Critique', type: 'tap', baseCost: 5000000, baseEffect: 0, isSynergy: true, req: 'Texture', desc: 'Adds 1% of your Idle power to Tap.' },
    
    { id: 'i_museum', name: 'Museum Visit', type: 'idle', baseCost: 50, baseEffect: 1, desc: 'Walking the halls for passive inspiration.', hideAtPrestige: 1 },
    { id: 'i_assist', name: 'Listen to Jazz', type: 'idle', baseCost: 3000, baseEffect: 15, desc: 'Put on some tunes and let the creativity flow.', hideAtPrestige: 2 },
    { id: 'i_team', name: 'Watch Art TikToks', type: 'idle', baseCost: 125000, baseEffect: 250, desc: 'Scrolling through process videos for ideas.', hideAtPrestige: 3 },
    { id: 'i_film', name: 'Watch Art Film', type: 'idle', baseCost: 8000000, baseEffect: 6000, desc: 'Analyzing cinematography to grasp composition.', hideAtPrestige: 4, req: 'Balance' },
    { id: 'i_lecture', name: 'Attend Lecture', type: 'idle', baseCost: 800000000, baseEffect: 700000, desc: 'Sit through a lecture on art history.', req: 'Impressionism' },
    { id: 'i_exhibit', name: 'Exhibit Art', type: 'idle', baseCost: 60000000000, baseEffect: 60000000, desc: 'Hang your works inside curated galleries.', req: 'Gallery Exhibitor' },
    { id: 'i_art', name: 'Think about ART!', type: 'idle', baseCost: 5000000000000, baseEffect: 1500000000, desc: 'Ponder the mysteries of the universe...', req: 'Master' },
    { id: 'i_essay', name: 'Art Research Essay', type: 'idle', baseCost: 5000000, baseEffect: 0, isSynergy: true, req: 'Texture', desc: 'Adds 1% of your Tap power to Idle.' }
  ];

  function countLearned(concepts) { return concepts.filter(c => state.unlockedGallery.includes(c.name)).length; }

  // tap and idle are how much a trophy multiplies each kind of points.
  const gameMilestones = [
    { id: 'm1', name: 'First Strokes', desc: 'Tap the canvas 100 times.', req: () => state.totalClicks >= 100, tap: 1.2, rewardDesc: 'Tap Power x1.2', icon: 'ph-hand-tap' },
    { id: 'm2', name: 'Spark Catcher', desc: 'Catch 3 Inspiration Sparks.', req: () => state.sparksCaught >= 3, rewardDesc: 'Sparks last 5s longer', icon: 'ph-sparkle' },
    { id: 'm3', name: 'Getting the Hang of It', desc: 'Tap the canvas 1,000 times.', req: () => state.totalClicks >= 1000, tap: 1.5, rewardDesc: 'Tap Power x1.5', icon: 'ph-hand-fist' },
    { id: 'm4', name: 'Apprentice', desc: 'Reach 10,000 lifetime points.', req: () => state.lifetimePoints >= 10000, idle: 1.25, rewardDesc: 'Idle Flow x1.25', icon: 'ph-palette' },
    { id: 'm5', name: 'Spark Hunter', desc: 'Catch 15 Inspiration Sparks.', req: () => state.sparksCaught >= 15, idle: 1.5, rewardDesc: 'Idle Flow x1.5', icon: 'ph-lightning' },
    { id: 'm6', name: 'Masterpiece', desc: 'Reach 1,000,000 lifetime points.', req: () => state.lifetimePoints >= 1000000, tap: 2, rewardDesc: 'Tap Power x2.0', icon: 'ph-star' },
    { 
      id: 'm7', name: 'Promotion Ceremony!', desc: "Moving up to high school!", req: () => state.prestigeCount >= 1, 
      rewardDesc: () => `<div class="text-[10px] font-black text-emerald-600">Finger Paints &<br>Museum Visits<br>locked in</div>`, icon: 'ph-graduation-cap' 
    },
    { id: 'm11', name: 'Design Student', desc: 'Learn 4 Principles of Design.', req: () => countLearned(designPrinciples) >= 4, idle: 1.25, rewardDesc: 'Idle Flow x1.25', icon: 'ph-compass-tool' },
    { id: 'm12', name: 'Dedicated Artist', desc: 'Tap the canvas 3,000 times.', req: () => state.totalClicks >= 3000, tap: 1.25, rewardDesc: 'Tap Power x1.25', icon: 'ph-hand-tap' },
    { id: 'm13', name: 'Principled', desc: 'Learn all 8 Principles of Design.', req: () => countLearned(designPrinciples) >= 8, tap: 1.5, rewardDesc: 'Tap Power x1.5', icon: 'ph-star' },
    { 
      id: 'm8', name: 'Graduated!', desc: "Graduated from High School!", req: () => state.prestigeCount >= 2, 
      rewardDesc: () => `<div class="text-[10px] font-black text-emerald-600">Pencil & Jazz<br>locked in</div>`, icon: 'ph-graduation-cap' 
    },
    { id: 'm14', name: 'Art Historian', desc: 'Answer 10 Inspiration Checks correctly.', req: () => state.quizCorrect >= 10, idle: 1.25, rewardDesc: 'Idle Flow x1.25', icon: 'ph-book-open' },
    { id: 'm15', name: 'Movement Maker', desc: 'Learn 3 Artistic Movements.', req: () => countLearned(modernMovements) >= 3, tap: 1.25, rewardDesc: 'Tap Power x1.25', icon: 'ph-paint-brush' },
    { id: 'm16', name: 'Museum Ready', desc: 'Learn all 6 Artistic Movements.', req: () => countLearned(modernMovements) >= 6, idle: 1.5, rewardDesc: 'Idle Flow x1.5', icon: 'ph-bank' },
    { 
      id: 'm9', name: 'Art School Grad!', desc: "Graduated Art School!", req: () => state.prestigeCount >= 3, 
      rewardDesc: () => `<div class="text-[10px] font-black text-emerald-600">Brushes & TikToks<br>locked in</div>`, icon: 'ph-graduation-cap' 
    },
    { id: 'm17', name: 'Gallery Debut', desc: 'Become a Gallery Exhibitor.', req: () => state.unlockedGallery.includes('Gallery Exhibitor'), idle: 1.5, rewardDesc: 'Idle Flow x1.5', icon: 'ph-image' },
    { id: 'm18', name: 'Household Name', desc: 'Become a Visionary.', req: () => state.unlockedGallery.includes('Visionary'), tap: 1.5, rewardDesc: 'Tap Power x1.5', icon: 'ph-crown' },
    { 
      id: 'm10', name: 'Master of ART', desc: "You have ascended to true mastery.", req: () => state.prestigeCount >= 4, 
      rewardDesc: () => `<div class="text-[10px] font-black text-emerald-600">Endless Creator</div>`, icon: 'ph-palette' 
    }
  ];

  // min is how many points to earn in the stage before learning each one.
  const elementsOfArt = [
    { name: 'Dot', desc: 'A point in space. The most basic building block of all art.', unlock: 'your first drawing tool', min: 0, particle: '#292524', barGrad: 'from-stone-600 to-stone-900', interact: null }, 
    { name: 'Line', desc: 'A path created by a moving point.', unlock: 'a new drawing tool', min: 250, particle: '#292524', barGrad: 'from-stone-600 to-stone-900', interact: null },
    { name: 'Shape', desc: 'A two-dimensional enclosed area.', unlock: 'circles and more', min: 2500, particle: '#292524', barGrad: 'from-stone-600 to-stone-900', interact: null }, 
    { name: 'Value', desc: 'The lightness or darkness of a color.', unlock: 'a light and dark slider', min: 15000, particle: '#78716c', barGrad: 'from-stone-400 to-stone-700', interact: null },
    { name: 'Color', desc: 'Produced when light strikes an object.', unlock: 'paint colors', min: 100000, particle: '#8b5cf6', barGrad: 'from-pink-500 to-violet-500', interact: null },
    { name: 'Form', desc: 'A three-dimensional object with volume and thickness.', unlock: '3D shapes', min: 500000, particle: '#15803d', barGrad: 'from-emerald-500 to-emerald-700', interact: null },
    { name: 'Texture', desc: 'The perceived surface quality.', unlock: 'textured brushes', min: 2500000, particle: '#b45309', barGrad: 'from-amber-600 to-orange-700', interact: null },
    { name: 'Space', desc: 'How one uses the canvas. Also the area between objects.', unlock: 'an eraser', min: 10000000, particle: '#0284c7', barGrad: 'from-sky-400 to-indigo-500', interact: null }
  ];

  const designPrinciples = [
    { name: 'Balance', desc: 'The distribution of visual weight.', unlock: 'mirrored strokes', min: 0, particle: '#0ea5e9', barGrad: 'from-sky-400 to-sky-600', interact: (ctx, x, y) => { ctx.strokeStyle='#0ea5e9'; ctx.lineWidth=3; ctx.beginPath(); ctx.arc(x, y, 20, 0, 2*Math.PI); ctx.stroke(); ctx.beginPath(); ctx.arc(400 - x, y, 20, 0, 2*Math.PI); ctx.stroke(); } },
    { name: 'Contrast', desc: 'The arrangement of opposite elements.', unlock: 'opposite colors', min: 50000000, particle: '#ec4899', barGrad: 'from-pink-400 to-pink-600', interact: (ctx, x, y) => { ctx.fillStyle='#1c1917'; ctx.fillRect(x-25, y-25, 25, 50); ctx.fillStyle='#f5f5f4'; ctx.fillRect(x, y-25, 25, 50); ctx.strokeStyle='#ec4899'; ctx.lineWidth=2; ctx.strokeRect(x-25, y-25, 50, 50); } },
    { name: 'Emphasis', desc: 'Creating a focal point, pulling attention.', unlock: 'bold outlines', min: 180000000, particle: '#ea580c', barGrad: 'from-orange-400 to-orange-600', interact: (ctx, x, y) => { ctx.fillStyle='rgba(234,88,12,0.15)'; ctx.beginPath(); ctx.arc(x, y, 40, 0, 2*Math.PI); ctx.fill(); ctx.fillStyle='#ea580c'; ctx.beginPath(); ctx.arc(x, y, 12, 0, 2*Math.PI); ctx.fill(); } },
    { name: 'Movement', desc: 'The path the viewer’s eye takes through the artwork.', unlock: 'an angle slider', min: 400000000, particle: '#8b5cf6', barGrad: 'from-violet-400 to-violet-600', interact: (ctx, x, y) => { ctx.strokeStyle='#8b5cf6'; ctx.lineWidth=4; ctx.lineCap='round'; ctx.beginPath(); ctx.moveTo(x-30, y+15); ctx.bezierCurveTo(x-10, y-20, x+10, y+20, x+30, y-15); ctx.stroke(); } },
    { name: 'Pattern', desc: 'The repetition of an Art Element.', unlock: 'a stamp grid', min: 700000000, particle: '#10b981', barGrad: 'from-emerald-400 to-emerald-600', interact: (ctx, x, y) => { ctx.strokeStyle='#10b981'; ctx.lineWidth=2; for(let i=-1; i<=1; i++){ for(let j=-1; j<=1; j++){ ctx.strokeRect(x + i*20 - 6, y + j*20 - 6, 12, 12); } } } },
    { name: 'Proportion', desc: 'The relationship of size between objects.', unlock: 'a size slider', min: 1200000000, particle: '#f59e0b', barGrad: 'from-amber-400 to-amber-600', interact: (ctx, x, y) => { ctx.fillStyle='rgba(245,158,11,0.2)'; ctx.fillRect(x-30, y-30, 20, 20); ctx.fillStyle='rgba(245,158,11,0.6)'; ctx.fillRect(x, y, 40, 40); ctx.strokeStyle='#f59e0b'; ctx.lineWidth=1.5; ctx.strokeRect(x-30, y-30, 20, 20); ctx.strokeRect(x, y, 40, 40); } },
    { name: 'Rhythm', desc: 'A visual beat or movement.', unlock: 'wavy strokes', min: 1800000000, particle: '#ef4444', barGrad: 'from-red-400 to-red-600', interact: (ctx, x, y) => { ctx.fillStyle='#ef4444'; for(let i=0; i<4; i++) { ctx.fillRect(x + (i*15) - 25, y + Math.sin(i)*15, 6, 25); } } },
    { name: 'Unity', desc: 'When an artwork has a harmonious cohesive whole.', unlock: 'eight-way strokes', min: 2400000000, particle: '#3b82f6', barGrad: 'from-blue-400 to-blue-600', interact: (ctx, x, y) => { ctx.fillStyle='rgba(59,130,246,0.1)'; ctx.beginPath(); ctx.arc(x, y, 45, 0, 2*Math.PI); ctx.fill(); ctx.strokeStyle='#3b82f6'; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(x-12, y, 20, 0, 2*Math.PI); ctx.stroke(); ctx.beginPath(); ctx.arc(x+12, y, 20, 0, 2*Math.PI); ctx.stroke(); } }
  ];

  const modernMovements = [
    { name: 'Impressionism', desc: 'Capturing fleeting effects of light.', unlock: 'dabs of light', min: 0, particle: '#3b82f6', barGrad: 'from-blue-400 to-indigo-400', interact: (ctx, x, y) => { const colors = ['rgba(59,130,246,0.65)', 'rgba(245,158,11,0.65)', 'rgba(239,68,68,0.65)', 'rgba(16,185,129,0.65)']; ctx.save(); ctx.lineCap = 'round'; for(let i=0; i<12; i++){ ctx.beginPath(); ctx.strokeStyle = colors[Math.floor(Math.random()*colors.length)]; ctx.lineWidth = Math.random()*5+4; let ox = x + (Math.random()*30-15); let oy = y + (Math.random()*30-15); ctx.moveTo(ox, oy); ctx.lineTo(ox + (Math.random()*12-6), oy + (Math.random()*14-3)); ctx.stroke(); } ctx.restore(); } },
    { name: 'Expressionism', desc: 'Distorting reality radically, focusing on emotions.', unlock: 'wild strokes', min: 110000000000, particle: '#b91c1c', barGrad: 'from-red-600 to-orange-600', interact: (ctx, x, y) => { ctx.save(); ctx.beginPath(); ctx.strokeStyle = '#b91c1c'; ctx.lineWidth = Math.random()*8+4; ctx.moveTo(x-20, y+(Math.random()*20-10)); ctx.lineTo(x+20, y+(Math.random()*20-10)); ctx.lineTo(x+(Math.random()*20-10), y+30); ctx.stroke(); ctx.restore(); } },
    { name: 'Cubism', desc: 'Deconstructing objects into geometric fragments.', unlock: 'broken-up shapes', min: 320000000000, particle: '#78350f', barGrad: 'from-amber-800 to-stone-600', interact: (ctx, x, y) => { const tones = ['rgba(120,53,15,0.4)', 'rgba(115,115,115,0.4)', 'rgba(163,163,163,0.3)']; for(let i=0; i<3; i++) { ctx.fillStyle = tones[i]; ctx.beginPath(); ctx.moveTo(x + Math.random()*40-20, y + Math.random()*40-20); ctx.lineTo(x + Math.random()*40-20, y + Math.random()*40-20); ctx.lineTo(x + Math.random()*40-20, y + Math.random()*40-20); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#262626'; ctx.lineWidth = 1; ctx.stroke(); } } },
    { name: 'Surrealism', desc: 'Unlocking imagery from dreams and the subconscience.', unlock: 'dreamy glows', min: 700000000000, particle: '#a855f7', barGrad: 'from-purple-500 to-pink-500', interact: (ctx, x, y) => { ctx.save(); ctx.fillStyle = 'rgba(168,85,247,0.3)'; ctx.beginPath(); ctx.bezierCurveTo(x-25, y-10, x+25, y-40, x+40, y+15); ctx.bezierCurveTo(x+10, y+35, x-30, y+25, x-25, y-10); ctx.fill(); ctx.strokeStyle = '#6b21a8'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.fillStyle = '#6b21a8'; ctx.beginPath(); ctx.arc(x, y, 2, 0, 2*Math.PI); ctx.fill(); ctx.restore(); } },
    { name: 'Pop Art', desc: 'Inspired by commercial culture.', unlock: 'comic book colors', min: 1200000000000, particle: '#f43f5e', barGrad: 'from-rose-500 to-yellow-400', interact: (ctx, x, y) => { ctx.save(); ctx.fillStyle = '#f43f5e'; ctx.fillRect(x-20, y-20, 40, 40); ctx.fillStyle = '#3b82f6'; for(let r=-15; r<=15; r+=8) { for(let c=-15; c<=15; c+=8) { ctx.beginPath(); ctx.arc(x+r, y+c, 2, 0, 2*Math.PI); ctx.fill(); } } ctx.restore(); } },
    { name: 'Post-Modernism', desc: 'Challenging traditional art through irony & satire.', unlock: 'wild colors', min: 1800000000000, particle: '#06b6d4', barGrad: 'from-cyan-500 to-violet-500', interact: (ctx, x, y) => { ctx.fillStyle = 'rgba(6,182,212,0.2)'; ctx.fillRect(x-30, y-15, 60, 30); ctx.strokeStyle = '#06b6d4'; ctx.lineWidth = 2; ctx.strokeRect(x-30, y-15, 60, 30); ctx.fillStyle = '#1e1b4b'; ctx.font = '10px monospace'; ctx.fillText("ART?", x-12, y+4); } }
  ];

  const professionalArtist = [
    { name: 'Apprentice', desc: 'Unlocks Watercolor Paper material.', unlock: 'watercolor paper', practice: 'Impressionism', min: 0, particle: '#a8a29e', barGrad: 'from-stone-500 to-stone-400', interact: (ctx, x, y) => { ctx.beginPath(); ctx.arc(x,y,10,0,2*Math.PI); ctx.fillStyle='#d6d3d1'; ctx.fill(); } },
    { name: 'Studio Assistant', desc: 'Unlocks Woven Canvas material.', unlock: 'woven canvas', practice: 'Cubism', min: 500000000000, particle: '#78716c', barGrad: 'from-stone-600 to-stone-500', interact: (ctx, x, y) => { ctx.fillStyle='#a8a29e'; ctx.fillRect(x-15, y-15, 30, 30); } },
    { name: 'Emerging Artist', desc: 'Unlocks Smooth Marble material.', unlock: 'marble', practice: 'Unity', min: 1100000000000, particle: '#d97706', barGrad: 'from-amber-600 to-yellow-500', interact: (ctx, x, y) => { ctx.strokeStyle='#d97706'; ctx.lineWidth=4; ctx.strokeRect(x-20, y-20, 40, 40); } },
    { name: 'Gallery Exhibitor', desc: 'Unlocks Gallery Spotlight illumination.', unlock: 'a spotlight', practice: 'Surrealism', min: 40000000000000, particle: '#10b981', barGrad: 'from-emerald-500 to-emerald-400', interact: (ctx, x, y) => { ctx.beginPath(); ctx.moveTo(x, y-20); ctx.lineTo(x+20, y+10); ctx.lineTo(x-20, y+10); ctx.closePath(); ctx.fillStyle='#34d399'; ctx.fill(); } },
    { name: 'Up & Coming', desc: 'Unlocks Window Blinds shadow effects.', unlock: 'shadows', practice: 'Pop Art', min: 120000000000000, particle: '#0ea5e9', barGrad: 'from-sky-500 to-sky-400', interact: (ctx, x, y) => { ctx.beginPath(); ctx.moveTo(x-20,y-20); ctx.lineTo(x+20,y+20); ctx.moveTo(x+20,y-20); ctx.lineTo(x-20,y+20); ctx.strokeStyle='#38bdf8'; ctx.lineWidth=6; ctx.stroke(); } },
    { name: 'Established Artist', desc: 'Unlocks Glowing Neon Backlight.', unlock: 'neon', practice: 'Rhythm', min: 220000000000000, particle: '#8b5cf6', barGrad: 'from-violet-500 to-violet-400', interact: (ctx, x, y) => { ctx.beginPath(); ctx.arc(x,y,15,0,Math.PI); ctx.fillStyle='#a78bfa'; ctx.fill(); } },
    { name: 'Visionary', desc: 'Unlocks Premium Gallery Frames.', unlock: 'premium frames', practice: 'Expressionism', min: 310000000000000, particle: '#ec4899', barGrad: 'from-pink-500 to-pink-400', interact: (ctx, x, y) => { ctx.beginPath(); ctx.arc(x,y,25,0,2*Math.PI); ctx.strokeStyle='#f472b6'; ctx.lineWidth=3; ctx.stroke(); ctx.beginPath(); ctx.arc(x,y,10,0,2*Math.PI); ctx.fillStyle='#fb7185'; ctx.fill(); } },
    { name: 'Master', desc: 'Unlocks the Golden Signature Pen.', unlock: 'the Golden Pen', min: 430000000000000, particle: '#fbbf24', barGrad: 'from-yellow-400 to-amber-400', interact: (ctx, x, y) => { ctx.beginPath(); for(let i=0;i<5;i++){ ctx.lineTo(x + 20*Math.cos(18+i*72*Math.PI/180), y - 20*Math.sin(18+i*72*Math.PI/180)); ctx.lineTo(x + 8*Math.cos(54+i*72*Math.PI/180), y - 8*Math.sin(54+i*72*Math.PI/180)); } ctx.closePath(); ctx.fillStyle='#fef08a'; ctx.fill(); ctx.strokeStyle='#f59e0b'; ctx.lineWidth=2; ctx.stroke(); } }
  ];

  // Picked at graduation. Each pick multiplies by 1.5, and they add up over the stages.
  const graduationPerks = [
    { id: 'tap', icon: '💪', name: 'Strong Hands', desc: 'Taps x1.5' },
    { id: 'idle', icon: '💤', name: 'Daydreamer', desc: 'Idle x1.5' },
    { id: 'spark', icon: '⚡', name: 'Lucky Sparks', desc: 'Sparks x1.5 as often' }
  ];

  // Likes and hates are names of concepts or paint colors. Nobody hates what another buyer likes.
  // Buyers only bring up what the player has learned.
  const buyers = [
    { icon: '🧐', name: 'Sir Scribbles', likes: ['Blue', 'Rhythm'], hates: 'Pop Art', color: 'text-indigo-300' },
    { icon: '💅', name: 'Countess Canvas', likes: ['Contrast', 'Red'], hates: 'Balance', color: 'text-purple-300' },
    { icon: '🎨', name: 'Baron Von Brush', likes: ['Texture', 'Impressionism'], hates: 'Black', color: 'text-amber-300' },
    { icon: '🤑', name: 'Duke of Doodles', likes: ['Line', 'Yellow'], hates: 'Form', color: 'text-emerald-300' },
    { icon: '🎩', name: 'Professor Pastel', likes: ['Unity', 'Purple'], hates: 'Expressionism', color: 'text-sky-300' },
    { icon: '😎', name: 'Miss Modern', likes: ['Cubism', 'Pattern'], hates: 'Green', color: 'text-pink-300' }
  ];

  const masterOfArt = [
    { name: 'True Master', desc: 'Endless creativity!', min: 0, particle: '#f4f4f5', barGrad: 'from-slate-400 to-slate-200', interact: null }
  ];

  // Each stage tells one bit of story, teaches its concepts and ends with a show where the art is sold.
  // goal is how many points to earn before the show opens.
  const stages = [
    { name: 'K-8', show: 'K-8 Art Fair', goal: 25000000, concepts: elementsOfArt, story: 'Every artist starts with one dot. Tap the paper and see what happens.' },
    { name: 'High School', show: 'High School Art Show', goal: 3800000000, concepts: designPrinciples, story: 'You made it to high school. Time to learn how art fits together.' },
    { name: 'Art School', show: 'Art School Gallery Night', goal: 2400000000000, concepts: modernMovements, story: 'Famous artists broke the rules here. Try out their styles and find your own.' },
    { name: 'Professional Artist', show: 'Big City Gallery Opening', goal: 3000000000000000, concepts: professionalArtist, story: 'Art is your job now. Collectors are starting to learn your name.' },
    { name: 'Master of Art', show: 'Auction House', goal: Infinity, concepts: masterOfArt, story: 'The big auction house wants everything you make. Sell as many pieces as you like and go for a high score.' }
  ];

  const allConcepts = [...elementsOfArt, ...designPrinciples, ...modernMovements, ...professionalArtist];
