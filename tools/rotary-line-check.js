#!/usr/bin/env node
// Checks Rotary's ideal line (the dashed tracks ahead) and the skier's torso, using the game's own code from
// rotary/index.html. Simulated skiers ride each trail at 60 and at 120 frames a second, and with uneven frame
// times (each anywhere from 1/120 to 1/30 s, the game's slowest step), in the order the game's frame() runs
// (the skis, then stepIdeal, then stepBody).
//
// Five follow the line:
//   exact: turns the skis exactly where the line says (s.idealWant)
//   touch: aims at the line 3.5 m ahead, turning the wheel as fast as the skis can follow
//   keys:  the same at the arrow keys' 90°/s, reacting 0.15 s late
//   match: turns the skis to match the line's direction 3.5 m ahead, 240°/s, 0.15 s late
//   far:   aims at the line 8 m ahead, as fast as the skis can follow
// For them, each frame scores the drawn dashes (s.ideal, in metres on the snow), weighting each by how visible
// it is (they fade to nothing at the far end):
//   wobble: |p(f) - 2p(f-1) + p(f-2)| for each dash, matched to its nearest in the last frames, in mm;
//           0 when the dashes stand still on the snow or glide evenly, raised by jitter and jumps
//   jump:   the most any dash past 4 m moved off last frame's line, in cm
// and checks they never speed up to a fall; for the exact rider, that the line is where the skier then goes
// (each dash drawn up to 20 m ahead against the path later skied, cm); and for the torso: once its aim has
// turned to the next apex the line shows (s.apexAhead), the share of that time it faces within 10° of it, or of
// as far toward it as its band lets it (a rider cutting across the line's turns turns the skis less, and the
// torso is held to 70% of their angle: PLAN's TORSO_SHARE, fixed here rather than read from the game, so a
// damped torso fails), and for the exact and keys riders, of the drawn apex itself; the most its aim
// (s.apexDir) moves in a frame; and at most 2 jerks (below). The line's per-frame limits (wobble, jump, aim
// moves) are checked at 60 and 120 only.
//
// Fourteen make turns of their own, as players do (their runs end at a fall, if they fall):
//   rhythm: ±40° at the arrow keys' 90°/s, switching every 1.2 s
//   sine:   a smooth ±45° swing every 2.6 s, 240°/s
//   quick:  ±30° every 0.8 s, as fast as the skis can follow
//   keeper: across the hill (70°) while faster than the target, then 25° on the other side; 150°/s, 0.15 s late
//   straight: follows the line exactly for 6 s, then holds the skis straight down the fall line
//   human:    random turns of 15-90°, held 0.3-2 s, some on the same side, some straight (240°/s, 0.12 s late)
//   wiggle:   a ±70° swing every 2.6 s at 240°/s, which on Green slows the skier nearly to a stop
//   drag:     ±70° every 2 s, the wheel dragged slowly (40°/s) and its value taken every other frame
//   pixel:    ±70° every 3 s, dragged at 25°/s in whole degrees (a mouse's pixel steps)
//   creep:    ±60° every 15 s, dragged at 8°/s in whole degrees (a step every 0.125 s)
//   creep2:   ±60° every 10 s, dragged at 12°/s in 2° steps (a step every 0.17 s)
//   creep3:   ±60° every 12 s, dragged at 10°/s in 2° steps (a step every 0.2 s)
//   creep4:   ±60° every 12 s, dragged at 14°/s in 3° steps (a step every 0.21 s)
//   shift:    the Shift key's 240°/s, held 0.35 s each way between 0 and 84° with 0.1 s gaps (deep, quick
//             reversals): its torso, like the line's riders', may jerk at most twice, whatever the skis do
//
// The torso (the game's own picture of rotation, not a PSIA measurement) must turn less than the skis, for
// every rider:
//   lead:   how far it is turned past the skis, into the turn, as they cross the fall line (°; ≤ 0 is behind)
//   at the fall line: how far it faces from the fall line, either way, as the skis cross it (°)
//   past:   frames it faces more than 8° further across than the skis, or more than 8° the other side of the
//           fall line from them
//   swing:  how far it turns from the fall line (p95) as a share of how far the skis do: less (and for riders
//           on the line, some)
//   rate:   its fastest turn, never faster than the skis can turn (ROT_RATE)
//   jerks:  frames its turning rate changes by more than 80°/s, never more than the skis' own such frames
//   launch: the most its own turning (faster than the skis turn, so not carried by them) is beyond what it
//           could have eased up to since it was last at rest (3°/s + 400°/s² a second, TORSO_EASE), or, slowing
//           from a speed they carried it at, beyond that speed less 3000°/s² a second (TORSO_ACC): at most
//           0.5°/s, so it never starts off with a jerk, nor keeps a speed a twitch of the skis carried it to
//   dips:   for riders turning the wheel smoothly (not drag, pixel or the creeps, whose steps make the skis stop
//           and start), how often, as the skis stop, its turning slows by 15°/s or more in a frame and then
//           speeds up again (5°/s or more, the skis still): at most twice a run
//   against: the most it turns the opposite way to the skis while both turn faster than 30°/s, in one go (°);
//            and within a turn (the skis turning one way, held still for up to 0.1 s at a time but not creeping
//            back; turns of 5° or more), the most it turns back the other way from the furthest it got, counted
//            from before the turn's first frame (°): this catches a torso that carries on the old way after the
//            skis reverse; and for stepped input (drag, pixel, creep, creep2-4), while the input steps one way toward
//            where it is going, the most it turns back (°), with up to 0.21 s between steps (slower drags, whose
//            steps lie further apart, can turn it back further: PLAN.md, Known issues)
//   label:  of the frames the study label would say "toward the apex ahead", the share where the torso is more
//           than 15° from every apex the dashes draw (where their direction crosses the line's middle, on
//           dashes drawn at least 30% of full strength; the game also needs it on screen, below the study
//           panel, which only a browser can check)
//   straight: for the straight rider, the most it is off the skis once they have held straight for 0.5 s
// On each trail, with the skis held straight down the fall line for 2 s from the start, it must stay put;
// through 3 s of full circles each way (then following the line again) it must never move more in a frame than
// the skis can turn in one (ROT_RATE), however the band and MAX_SEP carry it; and with the skis held still
// (after circles, back to the fall line or across the hill; turned at 45, 90 or 150°/s to 1-80° past straight
// up the hill, or on round to 80° from the next fall line; in a traverse held at 30-120°; after an arrow key is
// let go; a quick 40° turn at 90 or 150°/s pulled back 0.25-5° as it stops, as a hand correcting an overshoot
// does; a quick 40° turn whose skis then creep back at 2.5-4°/s for a frame or two as they settle; held at 55° or
// 70° while a resting hand wobbles the wheel ±0.2-1° at 60 pointer events a second; a slow 30°/s turn from 20° to
// 50° the other side, then held with the hand still or wobbling the wheel ±0.3° or ±1°), at 30, 60, 120 and 144
// frames a second and with uneven frame times, it must never turn back against the skis' last turn faster than 35°/s
// (after a pull-back or a creep it eases back into the turn it was following through, and a wobble has no turn:
// those don't count), and never against their turn of the last moment (smoothed over 0.08 s, as PLAN defines it)
// faster than 35°/s on its own (not carried by them), in any of these cases; through a creep hold at least 0.1 s
// before turning against the turn; never turn faster than TORSO_RATE at all; never speed up (from rest, or from
// turning the other way) faster than 450°/s² with the skis still, nor turn on its own beyond what it could have
// eased up to since it was last at rest (launch, above); only settle (at most 40°/s once they have been still for
// 0.3 s); for 2 s after a pull-back, never spend more than 0.45 s more than 2° from its aim without turning toward
// it at 6°/s or more (a pause, a crawl, or a stop that lasts to the end of those 2 s); turned past straight up the
// hill move at most 16° in all (it eases back to MAX_SEP less SEP_HOLD from the skis, the soft zone SEP_SOFT opening
// once they stop) and always ease back all the way (to within 1° of that), after holding 0.1-0.45 s if it holds
// (while their turn lingers, SKIS_TAU;
// those runs last 12 s, long enough for the slow turns to finish); and in a held traverse end up within 10° of
// where it aims, still or with a wobbling hand (median over its last 2 s), and with that hand never sit on the hard
// stop (MAX_SEP) more than 1% of the time (it holds SEP_HOLD, 2°, inside it, where it aims); after the slow turn, a
// wobbling hand may keep it at most 3° further from its aim than a still one (mean, from 0.5 s after the skis stop).
// Its aim here is the next apex held between the fall line and 70% of the skis' angle, and MAX_SEP less SEP_HOLD
// from them (PLAN's figures, fixed here).
//
// At an even 30 frames a second the skis turn 5° a frame and the line's per-frame limits don't hold (PLAN.md,
// Known issues).
//
//   node tools/rotary-line-check.js
// Exit code: 0 within every limit, 1 not, 2 the code couldn't be loaded.
'use strict';

require('./rotary-sim.js')();   // the game's code, as globals

// an exact rider should see a line that stands still; others see it follow them without jumping
const LIMITS = { exact: { wobble95: 3, jumpMax: 2 }, other: { wobble95: 40, jumpMax: 30 },
                 path95: 20, leadMax: 8, crossMax: 8, past: 0, swingShare: [0.35, 0.75], facing: 50, facingApex: 90, straightMax: 3,
                 aimStep: 10, followJerks: 2, against: 4, within: 6, inputBack: 3, labelOff: 2, stillTravel: 16, settleAfter: 0.3, settleRate: 40, backRate: 35, settleGap: 10, hold: [0.1, 0.45], ease: 450, stall: 0.45, launch: 0.5, againstSmooth: 35, dips: 2, wobbleSettle: 3, atStop: 1 };
const D = 180/Math.PI, R = Math.PI/180;
const STILL = 2*R;                          // rad/s: skis turning slower than this are held still
const SHARE = 0.7;   // the most of the skis' angle the torso turns: PLAN's TORSO_SHARE, fixed here so a damped torso fails
const EASE = 400;    // °/s²: how fast the torso's own turning may speed up, PLAN's TORSO_EASE, fixed here
const ACC = 3000;    // °/s²: how fast it may slow down, PLAN's TORSO_ACC, fixed here
const HOLD = 2;      // °: how far inside MAX_SEP from the skis it holds, PLAN's SEP_HOLD, fixed here
// launch: how far the torso's own turning (faster than the skis turn, so not carried by them) is beyond what it
// could have eased up to since it was last at rest (under 3°/s), or, slowing down from a speed the skis carried
// it at, beyond that speed less TORSO_ACC; in °/s; call per frame with the time, its rate, the skis' and the step
const launcher = () => { let tRest = null, worst = 0, prev = 0;
  return { step(t, rate, skis, dt) { const was = prev; prev = rate; const r = Math.abs(rate); if (r < 3) { tRest = t; return; }
    if (tRest !== null && r > Math.abs(skis) + 3) worst = Math.max(worst, r - Math.max(3 + EASE*(t - tRest), rate*was > 0 ? Math.abs(was) - ACC*dt : 0)); },
    get worst() { return worst; } }; };
const NEAR = 0.95*SKIER_SCALE + 0.3;        // m: where the drawn line starts, just past the ski tips (as the game draws it)
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

const pct = (a, q) => { if (!a.length) return 0; const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(q*b.length))]; };
const nearest = (pts, p) => { let best = null, bd = Infinity; for (const q of pts) { const d = (q.x - p.x)**2 + (q.y - p.y)**2; if (d < bd) { bd = d; best = q; } } return best; };
function segDist(p, a, b) { const vx = b.x - a.x, vy = b.y - a.y, L = vx*vx + vy*vy, t = L ? clamp(((p.x - a.x)*vx + (p.y - a.y)*vy)/L, 0, 1) : 0; return Math.hypot(p.x - a.x - t*vx, p.y - a.y - t*vy); }
const lineDist = (p, line) => { let m = Infinity; for (let i = 1; i < line.length; i++) m = Math.min(m, segDist(p, line[i - 1], line[i])); return m; };
const newState = T => ({ T, x: 0, y: 0, v: T.target/3.6, h: 0, pitch: T.pitch[0][1], torso: 0, fallT: 0,
  idealPhase: 0, idealPrevH: 0, idealTravel: 0, idealWant: 0, ideal: null, apexDir: null, apexFrom: null, apexAhead: null, apexAt: null, skisWas: null, torsoRate: 0, torsoOwn: 0, torsoGo: 0, skisRate: 0, skisSlow: 0, sepSoft: 0, skisWay: 0, skisOnR: 0, skisOnL: 0, bodyF: null });
const ahead = (L, dirOnly) => {   // the line as last drawn (none before the first frame)
  const pts = s.ideal || [], p = pts.find(q => Math.hypot(q.x - s.x, q.y - s.y) >= L) || pts[pts.length - 1];
  return !p ? s.h : dirOnly ? p.h : Math.atan2(p.x - s.x, p.y - s.y); };
let side = 1, switched = 0;       // the keeper's side of the fall line, and when it last changed
const keeper = t => {
  const kmh = s.v*3.6;
  if (kmh < s.T.target - 1 && Math.abs(wrap(s.h)) > 55*R && t - switched > 0.8) { side = -side; switched = t; }
  return side*(kmh > s.T.target ? 70 : 25)*R;
};
// a made-up player: random turns of 15-90°, held 0.3-2 s, some on the same side, some straight runs (the same
// every run, so the check gives the same answer each time)
let seed = 1;
const rnd = () => { seed = (seed*16807) % 2147483647; return (seed - 1)/2147483646; };
const humanPlan = (() => { seed = 4242; const plan = []; let t = 0, side = 1, a = 0;
  while (t < 200) { const r = rnd(); if (r < 0.1) a = 0; else if (r < 0.3) a *= 0.4 + rnd(); else { side = -side; a = side*(15 + 75*rnd())*R; }
    plan.push([t, a]); t += 0.3 + 1.7*rnd(); }
  return plan; })();
const humanAim = t => { let a = 0; for (const [t0, v] of humanPlan) { if (t0 > t) break; a = v; } return a; };
const RIDERS = {           // where the wheel aims, how fast it turns (°/s), how late (s), and whether it follows the line
  exact:    [() => s.idealWant, 300, 0, true],
  touch:    [() => ahead(3.5), 300, 0, true],
  keys:     [() => ahead(3.5), 90, 0.15, true],
  match:    [() => ahead(3.5, true), 240, 0.15, true],
  far:      [() => ahead(8), 300, 0, true],
  rhythm:   [t => (Math.floor(t/1.2) % 2 ? -40 : 40)*R, 90, 0, false],
  sine:     [t => 45*R*Math.sin(2*Math.PI*t/2.6), 240, 0, false],
  quick:    [t => (Math.floor(t/0.8) % 2 ? -30 : 30)*R, 300, 0, false],
  keeper:   [keeper, 150, 0.15, false],
  straight: [t => t < 6 ? s.idealWant : 0, 150, 0, false],
  human:    [humanAim, 240, 0.12, false],
  wiggle:   [t => 70*R*Math.sin(2*Math.PI*t/2.6), 240, 0, false],
  drag:     [t => (Math.floor(t/2) % 2 ? -70 : 70)*R, 40, 0, false, { hold: 2, sweep: true }],
  pixel:    [t => (Math.floor(t/3) % 2 ? -70 : 70)*R, 25, 0, false, { px: 1, sweep: true }],
  creep:    [t => (Math.floor(t/15) % 2 ? -60 : 60)*R, 8, 0, false, { px: 1, sweep: true }],
  creep2:   [t => (Math.floor(t/10) % 2 ? -60 : 60)*R, 12, 0, false, { px: 2, sweep: true }],
  creep3:   [t => (Math.floor(t/12) % 2 ? -60 : 60)*R, 10, 0, false, { px: 2, sweep: true }],
  creep4:   [t => (Math.floor(t/12) % 2 ? -60 : 60)*R, 14, 0, false, { px: 3, sweep: true }],
  shift:    [t => (t % 0.9 < 0.45 ? 84 : 0)*R, 240, 0, false, { steady: true }],
};

function ride(T, [aim, wheelRate, late, follows, input = {}], step, maxT = 120) {
  globalThis.s = newState(T);
  side = 1; switched = 0;
  let nextShow = 0, wheel = 0, t = 0, prev = null, prev2 = null, vMax = 0, tMax = 0, apexN = 0, facingN = 0, fell = false;
  let past = 0, straightFor = 0, straightMax = 0, prevTr = null, prevSr = null, jerks = 0, skiJerks = 0, aimStep = 0, prevAim = null, prev2Tr = null, prev2Sr = null, dips = 0;
  let against = 0, againstMax = 0, labelN = 0, labelOff = 0, frame = 0, held = 0, facingApexN = 0; const launch = launcher();
  // within a turn: while the skis turn one way (pauses up to 0.1 s allowed), the most the torso turns back the
  // other way from the furthest it got that way, from the turn's first frame (so a turn the torso carries on
  // past the skis' reversal counts); only turns of the skis of 5° or more count (a flicker of the skis isn't one)
  let cWay = 0, cPause = 0, cPeak = null, cSkis = 0, cBack = 0, cSeen = 0, contraMax = 0;
  // for stepped input (input.sweep): while the input steps one way, toward where it is going, the most the torso
  // turns back the other way from the furthest it got (however long the input waits between steps)
  let iWay = 0, iPeak = null, inputBack = 0, prevIn = null;
  const cEnd = () => { if (cWay && cSkis >= 5*R) contraMax = Math.max(contraMax, cSeen); cWay = 0; cBack = 0; cSeen = 0; cSkis = 0; cPeak = null; };
  const lag = [], wob = [], jump = [], lead = [], cross = [], tsw = [], ssw = [], shown = [], path = [];
  while (s.y < T.len - 5 && t < maxT) {
    const DT = typeof step === 'function' ? step() : step;   // this frame's time step
    let want = aim(t);
    want = s.h + wrap(want - s.h);
    if (late) {   // what it aimed at late seconds ago (the skis' own direction before that)
      lag.push([t, want]);
      while (lag.length > 1 && lag[1][0] <= t - late + 1e-9) lag.shift();
      want = lag[0][0] <= t - late + 1e-9 ? lag[0][1] : s.h;
    }
    wheel += clamp(want - wheel, -wheelRate*R*DT, wheelRate*R*DT);
    s.pitch = pitchAt(T, s.y);
    const h0 = s.h, t0 = s.torso;
    // stepped input, as a dragged mouse gives: the wheel's value held for some frames, or in whole degrees
    held = input.hold ? (frame++ % input.hold === 0 ? wheel : held) : input.px ? Math.round(wheel/(input.px*R))*input.px*R : wheel;
    const heldNow = held;
    idealStep(T, s, held, s.pitch, ROT_RATE*R, DT);         // the skis: step()'s speed physics
    if (Math.abs(s.x) > TRAIL_W/2 - 0.6) s.x = Math.sign(s.x)*(TRAIL_W/2 - 0.6);
    stepIdeal(DT);
    stepBody(DT);
    t += DT;
    vMax = Math.max(vMax, s.v*3.6);
    if (s.v*3.6 >= T.target*FALL_X) { fell = true; break; }   // the game would fall here
    const h = wrap(s.h), to = wrap(s.torso), skisRate = (s.h - h0)/DT, torsoRate = (s.torso - t0)/DT;
    const way = Math.abs(s.h - h0) > 10*R*DT ? Math.sign(s.h - h0) : 0;
    let open = true;
    if (way && way === cWay) { cPause = 0; cSkis += Math.abs(s.h - h0); }
    else if (way) { cEnd(); cWay = way; cPause = 0; cSkis = Math.abs(s.h - h0); cPeak = t0*cWay; }   // from the torso before this frame
    else if (cWay && (s.h - h0)*cWay < -STILL*DT) { cEnd(); open = false; }   // the skis creep back: that turn is over
    else if (cWay) { cPause += DT; if (cPause > 0.1 + 1e-9) { cEnd(); open = false; } }
    if (input.sweep) {
      if (prevIn !== null && heldNow !== prevIn && Math.sign(heldNow - prevIn) !== iWay) { iWay = Math.sign(heldNow - prevIn); iPeak = t0*iWay; }
      prevIn = heldNow;
      if (iWay && Math.abs(wheel - want) < 1e-9) iWay = 0;   // the input got where it was going: the skis are held now
      if (iWay) { iPeak = Math.max(iPeak, s.torso*iWay); inputBack = Math.max(inputBack, iPeak - s.torso*iWay); }
    }
    if (open && cWay) {
      cPeak = cPeak === null ? s.torso*cWay : Math.max(cPeak, s.torso*cWay);
      cBack = Math.max(cBack, cPeak - s.torso*cWay); if (way === cWay) cSeen = cBack;
    }
    tMax = Math.max(tMax, Math.abs(torsoRate)*D);
    launch.step(t, torsoRate*D, skisRate*D, DT);   // its own turning, faster than it could have eased up to
    // a dip as the skis stop: the frame after they turned, its turning slows by 15°/s or more, then (the skis still)
    // speeds up again the same way by 5°/s or more
    if (prev2Tr !== null && Math.abs(prev2Tr)*D > 3 && prev2Sr !== 0 && prevSr === 0 && skisRate === 0) { const sg = Math.sign(prev2Tr);
      if ((prev2Tr - prevTr)*sg*D >= 15 && (torsoRate - prevTr)*sg*D >= 5 && prevTr*sg > 0) dips++; }
    prev2Tr = prevTr; prev2Sr = prevSr;
    if (prevTr !== null) {
      if (Math.abs(torsoRate - prevTr)*D > 80) jerks++;
      if (Math.abs(skisRate - prevSr)*D > 80) skiJerks++;
    }
    prevTr = torsoRate; prevSr = skisRate;
    if (s.apexDir !== null && prevAim !== null) aimStep = Math.max(aimStep, Math.abs(wrap(s.apexDir - prevAim))*D);
    prevAim = s.apexDir;
    if (wrap(h0)*h <= 0 && Math.abs(h) < 20*R && Math.abs(skisRate) > 5*R) {   // the skis cross the fall line
      lead.push(to*Math.sign(skisRate)*D); cross.push(Math.abs(to)*D);
    }
    if (Math.abs(h) < Math.PI/2 && ((to*h > 0 && Math.abs(to) > Math.abs(h) + 8*R) || (to*h < 0 && Math.abs(to) > 8*R))) past++;
    tsw.push(Math.abs(to)*D); ssw.push(Math.abs(h)*D);
    if (Math.abs(skisRate) > 30*R && Math.abs(torsoRate) > 30*R && skisRate*torsoRate < 0) { against += Math.abs(s.torso - t0)*D; againstMax = Math.max(againstMax, against); } else against = 0;
    if (s.apexAhead !== null && Math.abs(wrap(s.torso - s.apexAhead)) < 10*R) {   // the label would name the apex
      labelN++;
      const base = 2*Math.PI*Math.round(s.h/(2*Math.PI)), off = p => wrap(p.h - (base - IDEAL_KX*p.x));
      const far = Math.max(s.ideal.length ? s.ideal[s.ideal.length - 1].a : 1, 1);
      const pts = s.ideal.filter(p => (1 - p.a/far)*clamp((p.a - NEAR)/1.2, 0, 1) >= 0.3);   // drawn at 30% strength or more
      let near = Infinity;   // the drawn apex nearest where the torso faces
      for (let i = 1; i < pts.length; i++) if (off(pts[i - 1])*off(pts[i]) <= 0) {
        const f = off(pts[i - 1])/(off(pts[i - 1]) - off(pts[i]) || 1);
        const x = pts[i - 1].x + (pts[i].x - pts[i - 1].x)*f, y = pts[i - 1].y + (pts[i].y - pts[i - 1].y)*f;
        near = Math.min(near, Math.abs(wrap(s.torso - Math.atan2(x - s.x, y - s.y))));
      }
      if (near > 15*R) labelOff++;
    }
    if (s.apexAhead !== null && Math.abs(wrap(s.apexDir - s.apexAhead)) < R) {   // the aim is on the apex (past the hand-over)
      // facing it as far as the band lets it: skis turned less than the line wants (a rider cutting across its
      // turns) hold the torso to TORSO_SHARE of their own angle, short of the apex
      const F = 2*Math.PI*Math.round(s.h/(2*Math.PI)), rel = s.h - F;
      const held = F + clamp(wrap(s.apexDir - F), Math.min(0, SHARE*rel), Math.max(0, SHARE*rel));
      apexN++; if (Math.abs(wrap(s.torso - held)) < 10*R) facingN++;
      if (Math.abs(wrap(s.torso - s.apexAhead)) < 10*R) facingApexN++;   // and the drawn apex itself
    }
    if (Math.abs(h) < R) { straightFor += DT; if (straightFor > 0.5) straightMax = Math.max(straightMax, Math.abs(to - h)*D); } else straightFor = 0;
    path.push({ x: s.x, y: s.y });
    if (follows) {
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
        if (t >= nextShow) { shown.push(...pts.filter(p => p.a <= 20)); nextShow += 0.25; }
      }
      prev2 = prev; prev = pts;
    }
  }
  cEnd();
  // each dash shown against the path then skied (the dashes the skier reached)
  const off = [], thin = path.filter((p, i) => i % 4 === 0);
  for (const p of shown) if (p.y < s.y - 1) off.push(lineDist(p, thin)*100);
  return { dips, stepped: !!(input.px || input.hold), wobble95: pct(wob, .95), jumpMax: pct(jump, 1), vMax, fell, path95: pct(off, .95), tMax, past, jerks, skiJerks, straightMax, aimStep,
           againstMax, launch: launch.worst, contraMax: contraMax*D, inputBack: inputBack*D, sweep: !!input.sweep, facingApex: apexN ? 100*facingApexN/apexN : 0, labelOff: labelN ? 100*labelOff/labelN : 0, labelN,
           leadMax: pct(lead, 1), crossMax: pct(cross, 1), swingShare: pct(tsw, .95)/Math.max(pct(ssw, .95), 1), facing: apexN ? 100*facingN/apexN : 0 };
}

let failed = 0;
const row = (ok, text) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'}  ${text}`); };
// uneven frame times: each frame's step anywhere from 1/120 to 1/30 s (the game's slowest), the same every run
const uneven = () => { let j = 7; return () => { j = (j*16807) % 2147483647; return 1/120 + (1/30 - 1/120)*(j - 1)/2147483646; }; };
for (const hz of [60, 120, 'uneven']) {
  for (const key of Object.keys(TRAILS)) {
    const T = TRAILS[key];
    for (const [who, rider] of Object.entries(RIDERS)) {
      const r = ride(T, rider, hz === 'uneven' ? uneven() : 1/hz), follows = rider[3], lim = who === 'exact' ? LIMITS.exact : LIMITS.other;
      const fall = T.target*FALL_X, bad = [];
      let text = `${hz === 'uneven' ? 'uneven' : hz + ' Hz'} ${T.name.padEnd(5)} ${who.padEnd(8)} `;
      if (follows) {
        const even = hz !== 'uneven';   // the line's per-frame limits are set for an even 60-120 frames a second
        if (even && r.wobble95 > lim.wobble95) bad.push('wobble');
        if (even && r.jumpMax > lim.jumpMax) bad.push('jump');
        if (r.fell) bad.push('falls');
        if (who === 'exact' && r.path95 > LIMITS.path95) bad.push('line off the path');
        if (r.facing < LIMITS.facing || ((who === 'exact' || who === 'keys') && r.facingApex < LIMITS.facingApex)) bad.push('torso off the apex');
        if (even && r.aimStep > LIMITS.aimStep) bad.push('torso aim jumps');
        if (r.jerks > LIMITS.followJerks) bad.push('torso jerks');
        text += `line: wobble p95 ${r.wobble95.toFixed(1)} mm (≤ ${lim.wobble95}), jump ${r.jumpMax.toFixed(1)} cm (≤ ${lim.jumpMax}),` +
          ` top ${Math.round(r.vMax)} km/h (falls ${fall})` + (who === 'exact' ? `, vs path p95 ${r.path95.toFixed(0)} cm (≤ ${LIMITS.path95})` : '') +
          `; torso faces the apex ${Math.round(r.facing)}% (≥ ${LIMITS.facing}; the drawn apex itself ${Math.round(r.facingApex)}%${who === 'exact' || who === 'keys' ? ` (≥ ${LIMITS.facingApex})` : ''}), aim moves ≤ ${Math.round(r.aimStep)}°/frame (≤ ${LIMITS.aimStep}), `;
      } else text += `${r.fell ? 'falls at ' + Math.round(r.vMax) + ' km/h' : 'no fall'}; torso `;
      if (r.leadMax > LIMITS.leadMax) bad.push('torso leads');
      if (r.crossMax > LIMITS.crossMax) bad.push('torso off the fall line as the skis cross it');
      if (r.past > LIMITS.past) bad.push('torso past the skis or the fall line');
      if ((follows && r.swingShare < LIMITS.swingShare[0]) || r.swingShare > LIMITS.swingShare[1]) bad.push('torso swing');
      if (r.tMax > ROT_RATE + 1) bad.push('torso too fast');
      if (r.jerks > r.skiJerks || (rider[4] && rider[4].steady && r.jerks > LIMITS.followJerks)) bad.push('torso jerkier than the skis');
      if (r.launch > LIMITS.launch) bad.push('torso starts off with a jerk');
      if (!r.stepped && r.dips > LIMITS.dips) bad.push('torso dips as the skis stop');
      if (who === 'straight' && r.straightMax > LIMITS.straightMax) bad.push('torso twisted on a straight run');
      if (r.againstMax > LIMITS.against || r.contraMax > LIMITS.within || (r.sweep && r.inputBack > LIMITS.inputBack)) bad.push('torso turns against the skis');
      if (r.labelOff > LIMITS.labelOff) bad.push('label names an apex the line does not draw there');
      text += `lead ${Math.round(r.leadMax)}° (≤ ${LIMITS.leadMax}), at the fall line ${Math.round(r.crossMax)}° (≤ ${LIMITS.crossMax}),` +
        ` past ${r.past} frames (≤ ${LIMITS.past}), swing ${r.swingShare.toFixed(2)} (${LIMITS.swingShare.join('-')}),` +
        ` fastest ${Math.round(r.tMax)}°/s (≤ ${ROT_RATE}), jerks ${r.jerks} (skis ${r.skiJerks}), dips as the skis stop ${r.dips}${r.stepped ? '' : ` (≤ ${LIMITS.dips})`}, own turning beyond its ease ${r.launch.toFixed(1)}°/s (≤ ${LIMITS.launch}), against ${r.againstMax.toFixed(1)}° (≤ ${LIMITS.against}), back within a turn ${r.contraMax.toFixed(1)}° (≤ ${LIMITS.within}),` +
        (r.sweep ? ` back against the stepped input ${r.inputBack.toFixed(1)}° (≤ ${LIMITS.inputBack}),` : '') +
        ` label off the drawn apex ${r.labelOff.toFixed(1)}% of ${r.labelN} (≤ ${LIMITS.labelOff}%)` +
        (who === 'straight' ? `, off straight skis ${r.straightMax.toFixed(1)}° (≤ ${LIMITS.straightMax})` : '');
      row(!bad.length, text + (bad.length ? '  ← ' + bad.join(', ') : ''));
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
  row(most <= LIMITS.straightMax, `${T.name.padEnd(5)} skis straight down for 2 s from the start: the torso turns at most ${most.toFixed(1)}° (≤ ${LIMITS.straightMax})`);
}
for (const hz of [60, 120]) for (const key of Object.keys(TRAILS)) {   // full circles, each way
  const T = TRAILS[key], DT = 1/hz;
  let most = 0, broken = false;
  for (const way of [1, -1]) {
    globalThis.s = newState(T);
    for (let t = 0; t < 8 && s.y < T.len - 5; t += DT) {
      const want = t > 1 && t < 4 ? s.h + way*40*R : s.idealWant;
      s.pitch = pitchAt(T, s.y); idealStep(T, s, want, s.pitch, ROT_RATE*R, DT);
      if (Math.abs(s.x) > TRAIL_W/2 - 0.6) s.x = Math.sign(s.x)*(TRAIL_W/2 - 0.6);
      const t0 = s.torso; stepIdeal(DT); stepBody(DT);
      if (!Number.isFinite(s.torso)) broken = true;
      most = Math.max(most, Math.abs(wrap(s.torso - t0))*D);
    }
  }
  const lim = ROT_RATE*DT + 0.01;
  row(!broken && most <= lim, `${hz} Hz ${T.name.padEnd(5)} full circles: the torso moves at most ${most.toFixed(2)}° in a frame (≤ ${lim.toFixed(2)})${broken ? ', not a number' : ''}`);
}
for (const hz of [60, 120, 144, 30, 'uneven']) for (const key of Object.keys(TRAILS)) {   // skis held still
  const T = TRAILS[key];
  const settled = {}; let settleMore = 0, atStop = 0;
  let travel = 0, settle = 0, fastest = 0, back = 0, gap = 0, holdMin = Infinity, holdMax = 0, never = 0, ease = 0, stall = 0, creepHold = Infinity, wobble = 0, launchMax = 0, againstS = 0;
  // [where the wheel goes (null: it stays), whether the torso should stay where it is, a held traverse,
  //  { eases: it must ease back, nudge: the skis are pulled back as they stop, creep: they creep back as they
  //  settle, wobble: a resting hand wobbles the wheel, long: seconds to run (7 if not given) }]
  const cases = [];
  for (const way of [1, -1]) {
    cases.push([t => t > 1 && t < 4 ? s.h + way*40*R : t < 4.5 ? 0 : null, false]);        // circles, then the fall line held
    cases.push([t => t > 1 && t < 3.5 ? s.h + way*40*R : t < 4 ? way*90*R : null, false]); // circles, then across the hill
    // turned on through straight up the hill (this way round, at a set speed) and held: it stays where it is
    const round = (to, rate) => (t, wheel, DT) => t < 2 ? s.idealWant : s.h + clamp(to - s.h, -rate*R*DT, rate*R*DT);
    for (const rate of [2400, 90, 45]) for (const past of [1, 6, 20, 54, 60, 80]) cases.push([round(way*(180 + past)*R, rate), true, false, { eases: true, long: 12 }]);
    cases.push([round(way*280*R, 2400), false]);                                             // on round, 80° from the next fall line
    for (const hold of [30, 60, 90, 120]) cases.push([t => t < 2 ? s.idealWant : way*hold*R, false, true]);   // a held traverse
    for (const keyT of [0.3, 0.8]) cases.push([(t, wheel, DT) => t < 2 ? s.idealWant : t < 2 + keyT ? wheel + way*90*R*DT : null, false]);   // an arrow key, released
    // a quick 40° turn, pulled back c° as it stops
    for (const rate of [150, 90]) for (const c of [0.25, 1, 2, 5]) {
      const opt = { nudge: true, at: null }; let to = null;   // at: when the wheel got there
      cases.push([(t, wheel, DT) => { if (t < 2) return s.idealWant;
        if (to === null) to = s.h + way*40*R;
        if (opt.at === null && Math.abs(wheel - to) < 1e-9) opt.at = t;
        return opt.at === null ? s.h + clamp(to - s.h, -rate*R*DT, rate*R*DT) : to - way*c*R; }, false, false, opt]);
    }
    // held across the hill (55° and 70°) while a resting hand wobbles the wheel ±0.2-1° at 60 pointer events a second
    for (const hold of [55, 70]) {
      let j = hold*7 + (way > 0 ? 1 : 2), ev = -1, n = 0;
      const rnd = () => { j = (j*16807) % 2147483647; return (j - 1)/2147483646; };
      cases.push([t => { if (t < 2) return s.idealWant; if (t < 3) return way*hold*R;
        const e = Math.floor(t*60); if (e !== ev) { ev = e; n = (rnd() < 0.5 ? -1 : 1)*(0.2 + 0.8*rnd()); }
        return (way*hold + n)*R; }, false, false, { wobble: true }]);
    }
    // a slow turn (30°/s) from 20° one side to 50° the other, then held, the hand still or resting on the wheel and
    // wobbling it ±0.3° or ±1° at 60 pointer events a second: how far the torso is from its aim from 0.5 s after
    // the skis stop (mean), with the wobble against with the hand still
    for (const amp of [0, 0.3, 1]) {
      let j = 99 + amp*10 + (way > 0 ? 1 : 2), ev = -1, n = 0;
      const rnd = () => { j = (j*16807) % 2147483647; return (j - 1)/2147483646; };
      const opt = { settle: amp, way, at: null, long: 10 }; let to = null;
      cases.push([(t, wheel, DT) => { if (t < 2) return s.idealWant; if (t < 3) return -way*20*R;
        if (to === null) to = way*50*R;
        if (opt.at === null) { if (Math.abs(wheel - to) < 1e-9) opt.at = t; else return wheel + clamp(to - wheel, -30*R*DT, 30*R*DT); }
        const e = Math.floor(t*60); if (amp && e !== ev) { ev = e; n = (rnd()*2 - 1)*amp; }
        return to + n*R; }, false, false, opt]);
    }
    // a quick 40° turn (150°/s), the skis then creeping back at c°/s for n frames as they settle (moving, but too
    // slowly and briefly to count as a reversal)
    for (const [c, n] of [[3, 1], [4, 1], [2.5, 2]]) {
      const opt = { creep: true, at: null, way }; let k = 0, to = null;
      cases.push([(t, wheel, DT) => { if (t < 2) return s.idealWant;
        if (to === null) to = s.h + way*40*R;
        if (opt.at === null) { if (Math.abs(wheel - to) < 1e-9) opt.at = t; else return s.h + clamp(to - s.h, -150*R*DT, 150*R*DT); }
        return k++ < n ? wheel - way*c*R*DT : null; }, false, false, opt]);
    }
  }
  // how far the torso is from where it aims (the next apex, held between the fall line and 70% of the skis' angle,
  // and within MAX_SEP of them), in degrees; 0 with no line
  const aimAt = () => { if (s.apexDir === null) return null;
    const F = 2*Math.PI*Math.round(s.h/(2*Math.PI)), rel = s.h - F;
    const sep = MAX_SEP - HOLD*R;
    return s.torso + wrap(clamp(F + clamp(wrap(s.apexDir - F), Math.min(0, SHARE*rel), Math.max(0, SHARE*rel)), s.h - sep, s.h + sep) - s.torso); };
  const offAim = () => { const a = aimAt(); return a === null ? 0 : Math.abs(a - s.torso)*D; };
  for (const [aim, stays, traverse, opt = {}] of cases) {
    globalThis.s = newState(T);
    const step = hz === 'uneven' ? uneven() : () => 1/hz;
    let wheel = 0, moved = 0, still = 0, lastWay = 0, held = null, prevRate = 0, pulled = null, pause = 0, smooth = 0;
    const gaps = [], launch = launcher();
    for (let t = 0; t < (opt.long || 7) && s.y < T.len - 5;) {
      const DT = step();
      let want = aim(t, wheel, DT); want = want === null ? wheel : s.h + wrap(want - s.h);
      wheel += clamp(want - wheel, -360*R*DT, 360*R*DT);
      s.pitch = pitchAt(T, s.y); const h0 = s.h, t0 = s.torso;
      idealStep(T, s, wheel, s.pitch, ROT_RATE*R, DT);
      if (Math.abs(s.x) > TRAIL_W/2 - 0.6) s.x = Math.sign(s.x)*(TRAIL_W/2 - 0.6);
      stepIdeal(DT); stepBody(DT);
      t += DT;
      if (s.v*3.6 >= T.target*FALL_X) break;
      if (opt.nudge && opt.at !== null && pulled === null && Math.sign(s.h - h0) === -lastWay) pulled = t;   // the pull-back
      if (Math.abs(s.h - h0) > 1e-9) lastWay = Math.sign(s.h - h0);
      still = Math.abs(s.h - h0) < 1e-9 ? still + DT : 0;
      const signed = (s.torso - t0)/DT*D, rate = Math.abs(signed), off = offAim(), skis = (s.h - h0)/DT*D;
      smooth += (skis - smooth)*(1 - Math.exp(-DT/0.08));   // the skis' turn of the last moment (PLAN: smoothed over 0.08 s)
      if (opt.wobble && t >= 5) { gaps.push(off); opt.n = (opt.n || 0) + 1; if (Math.abs(wrap(s.h - s.torso)) >= MAX_SEP - 0.01*R) opt.stop = (opt.stop || 0) + 1; }   // on the hard stop
      if (opt.settle !== undefined && opt.at !== null && t - opt.at > 0.5) { opt.gap = (opt.gap || 0) + off*DT; opt.span = (opt.span || 0) + DT; }
      if (t > 2) {
        launch.step(t, signed, skis, DT);
        // its own turning (not carried) against the skis' turn of the last moment
        if (rate > Math.abs(skis) + 3 && signed*smooth < 0) againstS = Math.max(againstS, rate);
        // after the pull-back, for 2 s: the longest it is more than 2° from its aim without turning toward it at 6°/s or
        // more (a pause that lasts to the end of those 2 s counts)
        if (pulled !== null && t - pulled <= 2 + 1e-9) {
          const a = aimAt(), going = a === null || off <= 2 || (s.torso - t0)*Math.sign(a - t0)/DT*D >= 6;
          pause = going ? 0 : pause + DT; stall = Math.max(stall, pause);
        }
      }
      if (t > 2 && still > 0) {
        moved += Math.abs(s.torso - t0)*D; fastest = Math.max(fastest, rate);
        ease = Math.max(ease, (rate - (signed*prevRate > 0 ? Math.abs(prevRate) : 0))/DT);   // speeding up (from rest, or turning the other way) with the skis still
        if (still >= LIMITS.settleAfter) settle = Math.max(settle, rate);
        if (!opt.nudge && !opt.creep && !opt.wobble && !opt.settle && (s.torso - t0)*lastWay < 0) back = Math.max(back, rate);   // back against the skis' last turn
        if (stays && held === null && (s.torso - t0)*lastWay < -1e-6) held = still - DT;   // how long it held before easing back
        if (opt.creep && held === null && t > opt.at && (s.torso - t0)*opt.way < -1e-6) held = t - DT - opt.at;   // held through the creep
      }
      prevRate = signed;
    }
    launchMax = Math.max(launchMax, launch.worst);
    if (gaps.length) { gaps.sort((a, b) => a - b); wobble = Math.max(wobble, gaps[Math.floor(gaps.length/2)]); }
    if (opt.creep && held !== null) creepHold = Math.min(creepHold, held);
    if (opt.wobble) atStop = Math.max(atStop, 100*(opt.stop || 0)/opt.n);
    if (opt.settle !== undefined) { const mean = opt.gap/opt.span; if (!opt.settle) settled[opt.way] = mean; else settleMore = Math.max(settleMore, mean - settled[opt.way]); }
    // turned past straight up the hill: it must ease back, all the way to MAX_SEP from the skis (where it aims then)
    if (stays) { travel = Math.max(travel, moved); if (held !== null) { holdMin = Math.min(holdMin, held); holdMax = Math.max(holdMax, held); }
      if (opt.eases && Math.abs(wrap(s.h - s.torso))*D < MAX_SEP*D - HOLD - 1) never++; }
    if (traverse && still > 3 && s.apexDir !== null) gap = Math.max(gap, offAim());   // held still for 3 s or more: it has settled where it aims
  }
  const rate = TORSO_RATE*D + 0.5;
  row(travel <= LIMITS.stillTravel && settle <= LIMITS.settleRate && back <= LIMITS.backRate && fastest <= rate && gap <= LIMITS.settleGap &&
      holdMin >= LIMITS.hold[0] - 1e-9 && holdMax <= LIMITS.hold[1] && !never && ease <= LIMITS.ease && stall <= LIMITS.stall + 1e-9 && creepHold >= LIMITS.hold[0] - 1e-9 &&
      wobble <= LIMITS.settleGap && launchMax <= LIMITS.launch && againstS <= LIMITS.againstSmooth && settleMore <= LIMITS.wobbleSettle && atStop <= LIMITS.atStop,
    `${hz === 'uneven' ? 'uneven' : hz + ' Hz'} ${T.name.padEnd(5)} skis held still (after circles, past straight uphill, in a traverse, after an arrow key, after a pull-back, through a creep, with a wobbling hand): back against their last turn at most ${back.toFixed(1)}°/s (≤ ${LIMITS.backRate}); once still for ${LIMITS.settleAfter} s at most ${settle.toFixed(1)}°/s (≤ ${LIMITS.settleRate}); at most ${Math.round(fastest)}°/s at all (≤ ${Math.round(rate)}); speeds up at most ${Math.round(ease)}°/s² (≤ ${LIMITS.ease}), own turning beyond its ease ${launchMax.toFixed(1)}°/s (≤ ${LIMITS.launch}); against the skis' turn of the last moment at most ${againstS.toFixed(1)}°/s (≤ ${LIMITS.againstSmooth}); after a pull-back away from its aim, not turning toward it, at most ${stall.toFixed(2)} s (≤ ${LIMITS.stall}); through a creep of the skis holds at least ${creepHold === Infinity ? 'the whole run' : creepHold.toFixed(2) + ' s'} (≥ ${LIMITS.hold[0]}); turned past straight uphill at 45-150°/s, at most ${travel.toFixed(1)}° in all (≤ ${LIMITS.stillTravel}), holding ${holdMin.toFixed(2)}-${holdMax.toFixed(2)} s before it eases back (${LIMITS.hold.join('-')}), ${never} of them not easing back all the way (0); a held traverse settles within ${gap.toFixed(1)}° of its aim, ${wobble.toFixed(1)}° (median) with a wobbling hand (≤ ${LIMITS.settleGap}), on the hard stop ${atStop.toFixed(1)}% of the time (≤ ${LIMITS.atStop}); after a slow turn a wobbling hand keeps it ${settleMore.toFixed(1)}° further from its aim than a still one (mean; ≤ ${LIMITS.wobbleSettle})`);
}
process.exit(failed ? 1 : 0);
