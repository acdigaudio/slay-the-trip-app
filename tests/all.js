/*
 * Runs the full tests for GitHub, a few at a time. This repo's logs are public and the server code
 * isn't, so only the names of the checks are shown. Run one file by itself to see more.
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const waiting = fs.readdirSync(__dirname).filter(function (f) { return f.endsWith('.test.js'); });
let failed = 0;

function next() {
  const file = waiting.shift();
  if (!file) return Promise.resolve();
  return new Promise(function (done) {
    let out = '';
    const run = spawn(process.execPath, [path.join(__dirname, file)]);
    const timer = setTimeout(function () { run.kill(); }, 10 * 60000);
    run.stdout.on('data', function (d) { out += d; });
    run.stderr.resume(); // could show server code
    run.on('close', function (code) {
      clearTimeout(timer);
      const bad = out.split('\n').filter(function (l) { return l.startsWith('FAIL '); });
      const passed = out.split('\n').filter(function (l) { return l.startsWith('ok '); }).length;
      console.log(file + ': ' + (code === 0 ? passed + ' checks passed' : bad.length ? bad.length + ' FAILED' : 'STOPPED after ' + passed + ' checks'));
      bad.forEach(function (l) { console.log('  ' + l.replace(/ [\[{"].*$/, '')); }); // what follows the name can be data
      if (code !== 0) failed++;
      done();
    });
  }).then(next);
}

Promise.all([next(), next(), next()]).then(function () { process.exit(failed ? 1 : 0); });
