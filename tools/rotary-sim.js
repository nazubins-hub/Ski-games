// Loads the simulation parts of rotary/index.html (trail settings, the speed physics, the body and the ideal
// line) as globals, for the Rotary checks. The game's functions read and write the globals s (the run's
// state) and mode, so a check sets globalThis.s before calling them.
//
//   require('./rotary-sim.js')();
'use strict';

const fs = require('fs');
const path = require('path');

module.exports = function loadRotary() {
  const src = fs.readFileSync(path.join(__dirname, '..', 'rotary', 'index.html'), 'utf8');
  const grab = (from, to) => {
    const a = src.indexOf(from), b = src.indexOf(to, a);
    if (a < 0 || b < 0) { console.error(`Couldn't find "${from}" … "${to}" in rotary/index.html`); process.exit(2); }
    return src.slice(a, b);
  };
  const code = [grab('const TRAIL_W', 'const WORDS'), grab('function pitchAt', '// ---------- state'),
                grab('// ---------- body', '// ---------- drawing')].join('\n')
    .replace(/^const (\w+) = /gm, 'globalThis.$1 = ').replace(/^let (\w+) = /gm, 'globalThis.$1 = ')
    .replace(/^function (\w+)/gm, 'globalThis.$1 = function');
  globalThis.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  globalThis.mode = 'run';
  globalThis.s = null;
  (0, eval)(code);   // indirect: runs as global code, many times faster than a direct eval inside a function
};
