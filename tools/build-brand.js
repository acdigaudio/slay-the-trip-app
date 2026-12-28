// Puts the suite's name, logo and Home Screen icons into each app. This is the one place to change them.
// Change a name, color or the drawing here, then run  npm run brand
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const APPS = {
  // label: under the Home Screen icon, where phones cut off names past about 12 letters.
  student: { name: 'Monumental Student', label: 'Monumental', color: '#1E40AF' },
  chaperone: { name: 'Monumental Chaperone', label: 'Monumental', color: '#6B1530' }
};
const GAMES = 'Monumental Games'; // the games as a group, in both apps. Each game keeps its own name.
const GAMES_COLOR = '#4C1D95'; // the logo at the bottom of each game's start screen
// Set aside for apps that aren't hosted here yet: survey #134E4A, dashboard #475569.

// The columns are the bus colors. The blue is lighter than the bus blue so it shows up on the blue background.
const building = function (bg) {
  return '<path d="M58.5 7H61.5V25H58.5Z" fill="#fff"/>' +
    '<path d="M61.5 7H78L74 12L78 17H61.5Z" fill="#fff"/>' +
    '<path d="M39 46C39 33 47 26 54 24H66C73 26 81 33 81 46Z" fill="#fff"/>' +
    '<path d="M55.5 24C52 30 50.5 38 50.5 46M64.5 24C68 30 69.5 38 69.5 46" fill="none" stroke="' + bg + '" stroke-width="2"/>' +
    '<rect x="35" y="48" width="50" height="7" rx="1" fill="#fff"/>' +
    '<rect x="18" y="57" width="84" height="7" rx="1.5" fill="#fff"/>' +
    '<rect x="22" y="67" width="14" height="30" rx="1.5" fill="#FACC15"/>' +
    '<rect x="42.7" y="67" width="14" height="30" rx="1.5" fill="#60A5FA"/>' +
    '<rect x="63.3" y="67" width="14" height="30" rx="1.5" fill="#F97316"/>' +
    '<rect x="84" y="67" width="14" height="30" rx="1.5" fill="#22C55E"/>' +
    '<rect x="16" y="100" width="88" height="7" rx="1.5" fill="#fff"/>';
};
const svg = function (bg, corner, scale) {
  const move = scale === 1 ? '' : ' transform="translate(60 60) scale(' + scale + ') translate(-60 -57)"';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="' + corner + '" fill="' + bg + '"/><g' + move + '>' + building(bg) + '</g></svg>';
};

// Each pattern must be found, so a changed page can't quietly keep the old name.
const swap = function (file, changes) {
  let text = fs.readFileSync(file, 'utf8');
  changes.forEach(function (c) {
    if (!c[0].test(text)) throw new Error(file + ': nothing matches ' + c[0]);
    text = text.replace(c[0], function (all, before, after) { return before + c[1] + after; });
  });
  fs.writeFileSync(file, text);
};

(async function () {
  fs.writeFileSync(path.join(__dirname, '..', 'games', 'logo.svg'), svg(GAMES_COLOR, 27, 1) + '\n');
  const browser = await chromium.launch();
  for (const app of Object.keys(APPS)) {
    const name = APPS[app].name, label = APPS[app].label, color = APPS[app].color;
    const at = function (f) { return path.join(__dirname, '..', app, f); };
    const png = async function (file, size, drawing) {
      const page = await browser.newPage({ viewport: { width: size, height: size } });
      await page.setContent('<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>' + drawing);
      await page.screenshot({ path: at(file) });
      await page.close();
    };
    swap(at('index.html'), [
      [/(<title>).*?(<\/title>)/, name],
      [/(<meta name="apple-mobile-web-app-title" content=").*?(">)/, label],
      [/(<h1 data-app-name[^>]*>).*?(<\/h1>)/, name]
    ]);
    swap(at('app.js'), [[/(const GAMES_NAME = ').*?(')/, GAMES]]);
    swap(at('manifest.webmanifest'), [
      [/("name": ").*?(")/, name],
      [/("short_name": ").*?(")/, label]
    ]);
    fs.writeFileSync(at('logo.svg'), svg(color, 27, 1) + '\n'); // shown inside the app
    // Phones round the corners themselves, so these are full squares.
    for (const size of [180, 192, 512]) await png('icon-' + size + '.png', size, svg(color, 0, 1));
    // Android can crop this one to a circle, so the building is smaller.
    await png('icon-maskable-512.png', 512, svg(color, 0, 0.74));
  }
  await browser.close();
})();
