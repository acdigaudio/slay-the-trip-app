// Rebuilds games/artsy/built.css: the Tailwind classes and icons Artsy Idler uses.
// They're built in so the game never loads code from another website, and works with no signal.
// Run  npm install  once, then  npm run styles:artsy  after using a new class or icon in the game.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const OUT = 'built.css';
const dir = path.join(__dirname, '..', 'games', 'artsy');
const pages = fs.readdirSync(dir).filter(function (f) { return /\.(html|js)$/.test(f); }).map(function (f) { return path.join(dir, f); });
const source = pages.map(function (f) { return fs.readFileSync(f, 'utf8'); }).join('\n');

// ---- Tailwind
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'styles-'));
const at = function (f) { return path.join(tmp, f); };
fs.writeFileSync(at('config.js'), 'module.exports = ' + JSON.stringify({ content: pages }));
fs.writeFileSync(at('in.css'), '@tailwind base;@tailwind components;@tailwind utilities;');
execFileSync(process.execPath, [require.resolve('tailwindcss/lib/cli.js'), '-c', at('config.js'), '-i', at('in.css'), '-o', at('out.css'), '--minify'], { stdio: 'inherit' });
const tailwind = fs.readFileSync(at('out.css'), 'utf8').replace(/^\/\*![\s\S]*?\*\//, '').trim();
fs.rmSync(tmp, { recursive: true });

// ---- Phosphor icons: written as  class="ph-bold ph-x" , or  icon: 'ph-star'  for a trophy, which can be filled or outlined
const used = new Set();
for (const m of source.matchAll(/\bph-(bold|fill) ph-([a-z0-9-]+)/g)) used.add(m[1] + ' ' + m[2]);
for (const m of source.matchAll(/icon: 'ph-([a-z0-9-]+)'/g)) { used.add('fill ' + m[1]); used.add('regular ' + m[1]); }
const assets = path.join(__dirname, '..', 'node_modules', '@phosphor-icons', 'core', 'assets');
const icons = Array.from(used).sort().map(function (u) {
  const [weight, name] = u.split(' ');
  const svg = fs.readFileSync(path.join(assets, weight, name + (weight === 'regular' ? '' : '-' + weight) + '.svg'), 'utf8').trim();
  return '.ph' + (weight === 'regular' ? '' : '-' + weight) + '.ph-' + name + '{--icon:url("data:image/svg+xml,' +
    svg.replace(/"/g, "'").replace(/[%#<>]/g, encodeURIComponent) + '")}';
}).join('\n');
const icon = '.ph,.ph-bold,.ph-fill{display:inline-block;line-height:1}\n' +
  '.ph::before,.ph-bold::before,.ph-fill::before{content:"";display:block;width:1em;height:1em;background:currentColor;' +
  '-webkit-mask:var(--icon) center/contain no-repeat;mask:var(--icon) center/contain no-repeat}';

fs.writeFileSync(path.join(dir, OUT), '/* Made by tools/build-artsy-styles.js. Don\'t edit it by hand:\n' +
  '   run  npm run styles:artsy  after using a new class or icon. Icons: Phosphor, MIT License. */\n' + icon + '\n' + icons + '\n' + tailwind + '\n');
console.log(used.size + ' icons, ' + Math.round(fs.statSync(path.join(dir, OUT)).size / 1024) + ' KB');
