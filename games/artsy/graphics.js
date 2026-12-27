  const MAX_PARTICLES = 150; const MAX_TEXTS = 50; let isAnimating = false;

  class Particle {
    constructor() { this.active = false; }
    init(x, y, color, type = 'burst') {
      this.type = type;
      this.x = x; this.y = y; this.size = Math.random() * 6 + 4;
      this.color = color; this.alpha = 1; 
      this.rotation = Math.random() * Math.PI * 2; this.active = true;

      if (type === 'drop') {
          this.speedX = (Math.random() - 0.5) * 1.5;
          this.speedY = Math.random() * 1.5 + 0.5;
          this.decay = Math.random() * 0.03 + 0.015;
          this.size = Math.random() * 3 + 2; 
      } else {
          this.speedX = (Math.random() - 0.5) * 8; 
          this.speedY = (Math.random() - 0.5) * 8 - 2; 
          this.decay = Math.random() * 0.015 + 0.01;
      }
    }
    update() { if (!this.active) return; this.x += this.speedX; this.y += this.speedY; this.alpha -= this.decay; if (this.alpha <= 0) this.active = false; }
    draw(context) {
      if (!this.active) return;
      context.save(); context.globalAlpha = Math.max(0, this.alpha); context.fillStyle = this.color;
      context.translate(this.x, this.y); context.rotate(this.rotation);
      
      if (this.type === 'drop') {
          context.beginPath();
          context.moveTo(0, -this.size); context.lineTo(this.size/3, -this.size/3);
          context.lineTo(this.size, 0); context.lineTo(this.size/3, this.size/3);
          context.lineTo(0, this.size); context.lineTo(-this.size/3, this.size/3);
          context.lineTo(-this.size, 0); context.lineTo(-this.size/3, -this.size/3);
          context.closePath(); context.fill();
      } else {
          context.beginPath(); context.arc(0, 0, this.size, 0, Math.PI * 2); 
          const offset1 = this.size * 1.2; const offset2 = this.size * 0.8;
          context.moveTo(0, 0); context.arc(this.speedX > 0 ? offset1 : -offset1, -offset2, this.size * 0.4, 0, Math.PI * 2);
          context.moveTo(0, 0); context.arc(-offset2, this.speedY > 0 ? offset1 : -offset1, this.size * 0.3, 0, Math.PI * 2);
          context.moveTo(0, 0); context.arc(offset1, offset1, this.size * 0.5, 0, Math.PI * 2);
          context.fill(); 
      }
      context.restore();
    }
  }

  class FloatingText {
    constructor() { this.active = false; }
    init(x, y, text, color) {
      this.x = x + (Math.random() - 0.5) * 20; this.y = y - 20; this.text = text;
      this.color = color; this.alpha = 1; this.speedY = -1.5 - Math.random(); this.active = true;
    }
    update() { if (!this.active) return; this.y += this.speedY; this.alpha -= 0.025; if (this.alpha <= 0) this.active = false; }
    draw(context) {
      if (!this.active) return;
      context.save(); context.globalAlpha = Math.max(0, this.alpha);
      context.fillStyle = this.color; context.font = '900 28px sans-serif'; context.textAlign = 'center';
      context.shadowColor = 'rgba(0,0,0,0.1)'; context.shadowBlur = 4; context.shadowOffsetY = 2;
      context.fillText(this.text, this.x, this.y); context.restore();
    }
  }

  const particlePool = Array.from({ length: MAX_PARTICLES }, () => new Particle());
  const textPool = Array.from({ length: MAX_TEXTS }, () => new FloatingText());
  let pIndex = 0; let tIndex = 0;

  function resizeCanvas() { canvas.width = window.innerWidth; canvas.height = window.innerHeight; }
  window.addEventListener('resize', resizeCanvas); resizeCanvas();

  function createBurst(x, y, overrideColor = null) {
    const activeConfig = getTierConfig(); const color = overrideColor || activeConfig[state.currentTier].particle;
    for (let i = 0; i < 15; i++) { particlePool[pIndex].init(x, y, color); pIndex = (pIndex + 1) % MAX_PARTICLES; }
    triggerAnimation();
  }
  function spawnText(x, y, text, color) { textPool[tIndex].init(x, y, text, color); tIndex = (tIndex + 1) % MAX_TEXTS; triggerAnimation(); }

  function animate() {
    let keepAnimating = false; ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < MAX_PARTICLES; i++) if (particlePool[i].active) { particlePool[i].update(); particlePool[i].draw(ctx); keepAnimating = true; }
    for (let i = 0; i < MAX_TEXTS; i++) if (textPool[i].active) { textPool[i].update(); textPool[i].draw(ctx); keepAnimating = true; }
    if (keepAnimating) requestAnimationFrame(animate); else isAnimating = false; 
  }
  function triggerAnimation() { if (!isAnimating) { isAnimating = true; requestAnimationFrame(animate); } }
