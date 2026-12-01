#!/usr/bin/env node
// Smoke test for the Ski games. Serves this repo on a local port, opens the home page and
// every game in three setups, and fails if a page throws, scrolls sideways, shows the wrong
// theme, or a game doesn't start, pause or answer its keys and its pointer/touch control.
// A pause must be a freeze frame: the pause bar (#pausebar) shows, no card covers the scene,
// and the picture holds still; its study panel (#study) opens at "now" and ← steps back a frame.
// tools/study-check.js covers the rest of the study panel and Look at the fall.
//
//   node tools/smoke-test.js                  every page, every setup
//   node tools/smoke-test.js --only rotary    one game (its folder name), plus the home page
//   node tools/smoke-test.js --shots DIR      also save a mid-run screenshot of each page
//
// Needs Playwright's Chromium. Cloud sessions already have it. Locally, once, from the repo root:
//   npm install --no-save playwright && npx playwright install chromium
// Exit code: 0 every check passed, 1 a check failed, 2 the test couldn't run.
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT = path.resolve(__dirname, '..');

// Games without the house-style Esc/P pause; every game has one now. Add a game's folder name here
// only if it deliberately has no pause.
const NO_PAUSE = new Set([]);

const SETUPS = [
  { name: 'desktop', options: { viewport: { width: 1100, height: 800 } } },
  { name: 'phone-dark-touch', dark: true, touch: true,
    options: { viewport: { width: 360, height: 740 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, colorScheme: 'dark' } },
  { name: 'storage-blocked', blockStorage: true, options: { viewport: { width: 1100, height: 800 } } },
];

// ---------- arguments ----------
const args = process.argv.slice(2);
const argAfter = flag => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined; };
const only = argAfter('--only');
const shotsDir = argAfter('--shots');

// ---------- structure: every game folder has a home page card and a README row ----------
function findGames() {
  return fs.readdirSync(ROOT, { withFileTypes: true })
    .filter(d => d.isDirectory() && !d.name.startsWith('.') && !d.name.startsWith('_') && d.name !== 'node_modules')
    .filter(d => fs.existsSync(path.join(ROOT, d.name, 'index.html')))
    .map(d => d.name).sort();
}

function checkStructure(games) {
  const problems = [];
  const home = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const cards = [...home.matchAll(/<a class="game" href="([^"]+)"/g)].map(m => m[1].replace(/\/$/, ''));
  for (const g of games) {
    if (!cards.includes(g)) problems.push(`${g}/ has no card on the home page`);
    if (!readme.includes(`](${g}/)`)) problems.push(`${g}/ has no row in README.md`);
  }
  for (const c of cards) if (!games.includes(c)) problems.push(`home page card links to ${c}/, which has no index.html`);
  return problems;
}

// ---------- a static server for the repo, like GitHub Pages ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.md': 'text/markdown; charset=utf-8' };

function serve() {
  const server = http.createServer((req, res) => {
    let p;
    try { p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { res.writeHead(400).end(); return; }
    let file = path.join(ROOT, p);
    if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; }
    fs.stat(file, (err, st) => {
      if (!err && st.isDirectory()) {
        if (!p.endsWith('/')) { res.writeHead(301, { Location: p + '/' }).end(); return; }
        file = path.join(file, 'index.html');
      }
      fs.readFile(file, (err2, data) => {
        if (err2) { res.writeHead(404).end('not found'); return; }
        res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(data);
      });
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// ---------- checks inside a page ----------
const overlayShown = pg => pg.evaluate(() => { const o = document.getElementById('overlay'); return !!o && !o.hidden; });
const pauseShown = pg => pg.evaluate(() => { const b = document.getElementById('pausebar'); return !!b && !b.hidden; });
const gamePicture = pg => pg.evaluate(() => {
  const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
  return c ? c.toDataURL() : '';
});
const sliderValues = pg => pg.$$eval('[role="slider"]', els => els.map(e => e.getAttribute('aria-valuenow')));
const changed = (a, b) => a.some((v, i) => v !== b[i]);

async function checkLayout(pg, setup, when, problems) {
  const r = await pg.evaluate(() => {
    const bg = el => getComputedStyle(el).backgroundColor;
    let c = bg(document.body);
    if (c === 'transparent' || /,\s*0\)$/.test(c)) c = bg(document.documentElement);
    const m = (c.match(/[\d.]+/g) || [255, 255, 255]).map(Number);
    return { overflow: document.documentElement.scrollWidth - window.innerWidth,
             lum: (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255 };
  });
  if (r.overflow > 0) problems.push(`${when}: the page scrolls sideways by ${r.overflow}px`);
  if (setup.dark ? r.lum > 0.4 : r.lum < 0.6) problems.push(`${when}: the background isn't ${setup.dark ? 'dark' : 'light'}`);
}

async function checkCanvas(pg, problems) {
  const blank = await pg.evaluate(() => {
    const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
    if (!c || !c.width || !c.height) return 'there is no game canvas with a size';
    const g = c.getContext('2d');
    if (!g) return null;                        // not a 2D canvas: nothing to sample
    const d = g.getImageData(0, 0, c.width, c.height).data, n = d.length / 4, seen = new Set();
    for (let i = 0; i < 997; i++) {
      const k = 4 * Math.floor(i * n / 997);
      seen.add((d[k] << 16) | (d[k + 1] << 8) | d[k + 2]);
      if (seen.size > 2) return null;
    }
    return 'the game canvas looks blank';
  });
  if (blank) problems.push(blank);
}

// Holds a key for a moment and reports whether any slider's aria-valuenow moved meanwhile.
async function keyMoves(pg, key) {
  const before = await sliderValues(pg);
  await pg.keyboard.down(key);
  await pg.waitForTimeout(400);
  const during = await sliderValues(pg);
  await pg.keyboard.up(key);
  return changed(before, during);
}

// Drags across the top part of the first control, by mouse or by touch, and reports whether
// its aria-valuenow moved while the pointer was down. The top part works for the sliders and
// pads (any point grabs them) and for Rotary's wheel (it turns with the angle around its hub).
async function dragMoves(pg, cdp) {
  const el = await pg.$('[role="slider"]');
  const box = el && await el.boundingBox();
  if (!box) return null;
  const x0 = box.x + box.width / 2, y = box.y + box.height * 0.2, x1 = x0 + box.width * 0.3, steps = 8;
  const before = await sliderValues(pg);
  let during;
  if (cdp) {
    const touch = (type, x) => cdp.send('Input.dispatchTouchEvent',
      { type, touchPoints: x === undefined ? [] : [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
    await touch('touchStart', x0);
    for (let i = 1; i <= steps; i++) { await touch('touchMove', x0 + (x1 - x0) * i / steps); await pg.waitForTimeout(16); }
    await pg.waitForTimeout(100);
    during = await sliderValues(pg);
    await touch('touchEnd');
  } else {
    await pg.mouse.move(x0, y);
    await pg.mouse.down();
    for (let i = 1; i <= steps; i++) { await pg.mouse.move(x0 + (x1 - x0) * i / steps, y); await pg.waitForTimeout(16); }
    await pg.waitForTimeout(100);
    during = await sliderValues(pg);
    await pg.mouse.up();
  }
  return changed(before, during);
}

async function checkGame(pg, setup, game, problems) {
  if (!(await overlayShown(pg))) problems.push('the menu card is not showing on load');

  await pg.keyboard.press('Enter');
  await pg.waitForTimeout(300);
  if (await overlayShown(pg)) { problems.push('Enter on the menu did not start a run'); return; }
  await checkLayout(pg, setup, 'run', problems);

  if (!NO_PAUSE.has(game)) {
    await pg.keyboard.press('Escape');
    await pg.waitForTimeout(150);
    if (!(await pauseShown(pg))) problems.push('Esc did not pause the run (no pause bar)');
    else {
      if (await overlayShown(pg)) problems.push('the pause hides the scene behind a card');
      const before = await gamePicture(pg);
      await pg.waitForTimeout(300);
      if (before !== await gamePicture(pg)) problems.push("the picture doesn't hold still while paused");
      // the study panel: ← steps back a frame, and the picture shows it
      const studyTime = () => pg.evaluate(() => { const p = document.getElementById('study'), t = document.getElementById('stTime'); return p && !p.hidden && t ? t.textContent : null; });
      if (await studyTime() !== 'now') problems.push('pausing does not open the study panel at "now"');
      else {
        await pg.keyboard.press('ArrowLeft');
        // up to a second for the frame to change (80 ms was too short on a busy machine)
        await pg.waitForFunction(() => { const t = document.getElementById('stTime'); return !!t && /^−/.test(t.textContent); }, null, { timeout: 1000 }).catch(() => {});
        if (!/^−/.test(await studyTime() || '')) problems.push("← doesn't step back a frame while paused");
      }
    }
    await pg.keyboard.press('Escape');
    await pg.waitForTimeout(150);
    if (await pauseShown(pg) || await overlayShown(pg)) { problems.push('Esc did not resume the run'); return; }
  }

  const right = await keyMoves(pg, 'ArrowRight');
  const left = await keyMoves(pg, 'ArrowLeft');
  if (!right || !left) problems.push(`the control didn't answer ${!right ? 'ArrowRight' : 'ArrowLeft'}`);

  await pg.waitForTimeout(800);
  await checkCanvas(pg, problems);
  if (shotsDir) await pg.screenshot({ path: path.join(shotsDir, `${setup.name}-${game}.png`) });

  // Last, because a quick drag can make a skier fall and end the run.
  const cdp = setup.touch ? await pg.context().newCDPSession(pg) : null;
  const moved = await dragMoves(pg, cdp);
  if (moved === null) problems.push('no control with role="slider" is on screen');
  else if (!moved) problems.push(`the control didn't answer a ${setup.touch ? 'touch' : 'mouse'} drag`);
}

async function runSetup(browser, setup, pages, base) {
  const ctx = await browser.newContext(setup.options);
  if (setup.blockStorage) {
    await ctx.addInitScript(() => {
      for (const name of ['localStorage', 'sessionStorage']) {
        Object.defineProperty(window, name, { get() { throw new DOMException('Storage is blocked', 'SecurityError'); } });
      }
    });
  }
  const results = [];
  for (const page of pages) {
    const problems = [];
    const pg = await ctx.newPage();
    pg.on('pageerror', e => problems.push(`script error: ${e.message}`));
    pg.on('console', m => { if (m.type() === 'error') problems.push(`console error: ${m.text()}`); });
    // The only outside resource allowed is Google Fonts; answer it with an empty stylesheet so
    // the test runs offline. Anything else outside is a broken house rule.
    await pg.route('**/*', route => {
      const host = new URL(route.request().url()).hostname;
      if (host === '127.0.0.1') return route.continue();
      if (host === 'fonts.googleapis.com') return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
      if (host !== 'fonts.gstatic.com') problems.push(`requests an outside resource: ${route.request().url()}`);
      return route.abort();
    });
    try {
      await pg.goto(base + page, { waitUntil: 'load' });
      await pg.waitForTimeout(300);
      await checkLayout(pg, setup, 'menu', problems);
      if (page) await checkGame(pg, setup, page.replace(/\/$/, ''), problems);
      else if (shotsDir) await pg.screenshot({ path: path.join(shotsDir, `${setup.name}-home.png`) });
    } catch (e) {
      problems.push(`the test itself failed: ${e.message.split('\n')[0]}`);
    }
    await pg.close();
    results.push({ setup: setup.name, page: page || 'home', problems });
  }
  await ctx.close();
  return results;
}

// ---------- main ----------
async function main() {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch {
    console.error('Playwright is not installed. From the repo root, once:\n' +
      '  npm install --no-save playwright && npx playwright install chromium');
    return 2;
  }
  const games = findGames();
  if (only && !games.includes(only)) { console.error(`No game folder "${only}". Games: ${games.join(', ')}`); return 2; }
  if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });
  const pages = ['', ...games.filter(g => !only || g === only).map(g => g + '/')];

  const structure = checkStructure(games);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}/`;
  let browser;
  try {
    browser = await chromium.launch();
    const results = (await Promise.all(SETUPS.map(s => runSetup(browser, s, pages, base)))).flat();

    console.log(`Ski games smoke test: ${pages.length} pages × ${SETUPS.length} setups\n`);
    const w = Math.max(...SETUPS.map(s => s.name.length));
    for (const r of results) {
      console.log(`${r.problems.length ? 'FAIL' : 'ok  '}  ${r.setup.padEnd(w)}  ${r.page}`);
      for (const p of r.problems) console.log(`        - ${p}`);
    }
    console.log(`${structure.length ? 'FAIL' : 'ok  '}  ${'structure'.padEnd(w)}  home page cards and README rows`);
    for (const p of structure) console.log(`        - ${p}`);

    const failed = results.filter(r => r.problems.length).length + (structure.length ? 1 : 0);
    console.log(`\n${results.length + 1 - failed} passed, ${failed} failed`);
    return failed ? 1 : 0;
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}

main().then(code => process.exit(code), e => { console.error(e); process.exit(2); });
