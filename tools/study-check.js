#!/usr/bin/env node
// Checks the study panel in every game: pausing opens it at "now" with a caption for the skis and the body,
// the arrows and ◀ ▶ step through the recorded frames (the picture, the control and the caption follow),
// Labels hides the caption, Resume puts the live frame back. In the four scored games it then makes the
// skier fall and checks Look at the fall: the Fell card offers it, it opens on the frame the fall was judged
// on, steps on into the crash (the caption gives the cause) and back before the fall, and Esc returns to
// the card. About a minute; a phone-sized window.
//
//   node tools/study-check.js                 every game
//   node tools/study-check.js rotary          one game (its folder name)
//
// Needs Playwright's Chromium, like tools/smoke-test.js. Exit code: 0 pass, 1 a check failed.
'use strict';

const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..');
// how each game is steered before the pause (key, ms), and how its skier is made to fall:
// keys pressed each round until the Fell card shows ('wait' waits; once: presses them in the first round only)
const GAMES = {
  'edge-rate':  { steer:['ArrowRight', 700], fall:'Shift+ArrowRight,Shift+ArrowLeft,Shift+ArrowRight,Shift+ArrowLeft' },
  'rotary':     { steer:['ArrowRight', 700], fall:'once:ArrowLeft,ArrowLeft,ArrowLeft' },   // back to the fall line, then speed builds
  'fore-aft':   { steer:['ArrowRight', 250], fall:'Shift+ArrowRight,Shift+ArrowRight' },
  'ski-to-ski': { steer:['ArrowRight', 700], fall:'Shift+ArrowLeft,Shift+ArrowLeft,Shift+ArrowLeft' },
  'pressure':   { steer:['d', 700], fall:null },                                            // a sandbox: no falls
};

async function checkGame(browser, g, spec, check) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true });
  await ctx.route(/fonts\./, r => r.abort());
  const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(pathToFileURL(path.join(ROOT, g, 'index.html')).href);
  await pg.waitForTimeout(250);
  const st = () => pg.evaluate(() => {
    const $ = id => document.getElementById(id);
    const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width*b.height - a.width*a.height)[0];
    const r = $('study').getBoundingClientRect(), cr = c.getBoundingClientRect();
    return { study: !$('study').hidden, time: $('stTime').textContent, skis: $('stSkis').textContent,
             body: $('stBody').hidden ? null : $('stBody').textContent, back: $('stBack').disabled, fwd: $('stFwd').disabled,
             ctl: +document.querySelector('[role="slider"]').getAttribute('aria-valuenow'), pic: c.toDataURL(),
             bar: !$('pausebar').hidden, title: $('pbTitle').textContent, resume: $('resume').textContent,
             overlay: !$('overlay').hidden, why: !$('stWhy').hidden,
             inside: r.left >= cr.left - 1 && r.right <= cr.right + 1 && r.top >= cr.top - 1 && r.bottom <= cr.bottom + 1 };
  });
  const press = async (k, ms) => {
    const [m, key] = k.includes('+') ? k.split('+') : [null, k];
    if (m) await pg.keyboard.down(m);
    await pg.keyboard.down(key); await pg.waitForTimeout(ms); await pg.keyboard.up(key);
    if (m) await pg.keyboard.up(m);
  };

  await pg.keyboard.press('Enter'); await pg.waitForTimeout(300);
  await press(...spec.steer); await pg.waitForTimeout(400);
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(150);
  let x = await st();
  const pausedCtl = x.ctl, pausedPic = x.pic;
  check(g, 'pause opens the study at "now", forward disabled', x.study && x.time === 'now' && x.fwd && !x.back, x.time);
  check(g, 'the caption names the skis and the body', x.skis.startsWith('Skis') && !!x.body && x.body.startsWith('Body'), `${x.skis} | ${x.body}`);
  check(g, 'the panel sits inside the view', x.inside);
  for (let i = 0; i < 15; i++) await pg.keyboard.press('ArrowLeft');
  await pg.waitForTimeout(100);
  x = await st();
  check(g, '← steps back: the time, the picture and the control follow', x.time.startsWith('−') && x.pic !== pausedPic && x.ctl !== pausedCtl, `${x.time}, control ${pausedCtl}→${x.ctl}`);
  await pg.keyboard.press('Shift+ArrowLeft'); await pg.waitForTimeout(80);
  const t10 = (await st()).time;
  await pg.click('#stFwd'); await pg.waitForTimeout(80);
  check(g, 'Shift+← jumps 10 frames, ▶ steps forward', t10 !== x.time && (await st()).time !== t10, `${x.time} → ${t10} → ${(await st()).time}`);
  await pg.click('#stTog'); await pg.waitForTimeout(80);
  x = await st(); check(g, 'Labels hides the caption, the panel stays in the view', !x.why && x.inside);
  await pg.click('#stTog'); await pg.waitForTimeout(80);
  check(g, 'and shows it again', (await st()).why);
  await pg.click('#resume'); await pg.waitForTimeout(30);
  x = await st();
  // Magnitude of Pressure's pads spring back to the middle once running, so allow a little drift there
  check(g, 'Resume puts the live frame back and closes the study', !x.study && !x.bar && Math.abs(x.ctl - pausedCtl) <= (g === 'pressure' ? 3 : 0), `control ${x.ctl} vs ${pausedCtl}`);

  if (spec.fall) {
    let keys = spec.fall; const once = keys.startsWith('once:'); if (once) keys = keys.slice(5);
    for (let n = 0; n < 20 && !(await pg.evaluate(() => !!document.getElementById('look'))); n++) {
      for (const k of (once && n > 0 ? [] : keys.split(','))) k === 'wait' ? await pg.waitForTimeout(400) : await press(k, 250);
      await pg.waitForTimeout(1600);
    }
    const hasLook = await pg.evaluate(() => !!document.getElementById('look') && !document.getElementById('overlay').hidden);
    check(g, 'the Fell card offers Look at the fall', hasLook);
    if (hasLook) {
      await pg.click('#look'); await pg.waitForTimeout(150);
      x = await st();
      check(g, 'Look at the fall: the bar says Fell and Back, no card, the study at "the fall"', x.bar && !x.overlay && x.title === 'Fell' && x.resume === 'Back' && x.time === 'the fall', `${x.title} ${x.resume} ${x.time}`);
      check(g, 'the fall frame names the movement', x.skis.startsWith('Skis') && !!x.body, `${x.skis} | ${x.body}`);
      for (let i = 0; i < 12; i++) await pg.keyboard.press('ArrowRight');
      await pg.waitForTimeout(80);
      x = await st();
      check(g, 'stepping on into the crash gives the cause', x.skis.startsWith('Fell') && x.body === null && x.time.startsWith('+'), `${x.time}: ${x.skis}`);
      for (let i = 0; i < 6; i++) await pg.keyboard.press('Shift+ArrowLeft');
      x = await st(); check(g, 'it reaches back before the fall', x.time.startsWith('−'), x.time);
      await pg.keyboard.press('Escape'); await pg.waitForTimeout(100);
      x = await st(); check(g, 'Esc goes back to the Fell card', !x.study && !x.bar && x.overlay);
      await pg.click('#again'); await pg.waitForTimeout(200);
      x = await st(); check(g, 'Ski again starts a clean run', !x.study && !x.bar && !x.overlay);
    }
  }
  check(g, 'no page errors', !errs.length, errs.join(' | '));
  await ctx.close();
}

async function main() {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch {
    console.error('Playwright is not installed. From the repo root, once:\n  npm install --no-save playwright && npx playwright install chromium');
    return 2;
  }
  const only = process.argv[2];
  if (only && !GAMES[only]) { console.error(`No game "${only}". Games: ${Object.keys(GAMES).join(', ')}`); return 2; }
  const browser = await chromium.launch();
  let failed = 0, passed = 0;
  const check = (g, name, ok, extra = '') => {
    ok ? passed++ : failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'}  ${g.padEnd(10)}  ${name}${extra && !ok ? `  (${extra})` : ''}`);
  };
  try {
    await Promise.all(Object.entries(GAMES).filter(([g]) => !only || g === only).map(([g, spec]) => checkGame(browser, g, spec, check)));
  } finally { await browser.close(); }
  console.log(`\n${passed} passed, ${failed} failed`);
  return failed ? 1 : 0;
}

main().then(code => process.exit(code), e => { console.error(e); process.exit(2); });
