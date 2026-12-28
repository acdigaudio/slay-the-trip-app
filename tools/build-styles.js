// Rebuilds the Tailwind part of each app's styles.css from the classes used in its index.html and app.js, and shared/portal.js.
// Run  npm install  once, then  npm run styles  after using a new class.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const MARK = 'after using a new class in index.html or app.js. */';
const FONTS = { chaperone: 'Plus Jakarta Sans', student: '' }; // '' means the phone's own font
const fallback = ['ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'];

Object.keys(FONTS).forEach(function (app) {
  const dir = path.join(__dirname, '..', app);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'styles-'));
  const at = function (f) { return path.join(tmp, f); };
  fs.writeFileSync(at('config.js'), 'module.exports = ' + JSON.stringify({
    content: [path.join(dir, 'index.html'), path.join(dir, 'app.js'), path.join(dir, '..', 'shared', 'portal.js')],
    theme: { extend: { fontFamily: FONTS[app] ? { sans: [FONTS[app]].concat(fallback) } : {} } }
  }));
  fs.writeFileSync(at('in.css'), '@tailwind base;@tailwind components;@tailwind utilities;');
  execFileSync(process.execPath, [require.resolve('tailwindcss/lib/cli.js'), '-c', at('config.js'), '-i', at('in.css'), '-o', at('out.css'), '--minify'], { stdio: 'inherit' });
  const css = fs.readFileSync(at('out.css'), 'utf8').replace(/^\/\*![\s\S]*?\*\//, '').trim();
  const file = path.join(dir, 'styles.css');
  const old = fs.readFileSync(file, 'utf8');
  const i = old.indexOf(MARK);
  if (i < 0) throw new Error(file + ': the marker comment is missing');
  fs.writeFileSync(file, old.slice(0, i + MARK.length) + '\n' + css + '\n');
  fs.rmSync(tmp, { recursive: true });
});
