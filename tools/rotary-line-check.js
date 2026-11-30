#!/usr/bin/env node
// Checks that Rotary's ideal line (the dashed tracks ahead) is smooth, and how the torso moves, using the
// game's own code from rotary/index.html. Simulated skiers ride each trail at 60 frames a second:
//   exact: turns the skis exactly where the line says (s.idealWant)
//   touch: aims at the line 3.5 m ahead, turning the wheel as fast as the skis can follow
//   keys:  the same at the arrow keys' 90°/s, reacting 0.15 s late
//   match: turns the skis to match the line's direction 3.5 m ahead, 240°/s, 0.15 s late
// Each frame it scores the drawn dashes (s.ideal, in metres on the snow), weighting each by how visible it is
// (they fade to nothing at the far end):
//   wobble: |p(f) - 2p(f-1) + p(f-2)| for each dash, matched to its nearest in the last frames, in mm;
//           0 when the dashes stand still on the snow or glide evenly, raised by jitter and jumps
//   jump:   the most any dash past 4 m moved off last frame's line, in cm
// and the torso's turning rate. It fails if the line wobbles or jumps more than the limits below.
//
//   node tools/rotary-line-check.js
// Exit code: 0 within the limits, 1 not.
// (Not strict mode: the eval below has to add the game's declarations to this file's scope.)

const fs = require('fs');
const path = require('path');

// limits: an exact rider should see a line that stands still; others see it follow them without jumping
const LIMITS = { exact: { wobble95: 3, jumpMax: 2 }, other: { wobble95: 40, jumpMax: 30 } };
const DT = 1/60, D = 180/Math.PI, R = Math.PI/180;

const src = fs.readFileSync(path.join(__dirname, '..', 'rotary', 'index.html'), 'utf8');
const grab = (from, to) => {
  const a = src.indexOf(from), b = src.indexOf(to, a);
  if (a < 0 || b < 0) { console.error(`Couldn't find "${from}" … "${to}" in rotary/index.html`); process.exit(2); }
  return src.slice(a, b);
};
const code = [grab('const TRAIL_W', 'const WORDS'), grab('function pitchAt', '// ---------- state'),
              grab('// ---------- body', '// ---------- drawing')].join('\n')
  .replace(/^const (\w+) = /gm, 'var $1 = ').replace(/^let (\w+) = /gm, 'var $1 = ').replace(/^function (\w+)/gm, 'var $1 = function');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
let s, mode = 'run';   // the game's state object and mode, which its functions read
eval(code);

const pct = (a, q) => { if (!a.length) return 0; const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(q*b.length))]; };
const nearest = (pts, p) => { let best = null, bd = Infinity; for (const q of pts) { const d = (q.x - p.x)**2 + (q.y - p.y)**2; if (d < bd) { bd = d; best = q; } } return best; };
function segDist(p, a, b) { const vx = b.x - a.x, vy = b.y - a.y, L = vx*vx + vy*vy, t = L ? clamp(((p.x - a.x)*vx + (p.y - a.y)*vy)/L, 0, 1) : 0; return Math.hypot(p.x - a.x - t*vx, p.y - a.y - t*vy); }
const lineDist = (p, line) => { let m = Infinity; for (let i = 1; i < line.length; i++) m = Math.min(m, segDist(p, line[i - 1], line[i])); return m; };

function ride(key, who) {
  const T = TRAILS[key];
  s = { T, x: 0, y: 0, v: T.target/3.6, h: 0, pitch: T.pitch[0][1], torso: 0, fallT: 0,
        idealPhase: 0, idealPrevH: 0, idealTravel: 0, idealWant: 0, ideal: null, apexDir: null };
  let wheel = 0, t = 0, prev = null, prev2 = null;
  const lag = [], wob = [], jump = [], trate = [];
  while (s.y < T.len - 5 && t < 120) {
    stepIdeal(DT);
    const far = s.ideal.length ? Math.max(s.ideal[s.ideal.length - 1].a, 1) : 1;
    const pts = s.ideal.map(p => ({ x: p.x, y: p.y, h: p.h, vis: clamp(1 - p.a/far, 0, 1) }));
    const ahead = pts.find(p => Math.hypot(p.x - s.x, p.y - s.y) >= 3.5) || pts[pts.length - 1];
    let want = who === 'exact' ? s.idealWant : !ahead ? s.h : who === 'match' ? ahead.h : Math.atan2(ahead.x - s.x, ahead.y - s.y);
    want = s.h + Math.atan2(Math.sin(want - s.h), Math.cos(want - s.h));
    if (who === 'keys' || who === 'match') { lag.push(want); want = lag.length > 9 ? lag.shift() : s.h; }
    const wr = (who === 'keys' ? 90 : who === 'match' ? 240 : 300)*R*DT;
    wheel += clamp(want - wheel, -wr, wr);
    s.pitch = pitchAt(T, s.y);
    idealStep(T, s, wheel, s.pitch, ROT_RATE*R, DT);         // the rider's skis: step()'s speed physics
    if (Math.abs(s.x) > TRAIL_W/2 - 0.6) s.x = Math.sign(s.x)*(TRAIL_W/2 - 0.6);
    const tb = s.torso; stepBody(DT); trate.push(Math.abs(s.torso - tb)/DT*D);
    t += DT;
    if (t > 2 && prev && prev2) {
      for (const p of pts) {
        const a = nearest(prev, p), b = a && nearest(prev2, a);
        if (a && b && Math.hypot(p.x - a.x, p.y - a.y) < 0.6 && Math.hypot(a.x - b.x, a.y - b.y) < 0.6)
          wob.push(p.vis*Math.hypot(p.x - 2*a.x + b.x, p.y - 2*a.y + b.y)*1000);
      }
      let worst = 0;
      for (const p of pts) if (Math.hypot(p.x - s.x, p.y - s.y) > 4) worst = Math.max(worst, p.vis*lineDist(p, prev));
      jump.push(worst*100);
    }
    prev2 = prev; prev = pts;
  }
  return { wobble95: pct(wob, .95), jumpMax: pct(jump, 1), torso95: pct(trate, .95) };
}

let failed = 0;
for (const key of Object.keys(TRAILS)) {
  for (const who of ['exact', 'touch', 'keys', 'match']) {
    const r = ride(key, who), lim = who === 'exact' ? LIMITS.exact : LIMITS.other;
    const ok = r.wobble95 <= lim.wobble95 && r.jumpMax <= lim.jumpMax;
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'}  ${TRAILS[key].name.padEnd(5)} ${who.padEnd(5)}  dash wobble p95 ${r.wobble95.toFixed(1).padStart(5)} mm (≤ ${lim.wobble95})` +
      `  jump max ${r.jumpMax.toFixed(1).padStart(5)} cm (≤ ${lim.jumpMax})  torso turns p95 ${Math.round(r.torso95)}°/s`);
  }
}
process.exit(failed ? 1 : 0);
