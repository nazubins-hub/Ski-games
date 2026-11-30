#!/usr/bin/env node
// Checks Rotary's ideal line: a skier who always turns the skis exactly where the line says (s.idealWant), on every trail,
// should stay in the trail's speed band. Runs the game's own code from rotary/index.html (trail
// settings, physics and the ideal-line functions), so re-run it after changing any of them.
//
//   node tools/rotary-ideal-check.js
// Exit code: 0 every trail at or above MIN_IN_BAND, 1 one below it, 2 the code couldn't be loaded.
// (Not strict mode: the eval below has to add the game's declarations to this file's scope.)

const fs = require('fs');
const path = require('path');

const MIN_IN_BAND = 95;   // % of the run (after the first 3 s) the follower must spend in the speed band
const DT = 1/60;

const src = fs.readFileSync(path.join(__dirname, '..', 'rotary', 'index.html'), 'utf8');
const grab = (from, to) => {
  const a = src.indexOf(from), b = src.indexOf(to, a);
  if (a < 0 || b < 0) { console.error(`Couldn't find "${from}" … "${to}" in rotary/index.html`); process.exit(2); }
  return src.slice(a, b);
};
// the game's top-level consts and functions, made into globals of this file
const code = [grab('const TRAIL_W', 'const WORDS'), grab('function pitchAt', '// ---------- state'),
              grab('// ---------- body', '// ---------- drawing')].join('\n')
  .replace(/^const (\w+) = /gm, 'var $1 = ').replace(/^function (\w+)/gm, 'var $1 = function');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
let s;   // the game's state object, which stepIdeal reads and writes
eval(code);

let failed = 0;
for (const key of Object.keys(TRAILS)) {
  const T = TRAILS[key];
  s = { T, x: 0, y: 0, v: T.target/3.6, h: 0, idealPhase: 0, idealPrevH: 0, idealTravel: 0, idealWant: 0, ideal: null, apexDir: null };
  let t = 0, tIn = 0, tAll = 0, lo = Infinity, hi = 0, xMin = 0, xMax = 0;
  while (s.y < T.len && t < 300) {
    stepIdeal(DT);                       // s.idealWant: where the line turns the skis next
    idealStep(T, s, s.idealWant, pitchAt(T, s.y), ROT_RATE*Math.PI/180, DT);
    t += DT;
    if (t > 3) {
      const kmh = s.v*3.6; tAll += DT;
      if (Math.abs(kmh - T.target) <= T.band) tIn += DT;
      lo = Math.min(lo, kmh); hi = Math.max(hi, kmh);
    }
    xMin = Math.min(xMin, s.x); xMax = Math.max(xMax, s.x);
  }
  const pct = tAll ? Math.round(tIn/tAll*100) : 0, ok = pct >= MIN_IN_BAND && s.y >= T.len;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${T.name.padEnd(6)} band ${T.target - T.band}-${T.target + T.band} km/h: in band ${pct}%, ` +
    `speed ${Math.round(lo)}-${Math.round(hi)}, across ${xMin.toFixed(1)} to ${xMax.toFixed(1)} m, ${Math.round(t)} s`);
}
process.exit(failed ? 1 : 0);
