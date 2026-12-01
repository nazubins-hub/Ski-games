#!/usr/bin/env node
// Checks Rotary's ideal line (the dashed tracks ahead) and the skier's torso, using the game's own code from
// rotary/index.html. Simulated skiers ride each trail at 60 and at 120 frames a second, in the order the
// game's frame() runs (the skis, then stepIdeal, then stepBody):
//   exact: turns the skis exactly where the line says (s.idealWant)
//   touch: aims at the line 3.5 m ahead, turning the wheel as fast as the skis can follow
//   keys:  the same at the arrow keys' 90°/s, reacting 0.15 s late
//   match: turns the skis to match the line's direction 3.5 m ahead, 240°/s, 0.15 s late
// Each frame it scores the drawn dashes (s.ideal, in metres on the snow), weighting each by how visible it is
// (they fade to nothing at the far end):
//   wobble: |p(f) - 2p(f-1) + p(f-2)| for each dash, matched to its nearest in the last frames, in mm;
//           0 when the dashes stand still on the snow or glide evenly, raised by jitter and jumps
//   jump:   the most any dash past 4 m moved off last frame's line, in cm
// and checks that a skier following the line never speeds up to a fall. For the exact rider it also checks
// the line is where the skier then goes: each dash drawn up to 20 m ahead against the path later skied (cm).
// The torso (the game's own picture of rotation, not a PSIA measurement) must turn less than the skis:
//   lead:  how far it is turned past the skis, into the turn, as they cross the fall line (°; ≤ 0 is behind)
//   swing: how far it turns from the fall line (p95) as a share of how far the skis do: some, but less
//   faces: once its aim has turned to the next apex on the line (s.apexAhead), the share of that time it is
//          within 10° of it
//   rate:  its fastest turn, never faster than the skis can turn (ROT_RATE)
// and on each trail, with the skis held straight down the fall line for 2 s from the start, it must stay put.
//
//   node tools/rotary-line-check.js
// Exit code: 0 within every limit, 1 not, 2 the code couldn't be loaded.
'use strict';

require('./rotary-sim.js')();   // the game's code, as globals

// an exact rider should see a line that stands still; others see it follow them without jumping
const LIMITS = { exact: { wobble95: 3, jumpMax: 2 }, other: { wobble95: 40, jumpMax: 30 },
                 path95: 20, leadMax: 8, swingShare: [0.35, 0.75], facing: 50, straightMax: 3 };
const D = 180/Math.PI, R = Math.PI/180;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

const pct = (a, q) => { if (!a.length) return 0; const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(q*b.length))]; };
const nearest = (pts, p) => { let best = null, bd = Infinity; for (const q of pts) { const d = (q.x - p.x)**2 + (q.y - p.y)**2; if (d < bd) { bd = d; best = q; } } return best; };
function segDist(p, a, b) { const vx = b.x - a.x, vy = b.y - a.y, L = vx*vx + vy*vy, t = L ? clamp(((p.x - a.x)*vx + (p.y - a.y)*vy)/L, 0, 1) : 0; return Math.hypot(p.x - a.x - t*vx, p.y - a.y - t*vy); }
const lineDist = (p, line) => { let m = Infinity; for (let i = 1; i < line.length; i++) m = Math.min(m, segDist(p, line[i - 1], line[i])); return m; };
const newState = T => ({ T, x: 0, y: 0, v: T.target/3.6, h: 0, pitch: T.pitch[0][1], torso: 0, fallT: 0,
  idealPhase: 0, idealPrevH: 0, idealTravel: 0, idealWant: 0, ideal: null, apexDir: null, apexAhead: null });
const ahead = (L, dirOnly) => {   // the line as last drawn (none before the first frame)
  const pts = s.ideal || [], p = pts.find(q => Math.hypot(q.x - s.x, q.y - s.y) >= L) || pts[pts.length - 1];
  return !p ? s.h : dirOnly ? p.h : Math.atan2(p.x - s.x, p.y - s.y); };
const RIDERS = {           // where the wheel aims, how fast it turns (°/s), how late (s)
  exact: [() => s.idealWant, 300, 0],
  touch: [() => ahead(3.5), 300, 0],
  keys:  [() => ahead(3.5), 90, 0.15],
  match: [() => ahead(3.5, true), 240, 0.15],
};

function ride(T, [aim, wheelRate, late], DT, maxT = 120) {
  globalThis.s = newState(T);
  let wheel = 0, t = 0, prev = null, prev2 = null, vMax = 0, tMax = 0, apexN = 0, facingN = 0;
  const lag = [], wob = [], jump = [], lead = [], tsw = [], ssw = [], shown = [], path = [];
  while (s.y < T.len - 5 && t < maxT) {
    let want = aim(t);
    want = s.h + wrap(want - s.h);
    if (late) { lag.push(want); want = lag.length > late/DT ? lag.shift() : s.h; }
    wheel += clamp(want - wheel, -wheelRate*R*DT, wheelRate*R*DT);
    s.pitch = pitchAt(T, s.y);
    const h0 = s.h, t0 = s.torso;
    idealStep(T, s, wheel, s.pitch, ROT_RATE*R, DT);        // the skis: step()'s speed physics
    if (Math.abs(s.x) > TRAIL_W/2 - 0.6) s.x = Math.sign(s.x)*(TRAIL_W/2 - 0.6);
    stepIdeal(DT);
    stepBody(DT);
    t += DT;
    const skisRate = (s.h - h0)/DT;
    tMax = Math.max(tMax, Math.abs(s.torso - t0)/DT*D);
    if (wrap(h0)*wrap(s.h) <= 0 && Math.abs(wrap(s.h)) < 20*R && Math.abs(skisRate) > 5*R)   // the skis cross the fall line
      lead.push(wrap(s.torso - s.h)*Math.sign(skisRate)*D);
    tsw.push(Math.abs(wrap(s.torso))*D); ssw.push(Math.abs(wrap(s.h))*D);
    if (s.apexAhead !== null && Math.abs(wrap(s.apexDir - s.apexAhead)) < R){   // the aim is on the apex (past the hand-over)
      apexN++; if (Math.abs(wrap(s.torso - s.apexAhead)) < 10*R) facingN++;
    }
    vMax = Math.max(vMax, s.v*3.6);
    path.push({ x: s.x, y: s.y });
    const far = s.ideal.length ? Math.max(s.ideal[s.ideal.length - 1].a, 1) : 1;
    const pts = s.ideal.map(p => ({ x: p.x, y: p.y, a: p.a, vis: clamp(1 - p.a/far, 0, 1) }));
    if (t > 2 && prev && prev2) {
      for (const p of pts) {
        const a = nearest(prev, p), b = a && nearest(prev2, a);
        if (a && b && Math.hypot(p.x - a.x, p.y - a.y) < 0.6 && Math.hypot(a.x - b.x, a.y - b.y) < 0.6)
          wob.push(p.vis*Math.hypot(p.x - 2*a.x + b.x, p.y - 2*a.y + b.y)*1000);
      }
      let worst = 0;
      for (const p of pts) if (Math.hypot(p.x - s.x, p.y - s.y) > 4) worst = Math.max(worst, p.vis*lineDist(p, prev));
      jump.push(worst*100);
      if (Math.round(t/DT) % Math.round(0.25/DT) === 0) shown.push(...pts.filter(p => p.a <= 20));
    }
    prev2 = prev; prev = pts;
  }
  // each dash shown against the path then skied (the dashes the skier reached)
  const off = [], thin = path.filter((p, i) => i % 4 === 0);
  for (const p of shown) if (p.y < s.y - 1) off.push(lineDist(p, thin)*100);
  return { wobble95: pct(wob, .95), jumpMax: pct(jump, 1), vMax, path95: pct(off, .95), tMax,
           leadMax: pct(lead, 1), swingShare: pct(tsw, .95)/Math.max(pct(ssw, .95), 1), facing: apexN ? 100*facingN/apexN : 0 };
}

let failed = 0;
const row = (ok, text) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'}  ${text}`); };
for (const hz of [60, 120]) {
  for (const key of Object.keys(TRAILS)) {
    const T = TRAILS[key];
    for (const [who, rider] of Object.entries(RIDERS)) {
      const r = ride(T, rider, 1/hz), lim = who === 'exact' ? LIMITS.exact : LIMITS.other;
      const fall = T.target*FALL_X, bad = [];
      if (r.wobble95 > lim.wobble95) bad.push('wobble');
      if (r.jumpMax > lim.jumpMax) bad.push('jump');
      if (r.vMax >= fall) bad.push('falls');
      if (who === 'exact' && r.path95 > LIMITS.path95) bad.push('line off the path');
      if (r.leadMax > LIMITS.leadMax) bad.push('torso leads');
      if (r.swingShare < LIMITS.swingShare[0] || r.swingShare > LIMITS.swingShare[1]) bad.push('torso swing');
      if (r.facing < LIMITS.facing) bad.push('torso off the apex');
      if (r.tMax > ROT_RATE + 1) bad.push('torso too fast');
      row(!bad.length, `${hz} Hz ${T.name.padEnd(5)} ${who.padEnd(5)}  dash wobble p95 ${r.wobble95.toFixed(1).padStart(4)} mm (≤ ${lim.wobble95})` +
        `  jump ${r.jumpMax.toFixed(1).padStart(4)} cm (≤ ${lim.jumpMax})  top ${Math.round(r.vMax)} km/h (falls ${fall})` +
        (who === 'exact' ? `  line vs path p95 ${r.path95.toFixed(0)} cm (≤ ${LIMITS.path95})` : '') +
        `  torso: lead ${Math.round(r.leadMax)}° (≤ ${LIMITS.leadMax}), swing ${r.swingShare.toFixed(2)} of the skis' (${LIMITS.swingShare.join('-')}),` +
        ` faces the apex ${Math.round(r.facing)}% (≥ ${LIMITS.facing}),` +
        ` fastest ${Math.round(r.tMax)}°/s (≤ ${ROT_RATE})${bad.length ? '  ← ' + bad.join(', ') : ''}`);
    }
  }
}
for (const key of Object.keys(TRAILS)) {   // skis held straight down the fall line from the start
  const T = TRAILS[key];
  globalThis.s = newState(T);
  let most = 0;
  for (let t = 0; t < 2; t += 1/60) {
    s.pitch = pitchAt(T, s.y); idealStep(T, s, 0, s.pitch, ROT_RATE*R, 1/60); stepIdeal(1/60); stepBody(1/60);
    most = Math.max(most, Math.abs(wrap(s.torso))*D);
  }
  row(most <= LIMITS.straightMax, `${T.name.padEnd(5)} skis straight down for 2 s: the torso turns at most ${most.toFixed(1)}° (≤ ${LIMITS.straightMax})`);
}
process.exit(failed ? 1 : 0);
