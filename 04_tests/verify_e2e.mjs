import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(ROOT, '03_reference_solution', 'package.json'));
const { chromium } = require('playwright');

function parseArgs() {
  const args = process.argv.slice(2);
  let target = '03_reference_solution';
  let seed = '20261226';
  let strict = false;
  let reportPath = '';
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--target' && args[i + 1]) target = args[++i];
    else if (args[i] === '--seed' && args[i + 1]) seed = args[++i];
    else if (args[i] === '--strict') strict = true;
    else if (args[i] === '--report' && args[i + 1]) reportPath = args[++i];
  }
  return { target, seed, strict, reportPath };
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 4185;
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

async function waitForHttp(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function waitForFrames(p, minDelta = 2, timeoutMs = 6000) {
  const base = await p.evaluate(() => window.__GAME_DEBUG__.getState().frameCount);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const s = await p.evaluate(() => window.__GAME_DEBUG__.getState());
    if (s.frameCount - base >= minDelta) return s;
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error('WebGL frame counter did not advance');
}

async function run() {
  const { target, seed, strict, reportPath } = parseArgs();
  const targetDir = path.resolve(ROOT, target);
  if (!fs.existsSync(path.join(targetDir, 'dist', 'index.html'))) {
    throw new Error(`Missing built dist/index.html in ${targetDir}. Run build first.`);
  }

  const port = await getFreePort();
  const preview = spawn(
    process.execPath,
    [
      path.join(targetDir, 'node_modules/vite/bin/vite.js'),
      'preview',
      '--host',
      '127.0.0.1',
      '--port',
      String(port),
      '--strictPort',
    ],
    { cwd: targetDir, stdio: 'ignore' },
  );

  const url = `http://127.0.0.1:${port}/?seed=${encodeURIComponent(seed)}`;
  const reqResults = {
    'REQ-01': { passed: false, detail: '' },
    'REQ-02': { passed: false, detail: '' },
    'REQ-03': { passed: false, detail: '' },
    'REQ-04': { passed: false, detail: '' },
    'REQ-05': { passed: false, detail: '' },
  };

  let browser;
  try {
    await waitForHttp(url);
    const macChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
    const launchOpts = {
      headless: true,
      args: [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-webgl',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
      ],
    };
    if (!fs.existsSync(chromium.executablePath()) && fs.existsSync(macChrome))
      launchOpts.executablePath = macChrome;
    browser = await chromium.launch(launchOpts);

    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const consoleErrors = [];
    const pageErrors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });
    page.on('pageerror', (e) => pageErrors.push(String(e)));

    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);

    const dbgReady = await page.evaluate(() => Boolean(window.__GAME_DEBUG__));
    if (!dbgReady) throw new Error('window.__GAME_DEBUG__ missing');

    const state = () => page.evaluate(() => window.__GAME_DEBUG__.getState());
    const press = async (k) => {
      await page.keyboard.press(k);
      if (k === 'r' && (await page.locator('#resetDialog').isVisible())) await click('resetNow');
    };
    const click = (id) => page.locator('#' + id).click({ timeout: 5000 });
    const point = (x, z) =>
      page.evaluate(([x, z]) => window.__GAME_DEBUG__.getGridCellScreenPos(x, z), [x, z]);
    async function cell(x, z) {
      const p = await point(x, z);
      await page.mouse.click(p.x, p.y);
    }
    async function build(f, x, z) {
      const before = await state();
      await click(f);
      await cell(x, z);
      const s = await state();
      assert.equal(s.towers.length, before.towers.length + 1, 'Build ' + [f, x, z] + ' ' + s.lastNotice);
      assert.equal(s.gold, before.gold - { rapid: 50, laser: 75, frost: 65, splash: 85 }[f]);
    }
    async function until(fn, timeout = 28000) {
      const end = Date.now() + timeout;
      do {
        const s = await state();
        if (fn(s)) return s;
        await page.waitForTimeout(45);
      } while (Date.now() < end);
      const s = await state();
      throw Error('Timeout ' + fn + ' at ' + JSON.stringify([s.wave, s.phase, s.lives, s.lastNotice]));
    }
    const shot = async (name) => {
      await waitForFrames(page, 2);
      await page.screenshot({ path: path.join(ROOT, 'docs/screenshots', name + '.png') });
    };
    const first = await state();
    assert.match(first.glBackend, /webgl/i);
    assert.deepEqual([...pageErrors, ...consoleErrors], []);
    if (first.pathLength === 0 && /starter/.test(target)) {
      assert.equal(first.lives, 20);
      assert.equal(first.gold, 260);
      assert.equal(first.towers.length, 0);
      throw Error('EXPECTED_STARTER_FAILURE: REQ-01 pathLength=0, expected 12');
    }
    assert.equal(first.pathLength, 12);
    await until((s) => s.frameCount > first.frameCount + 3);
    await shot('01_ready');
    const p = await point(5, 4);
    await page.mouse.move(p.x, p.y);
    const hover = await state();
    assert(hover.hoverCanBuild && hover.previewPath.length === 16);
    for (const pair of [
      [2, 1],
      [11, 4],
      [0, 4],
    ]) {
      await cell(...pair);
      const s = await state();
      assert(s.lastNoticeError && s.gold === 260 && !s.towers.length);
    }
    await cell(5, 4);
    await page.waitForSelector('#buy-frost');
    assert.equal((await state()).gold, 260);
    await shot('07_choose');
    await click('buy-frost');
    assert.equal((await state()).gold, 195);
    assert.equal((await state()).pathLength, 16);
    await click('undo');
    assert.equal((await state()).gold, 260);
    assert.equal((await state()).pathLength, 12);
    await cell(3, 3);
    await click('buy-laser');
    await cell(3, 3);
    await shot('08_upgrade');
    await click('level');
    assert.equal((await state()).towers[0].level, 2);
    await cell(3, 3);
    await click('sell');
    assert.equal((await state()).gold, 100);
    await click('sell');
    assert.equal((await state()).gold, 212);
    await press('r');
    await build('rapid', 4, 3);
    await cell(5, 3);
    assert.notEqual((await state()).oreTarget, null);
    await click('btn-wave');
    const mined = await until((s) => s.oreIncome === 35, 10000);
    assert(!mined.obstacles.some(([x, z]) => x === 5 && z === 3));
    assert.equal(mined.gold, 260 - 50 + mined.goldEarned + 35);
    await press('p');
    await build('frost', 5, 3);
    await click('restart');
    await click('retry');
    const restored = await waitForFrames(page, 2);
    assert.equal(restored.gold, 210);
    assert.equal(restored.phase, 'ready');
    assert.equal(restored.wave, 0);
    assert.equal(restored.oreIncome, 0);
    assert.equal(restored.towers.length, 1);
    assert.equal(restored.obstacles.length, 8);
    await press('r');
    assert.equal((await state()).oreIncome, 0);
    assert.equal((await state()).obstacles.length, 8);
    console.log('Contextual placement / undo / upgrade / sell / mining passed');
    await build('rapid', 11, 3);
    await click('strongest');
    await build('rapid', 11, 5);
    await cell(10, 4);
    const blocked = await state();
    assert.equal(blocked.towers[0].targetPriority, 'strongest');
    assert(blocked.lastNoticeError && blocked.gold === 160 && blocked.towers.length === 2);
    assert.match(blocked.lastNotice, /堵死/);
    await click('btn-upgrade-tower');
    const upgraded = await state();
    assert.equal(upgraded.gold, 105);
    assert.equal(upgraded.towers[1].level, 2);
    await click('btn-sell-tower');
    await click('btn-sell-tower');
    const sold = await state();
    assert.equal(sold.gold, 178);
    assert.equal(sold.towers.length, 1);
    await press('r');
    await click('btn-wave');
    await until((s) => s.enemies[0]?.x > 1.1);
    await press('p');
    const moving = (await state()).enemies[0];
    const still = await waitForFrames(page, 3);
    assert.equal(still.enemies[0].x, moving.x, 'Pause must freeze the wave');
    await cell(Math.floor(moving.x), Math.floor(moving.z));
    assert.equal((await state()).focusId, moving.id);
    await cell(Math.floor(moving.x), Math.floor(moving.z));
    assert.equal((await state()).focusId, null);
    await click('rapid');
    await cell(Math.floor(moving.x), Math.floor(moving.z));
    const occupied = await state();
    assert(occupied.lastNoticeError && occupied.gold === 260 && occupied.towers.length === 0);
    assert(moving.path.some(([x, z]) => x === 5 && z === 4));
    await build('frost', 5, 4);
    const diverted = await state();
    assert.equal(diverted.pathLength, 16);
    assert.equal(diverted.enemies[0].id, moving.id);
    assert(!diverted.enemies[0].path.some(([x, z]) => x === 5 && z === 4));
    await click('btn-sell-tower');
    await click('btn-sell-tower');
    assert.equal((await state()).pathLength, 12);
    await press('p');
    await until((s) => s.enemies[0]?.x > moving.x + 0.25);
    reqResults['REQ-01'] = {
      passed: true,
      detail:
        'Preview and live route 12 → 16 → 12. Active enemy changed path. Sealing exit rejected at 160 gold. Both endpoints and rock protected.',
    };
    console.log('route ok');
    // Use independent fresh waves to give all tiers identical straight terrain and unit speed.
    const speeds = [];
    for (const speed of [1, 2, 4]) {
      let measurement;
      for (let attempt = 0; attempt < 5; attempt++) {
        await press('r');
        await click('btn-speed-' + speed);
        await click('btn-wave');
        await until((s) => s.enemies.length > 0);
        await waitForFrames(page, 2);
        measurement = await page.evaluate(async () => {
          const get = () => window.__GAME_DEBUG__.getState();
          const a = get(),
            t = performance.now(),
            e = a.enemies.at(-1);
          if (!e) return null;
          await new Promise((done) => {
            const check = () => {
              const elapsed = performance.now() - t;
              const df = get().frameCount - a.frameCount;
              return (elapsed >= 600 && df >= 3) || elapsed >= 2200 ? done() : requestAnimationFrame(check);
            };
            requestAnimationFrame(check);
          });
          const b = get(),
            dt = performance.now() - t,
            other = b.enemies.find((v) => v.id === e.id);
          if (!other || b.frameCount - a.frameCount < 3) return null;
          return {
            ms: Math.round(dt),
            cells: +(other.x - e.x).toFixed(3),
            perSecond: +(((other.x - e.x) * 1000) / dt).toFixed(2),
          };
        });
        if (measurement && Math.abs(measurement.perSecond / (2.4 * speed) - 1) < 0.32) break;
      }
      assert(measurement && measurement.cells > 0);
      speeds.push(measurement);
    }
    console.log('travel', speeds);
    assert(
      speeds[1].perSecond > speeds[0].perSecond * 1.35 && speeds[2].perSecond > speeds[1].perSecond * 1.35,
    );
    // Isolate the chilled multiplier with identical Scout targets and tower level.
    const ratios = {};
    for (const f of ['laser', 'splash']) {
      const damages = [];
      for (const chilled of [false, true]) {
        await press('r');
        if (chilled) await build('frost', 1, 3);
        await build(f, 4, 3);
        await click('btn-speed-2');
        await click('btn-wave');
        const sample = (s) =>
          s.damageSamples.find(
            (d) => d.family === f && d.chilled === chilled && d.enemyType === 'scout' && d.towerLevel === 1,
          );
        const s = await until(sample, 9000);
        damages.push(sample(s).damageDealt);
      }
      assert(Math.abs(damages[1] / damages[0] - 1.35) < 0.001);
      ratios[f] = damages;
    }
    console.log('damage', ratios);
    const checkEnd = async (s, phase) => {
      assert.equal(s.phase, phase);
      const dom = await page.evaluate(() =>
        ['title', 'wave', 'lives', 'kills', 'gold', 'leaked', 'score'].map(
          (k) => document.getElementById('end-' + k).textContent,
        ),
      );
      assert.deepEqual(
        dom,
        [phase.toUpperCase(), s.wave + ' / 10', s.lives, s.kills, s.goldEarned, s.leaked, s.score].map(
          String,
        ),
      );
      assert.equal(s.score, s.kills * 25 + s.lives * 50 + s.gold);
      assert.equal(s.enemies.length + s.projectileCount, 0);
      assert.deepEqual(s.sceneEntityCounts, { towers: s.towers.length, enemies: 0, projectiles: 0, vfx: 0 });
      if (phase === 'defeat') {
        await click('replay');
        const again = await waitForFrames(page, 2);
        assert.equal(again.wave, s.wave - 1);
        assert(again.lives > 0 && again.towers.length === 1 && again.phase === 'ready');
        await click('btn-speed-4');
        await click('btn-wave');
        await until((v) => v.phase === 'defeat');
        const repeated = await waitForFrames(page, 2);
        assert.equal(repeated.score, s.score);
        assert.equal(repeated.leaked, s.leaked);
      }
      await click('btn-end-restart');
      const r = await waitForFrames(page, 2);
      for (const k of [
        'lives',
        'wave',
        'phase',
        'gold',
        'goldEarned',
        'totalSpent',
        'speed',
        'paused',
        'autoWave',
        'towers',
        'enemies',
        'projectileCount',
        'sceneEntityCounts',
        'kills',
        'leaked',
        'path',
        'damageSamples',
      ])
        assert.deepEqual(r[k], first[k], k);
    };
    await press('r');
    await click('btn-speed-4');
    const plan = JSON.parse(fs.readFileSync(path.join(ROOT, '04_tests/strategy.json'), 'utf8'));
    let victory;
    const waves = [];
    for (const [i, list] of plan.entries()) {
      for (const action of list) {
        if (Array.isArray(action)) {
          await build(...action);
          continue;
        }
        const before = await state(),
          t = before.towers.find((v) => v.id === action);
        await cell(t.gx, t.gz);
        await click('btn-upgrade-tower');
        const s = await state();
        assert.equal(s.towers.find((v) => v.id === action).level, 2);
        assert.equal(before.gold - s.gold, { rapid: 55, laser: 85, frost: 70, splash: 95 }[t.family]);
      }
      if (i === 0) await shot('02_diversion');
      if (i === 6 || i === 9) await click('btn-speed-1');
      await click('btn-wave');
      if (i === 6 || i === 9) {
        await until((s) => (i === 9 ? s.enemies.some((e) => e.type === 'boss') : s.enemies.length >= 4));
        await shot(i === 6 ? '03_combat' : '04_boss');
        await click('btn-speed-4');
      }
      const s = await until((s) => s.wave === i + 1 && s.phase !== 'wave');
      console.log('wave', s.wave, s.lives, s.gold, s.kills);
      assert(s.lives > 0 && s.goldEarned > 0);
      assert.equal(s.gold, 260 + s.goldEarned - s.totalSpent);
      waves.push({
        wave: s.wave,
        kills: s.kills,
        lives: s.lives,
        gold: s.gold,
        route: s.pathLength,
        towers: s.towers.length,
      });
      victory = s;
    }
    assert.equal(victory.wave, 10);
    assert.equal(victory.kills + victory.leaked, 112);
    assert.equal(new Set(victory.towers.map((t) => t.family)).size, 4);
    await shot('05_victory');
    await checkEnd(await state(), 'victory');
    reqResults['REQ-02'] = {
      passed: true,
      detail:
        'Local shop, undo, two-click sale, focus, ore reward, reuse of cleared tile. 4 tower families, exact upgrades and refund 73 on 105. Same-level Scout damage [normal,chilled].',
      ratios,
    };
    reqResults['REQ-03'] = {
      passed: true,
      speeds,
      waves,
      detail: '1x,2x,4x travel. All 10 waves with gold ledger reconciled.',
    };
    await build('rapid', 9, 3);
    await click('btn-autowave');
    await click('btn-speed-2');
    await click('btn-wave');
    await until((s) => s.enemies.length >= 2 && s.projectileCount >= 1);
    await click('btn-speed-4');
    await until((s) => s.phase === 'defeat', 60000);
    await shot('06_defeat');
    const defeat = await state();
    assert(defeat.lives === 0 && defeat.leaked > 0);
    await checkEnd(defeat, 'defeat');
    reqResults['REQ-04'] = {
      passed: true,
      detail: 'Both six-field summaries, score formula, checkpoint restoration and repeated defeat verified.',
      victory: { lives: victory.lives, kills: victory.kills, score: victory.score },
      defeat: { wave: defeat.wave, lives: defeat.lives, leaked: defeat.leaked },
    };
    await page.setViewportSize({ width: 390, height: 844 });
    await waitForFrames(page, 4);
    await cell(11, 8);
    await page.waitForSelector('#buy-laser');
    const box = await page.locator('#popup').boundingBox();
    assert(box.x >= 0 && box.x + box.width <= 390 && box.y >= 0 && box.y + box.height <= 844);
    await click('dismiss');
    assert.equal((await state()).gold, 260);
    await waitForFrames(page, 4);
    await build('rapid', 5, 4);
    assert(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth === 390 &&
          document.querySelector('aside').scrollHeight <= document.querySelector('aside').clientHeight + 1,
      ),
    );
    assert.deepEqual([...consoleErrors, ...pageErrors], []);
    reqResults['REQ-05'] = {
      passed: true,
      detail:
        'WebGL frames advanced. Combat cleanup and full reset after both endings. Touch-size viewport placement.',
      consoleErrors,
      pageErrors,
    };
    const report = {
      target,
      seed,
      strict,
      timestamp: new Date().toISOString(),
      node: process.version,
      browser: browser.version(),
      all_passed: Object.values(reqResults).every((r) => r.passed),
      requirements: reqResults,
    };
    if (reportPath) fs.writeFileSync(path.resolve(ROOT, reportPath), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify(report, null, 2));
    assert(report.all_passed);
  } finally {
    await browser?.close();
    preview.kill();
  }
}
run().catch((err) => {
  console.error('E2E_FAIL:', err);
  process.exitCode = 1;
});
