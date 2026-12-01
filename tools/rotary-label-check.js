#!/usr/bin/env node
// Checks Rotary's study label in a browser: whenever the Body line on screen says "toward the apex ahead", the
// apex the dashes draw (s.apexAt, from the frame being shown) must be on the canvas and at least 8 px below the
// study panel as it is finally laid out, read from the page after the frame is shown (not from the game's own
// check). A simulated skier follows the line exactly; at several window sizes, light and dark, it pauses three
// times and steps back through every recorded frame and forward again; the first pause comes before the panel
// has ever been placed; it turns the labels off and on; and at some sizes it resizes the window while paused at
// each frame that names the apex, without stepping. About 3 minutes.
//
// It plays a copy of rotary/index.html with two test hooks added (the skier following the line, and the shown
// frame's apex in screen pixels), written to a temporary folder; the game itself has no hooks.
//
//   node tools/rotary-label-check.js
// Needs Playwright's Chromium, like tools/smoke-test.js. Exit code: 0 pass, 1 a label names an apex the player
// can't see, 2 the test couldn't run.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const ROOT = path.resolve(__dirname, '..');
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { console.error('Needs Playwright (see tools/smoke-test.js).'); process.exit(2); }

// the copy with its hooks
let src = fs.readFileSync(path.join(ROOT, 'rotary', 'index.html'), 'utf8');
const hook = (anchor, add, before) => {
  if (src.split(anchor).length !== 2) { console.error(`Couldn't find "${anchor.trim()}" once in rotary/index.html`); process.exit(2); }
  src = src.replace(anchor, before ? add + anchor : anchor + add);
};
hook('  if (input.keyDir) input.h += input.keyDir*(input.fast? 240:90)*dt;\n',
     '  if (window.__bot) input.h = s.idealWant*180/Math.PI;   // test hook: follow the line exactly\n');
hook('// the frame in words: where the skis point',
     'window.__peek = () => ({ apex: s.apexAt ? { sx: W/2 + s.apexAt.x*ppm, sy: skierSY() - (s.apexAt.y - s.y)*ppm } : null, W, H });   // test hook\n', true);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rotary-label-'));
fs.writeFileSync(path.join(dir, 'index.html'), src);

// [width, height, trail, colour scheme, seconds before the first pause, resize to while paused]
const RUNS = [[1024, 768, 'Green', 'light', 8, [1024, 600]], [1024, 768, 'Blue', 'dark', 6.5, null], [1280, 800, 'Green', 'light', 9, [1280, 520]],
              [1280, 800, 'Blue', 'light', 7, null], [360, 740, 'Black', 'dark', 5, [740, 360]], [390, 844, 'Green', 'light', 7, null],
              [360, 740, 'Blue', 'light', 6, null], [1440, 900, 'Black', 'dark', 6, [1440, 560]]];

// what the page shows: the Body line, the shown frame's apex, and the panel and canvas as laid out
const look = page => page.evaluate(() => {
  const $ = id => document.getElementById(id), cv = document.querySelector('canvas');
  const pr = $('study').getBoundingClientRect(), cr = cv.getBoundingClientRect(), p = window.__peek();
  const body = $('stBody').hidden ? '' : $('stBody').textContent, top = pr.bottom - cr.top;
  const named = /toward the apex ahead/.test(body);
  const ok = !named || (p.apex && p.apex.sx >= 0 && p.apex.sx <= p.W && p.apex.sy >= top + 8 - 0.5 && p.apex.sy <= p.H);
  return { named, ok, time: $('stTime').textContent, sy: p.apex ? p.apex.sy : null, top, H: p.H, oldest: $('stBack').disabled };
});

const srv = http.createServer((q, r) => fs.readFile(path.join(dir, 'index.html'), (e, d) => {
  if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': 'text/html' }); r.end(d); } }));
srv.listen(0, '127.0.0.1', async () => {
  let failed = 0, browser;
  try {
    browser = await chromium.launch();
    for (const [w, h, trail, scheme, wait, resizeTo] of RUNS) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme }), page = await ctx.newPage();
      const errs = []; page.on('pageerror', e => errs.push(String(e)));
      await page.route(/fonts\.(googleapis|gstatic)/, r => r.abort());
      await page.goto(`http://127.0.0.1:${srv.address().port}/`); await page.waitForTimeout(150);
      await page.getByRole('button', { name: trail, exact: false }).first().click().catch(() => {});
      await page.evaluate(() => { window.__bot = true; });
      await page.getByRole('button', { name: /start/i }).first().click();
      const n = { frames: 0, named: 0, bad: 0 }, bad = [];
      const rec = async what => { const x = await look(page); n.frames++; if (x.named) n.named++;
        if (!x.ok) { n.bad++; if (bad.length < 4) bad.push(`${what} ${x.time}: apex ${x.sy == null ? 'none' : 'at ' + x.sy.toFixed(0) + ' px'}, panel bottom ${x.top.toFixed(0)} px, canvas ${x.H} px`); }
        return x; };
      for (let k = 0; k < 3; k++) {
        await page.waitForTimeout(k ? 2500 : wait*1000);
        await page.keyboard.press('p'); await page.waitForTimeout(120);
        await rec(k ? 'pause' : 'first pause');
        for (let i = 0; i < 160; i++) { await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(6); if ((await rec('back')).oldest) break; }
        for (let i = 0; i < 40; i++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(6); await rec('forward'); }
        await page.click('#stTog'); await page.waitForTimeout(30); await page.click('#stTog'); await page.waitForTimeout(30); await rec('labels off and on');
        if (resizeTo && k === 1) for (let i = 0; i < 60; i++) {
          await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(6);
          if (!(await look(page)).named) continue;
          await page.setViewportSize({ width: resizeTo[0], height: resizeTo[1] }); await page.waitForTimeout(60); await rec(`resized to ${resizeTo.join('×')}`);
          await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(60); await rec('resized back');
        }
        await page.keyboard.press('p'); await page.waitForTimeout(60);
      }
      const ok = !n.bad && !errs.length && n.named > 0;
      if (!ok) failed++;
      console.log(`${ok ? 'ok  ' : 'FAIL'}  ${w}×${h} ${trail} ${scheme}: ${n.frames} frames shown, the label names the apex in ${n.named}, ` +
        `${n.bad} of them under the panel or off the canvas; page errors: ${errs.length ? errs.join(' | ') : 'none'}${bad.length ? '\n        ' + bad.join('\n        ') : ''}`);
      await ctx.close();
    }
  } catch (e) { console.error(e); failed = -1; }
  if (browser) await browser.close();
  srv.close(); fs.rmSync(dir, { recursive: true, force: true });
  process.exit(failed < 0 ? 2 : failed ? 1 : 0);
});
