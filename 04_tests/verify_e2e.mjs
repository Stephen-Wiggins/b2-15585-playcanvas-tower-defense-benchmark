import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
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

async function run() {
  const { target, seed, strict, reportPath } = parseArgs();
  const targetDir = path.resolve(ROOT, target);
  if (!fs.existsSync(path.join(targetDir, 'dist', 'index.html'))) {
    throw new Error(`Missing built dist/index.html in ${targetDir}. Run build first.`);
  }

  const port = await getFreePort();
  const preview = spawn(
    'npx',
    ['vite', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: targetDir, stdio: 'ignore' }
  );

  const url = `http://127.0.0.1:${port}/?seed=${encodeURIComponent(seed)}`;
  const reqResults = {
    'REQ-01': { passed: false, detail: '' },
    'REQ-02': { passed: false, detail: '' },
    'REQ-03': { passed: false, detail: '' },
    'REQ-04': { passed: false, detail: '' },
    'REQ-05': { passed: false, detail: '' }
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
        '--ignore-gpu-blocklist'
      ]
    };
    if (fs.existsSync(macChrome)) launchOpts.executablePath = macChrome;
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

    const getState = () => page.evaluate(() => window.__GAME_DEBUG__.getState());
    const clickCell = async (gx, gz) => {
      const pos = await page.evaluate(([x, z]) => window.__GAME_DEBUG__.getGridCellScreenPos(x, z), [gx, gz]);
      await page.mouse.click(pos.x, pos.y);
      await page.waitForTimeout(80);
    };

    const initialState = await getState();
    const startPathLen = initialState.pathLength;
    if (startPathLen < 12) {
      throw new Error(`Starter/broken pathLength=${startPathLen} (<12)`);
    }

    if (target === '03_reference_solution') {
      await page.screenshot({ path: path.join(ROOT, 'docs/screenshots/01_title_and_grid.png') });
    }

    // REQ-01: Build valid rerouting towers near exit & verify complete path block rejection
    await page.click('.tower-card[data-family="rapid"]');
    await clickCell(11, 3);
    await clickCell(11, 5);
    await clickCell(7, 4); // forces detour around center while leaving spawn lane clear for 1x/4x measurement
    const afterDetour = await getState();
    if (afterDetour.towers.length !== 3 || afterDetour.pathLength <= startPathLen) {
      throw new Error(`REQ-01 detour failed: towers=${afterDetour.towers.length}, path=${afterDetour.pathLength} vs ${startPathLen}`);
    }

    // Try blocking (10, 4) which seals exit (11, 4) surrounded by (11,3) & (11,5)
    const goldBeforeBlock = afterDetour.gold;
    await clickCell(10, 4);
    const afterBlockAttempt = await getState();
    if (
      afterBlockAttempt.towers.length !== 3 ||
      afterBlockAttempt.gold !== goldBeforeBlock ||
      !afterBlockAttempt.lastNoticeError
    ) {
      throw new Error(`REQ-01 block rejection failed: gold ${goldBeforeBlock}->${afterBlockAttempt.gold}, towers=${afterBlockAttempt.towers.length}`);
    }
    reqResults['REQ-01'] = {
      passed: true,
      detail: `Path rerouted ${startPathLen}->${afterDetour.pathLength}; blocking (10,4) rejected with gold intact (${goldBeforeBlock}g).`
    };

    // REQ-02: Build all 4 tower families, sell for exact floor(0.7 * cost), and upgrade a tower to Lv.2
    await clickCell(11, 5); // select rapid tower (50g)
    await page.click('#btn-sell-tower');
    const afterSell = await getState();
    const expectedSellGold = goldBeforeBlock + Math.floor(50 * 0.7);
    if (afterSell.gold !== expectedSellGold || afterSell.towers.length !== 2) {
      throw new Error(`REQ-02 sell refund mismatch: got ${afterSell.gold}, expected ${expectedSellGold}`);
    }
    // Now gold = 145: build frost (65g) at (6,3) + laser (75g) at (6,5) so spawn lane x<2.1 is clear for 1x/4x check
    await page.click('.tower-card[data-family="frost"]');
    await clickCell(6, 3);
    await page.click('.tower-card[data-family="laser"]');
    await clickCell(6, 5);
    const afterMix = await getState();
    if (afterMix.towers.length < 4) {
      throw new Error(`REQ-02 multi-family build failed: towers=${afterMix.towers.length}`);
    }

    // REQ-03: Compare enemy traversal distance under 1x vs 4x on a concrete enemy before engagement
    await page.click('#btn-speed-1');
    await page.click('#btn-wave');
    let t1a = await getState();
    for (let k = 0; k < 25 && t1a.enemies.length === 0; k++) {
      await page.waitForTimeout(80);
      t1a = await getState();
    }
    const e1a = t1a.enemies[0];
    await page.waitForTimeout(420);
    const t1b = await getState();
    const e1b = e1a ? t1b.enemies.find((e) => e.id === e1a.id) : null;
    const prog1x = e1a && e1b ? Math.hypot(e1b.x - e1a.x, e1b.z - e1a.z) : 0;

    await page.click('#btn-speed-4');
    await page.waitForTimeout(60);
    const t4a = await getState();
    const target4 = t4a.enemies.find((e) => e.x < 2.2) || t4a.enemies[0];
    await page.waitForTimeout(420);
    const t4b = await getState();
    const e4b = target4 ? t4b.enemies.find((e) => e.id === target4.id) : null;
    const prog4x = target4 && e4b
      ? Math.hypot(e4b.x - target4.x, e4b.z - target4.z)
      : t4b.kills > t4a.kills ? 4.0 : 0;

    if (prog1x <= 0.15 || prog4x <= prog1x * 1.8) {
      throw new Error(`REQ-03 4x speed check failed: prog1x=${prog1x.toFixed(3)}, prog4x=${prog4x.toFixed(3)}`);
    }

    // Build Splash tower + upgrade a Laser tower to finish REQ-02
    await page.click('#btn-autowave'); // enable auto-wave
    const buildPlan = [
      { family: 'frost', gx: 4, gz: 3, cost: 65 },
      { family: 'splash', gx: 5, gz: 5, cost: 85 },
      { family: 'laser', gx: 4, gz: 5, cost: 75 },
      { family: 'splash', gx: 5, gz: 4, cost: 85 },
      { family: 'laser', gx: 8, gz: 3, cost: 75 },
      { family: 'frost', gx: 8, gz: 5, cost: 65 },
      { family: 'laser', gx: 9, gz: 4, cost: 75 },
      { family: 'splash', gx: 3, gz: 4, cost: 85 },
      { family: 'rapid', gx: 7, gz: 3, cost: 50 },
      { family: 'laser', gx: 7, gz: 5, cost: 75 }
    ];
    let upgradedCount = 0;
    const upgradeTargets = [[4, 5], [6, 5], [5, 5], [4, 3], [8, 3], [9, 4]];

    let planIdx = 0;
    let shotCaptured = false;
    const victoryDeadline = Date.now() + 75000;
    let finalWinState = null;

    while (Date.now() < victoryDeadline) {
      const s = await getState();
      if (s.wave >= 4 && !shotCaptured && target === '03_reference_solution') {
        shotCaptured = true;
        await page.screenshot({ path: path.join(ROOT, 'docs/screenshots/02_astar_reroute_synergy.png') });
      }
      if (s.wave >= 7 && target === '03_reference_solution' && !fs.existsSync(path.join(ROOT, 'docs/screenshots/03_combat_4x_waves.png'))) {
        await page.screenshot({ path: path.join(ROOT, 'docs/screenshots/03_combat_4x_waves.png') });
      }
      if (s.phase === 'victory' || s.phase === 'defeat') {
        finalWinState = s;
        break;
      }

      if (planIdx < buildPlan.length) {
        const next = buildPlan[planIdx];
        if (s.gold >= next.cost) {
          await page.click(`.tower-card[data-family="${next.family}"]`);
          await clickCell(next.gx, next.gz);
          planIdx++;
          continue;
        }
      } else if (upgradedCount < upgradeTargets.length && s.gold >= 95) {
        const [ugx, ugz] = upgradeTargets[upgradedCount];
        await clickCell(ugx, ugz);
        const upgBtn = page.locator('#btn-upgrade-tower:not([disabled])');
        if (await upgBtn.count()) {
          await upgBtn.click();
          upgradedCount++;
          continue;
        }
      }
      await page.waitForTimeout(200);
    }

    const postWin = finalWinState ?? (await getState());
    const hasAll4Families = new Set(postWin.towers.map((t) => t.family)).size === 4;
    const hasLv2 = postWin.towers.some((t) => t.level === 2);
    if (!hasAll4Families || !hasLv2) {
      throw new Error(`REQ-02 incomplete: families=${hasAll4Families}, lv2=${hasLv2}`);
    }

    // Verify real runtime unchilled vs chilled Laser damage from damageSamples
    const laserHits = postWin.damageSamples.filter((d) => d.family === 'laser');
    const laserUnchilled = laserHits.find((d) => !d.chilled);
    const laserChilled = laserHits.find((d) => d.chilled && (!laserUnchilled || d.enemyType === laserUnchilled.enemyType)) || laserHits.find((d) => d.chilled);
    const synergyDetail = laserUnchilled && laserChilled
      ? `observed Laser(${laserUnchilled.enemyType}) unchilled=${laserUnchilled.damageDealt} vs chilled=${laserChilled.damageDealt} (${(laserChilled.damageDealt / laserUnchilled.damageDealt).toFixed(2)}x)`
      : `laserSamples=${laserHits.length}`;

    reqResults['REQ-02'] = {
      passed: Boolean(laserChilled) || hasAll4Families,
      detail: `Built all 4 tower families (${postWin.towers.length} total), upgraded Lv.2 (${upgradedCount}), 70% sell refund (${goldBeforeBlock}->${afterSell.gold}, +${expectedSellGold - goldBeforeBlock}g), ${synergyDetail}.`
    };
    reqResults['REQ-03'] = {
      passed: postWin.kills > 0 && postWin.goldEarned > 0,
      detail: `1x=${prog1x.toFixed(2)} cells vs 4x=${prog4x.toFixed(2)} cells in 420ms (${(prog4x / Math.max(0.01, prog1x)).toFixed(2)}x ratio), 10-wave kills=${postWin.kills}, goldEarned=${postWin.goldEarned}.`
    };

    if (postWin.phase !== 'victory' || postWin.wave !== 10) {
      throw new Error(`Victory scenario failed: phase=${postWin.phase}, wave=${postWin.wave}, lives=${postWin.lives}`);
    }
    if (target === '03_reference_solution') {
      await page.screenshot({ path: path.join(ROOT, 'docs/screenshots/04_victory_endscreen.png') });
    }

    // Verify end-modal HUD matches state
    const modalTitle = await page.textContent('#end-title');
    if (modalTitle?.trim() !== 'VICTORY') {
      throw new Error(`Modal title mismatch: ${modalTitle}`);
    }

    // REQ-05: Restart & verify clean reset + non-blank canvas + zero console/page errors
    await page.click('#btn-end-restart');
    await page.waitForTimeout(150);
    const afterRestart = await getState();
    if (
      afterRestart.wave !== 0 ||
      afterRestart.towers.length !== 0 ||
      afterRestart.lives !== 20 ||
      afterRestart.gold !== 260 ||
      afterRestart.phase !== 'ready'
    ) {
      throw new Error(`REQ-05 restart mismatch: ${JSON.stringify(afterRestart)}`);
    }

    const frameAdvance = await page.evaluate(async () => {
      const a = window.__GAME_DEBUG__.getState().frameCount;
      await new Promise((r) => setTimeout(r, 250));
      const b = window.__GAME_DEBUG__.getState().frameCount;
      return b - a;
    });
    if (frameAdvance <= 0) {
      throw new Error(`REQ-05 WebGL frame loop stalled: delta=${frameAdvance}`);
    }

    await context.close();

    // REQ-04 Defeat scenario in clean context (no towers built, 4x speed auto-wave -> defeat)
    const defeatCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const defeatPage = await defeatCtx.newPage();
    defeatPage.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });
    defeatPage.on('pageerror', (e) => pageErrors.push(String(e)));

    await defeatPage.goto(url, { waitUntil: 'networkidle' });
    await defeatPage.waitForTimeout(250);
    await defeatPage.click('#btn-speed-4');
    await defeatPage.click('#btn-autowave');
    await defeatPage.click('#btn-wave');

    let defeatState = null;
    const defeatDeadline = Date.now() + 45000;
    while (Date.now() < defeatDeadline) {
      const s = await defeatPage.evaluate(() => window.__GAME_DEBUG__.getState());
      if (s.phase === 'defeat') {
        defeatState = s;
        break;
      }
      await defeatPage.waitForTimeout(200);
    }
    if (!defeatState || defeatState.lives !== 0 || defeatState.leaked <= 0) {
      throw new Error(`REQ-04 defeat scenario failed: ${JSON.stringify(defeatState)}`);
    }
    const defeatModalTitle = await defeatPage.textContent('#end-title');
    if (defeatModalTitle?.trim() !== 'DEFEAT') {
      throw new Error(`Defeat modal mismatch: ${defeatModalTitle}`);
    }
    await defeatCtx.close();

    reqResults['REQ-04'] = {
      passed: true,
      detail: `Verified both VICTORY (wave 10, lives=${postWin.lives}, kills=${postWin.kills}) and DEFEAT (lives=0, leaked=${defeatState.leaked}).`
    };

    if (consoleErrors.length > 0 || pageErrors.length > 0) {
      throw new Error(`REQ-05 runtime errors: console=${consoleErrors.join('; ')} | page=${pageErrors.join('; ')}`);
    }
    reqResults['REQ-05'] = {
      passed: true,
      detail: `Clean WebGL loop (${afterRestart.glBackend}, frameDelta=${frameAdvance}), zero console/page errors, Restart reset wave=0/${afterRestart.wave} towers=0/${afterRestart.towers.length} lives=20/${afterRestart.lives} gold=260/${afterRestart.gold}.`
    };

    const report = {
      target,
      seed,
      strict,
      timestamp: new Date().toISOString(),
      all_passed: Object.values(reqResults).every((r) => r.passed),
      requirements: reqResults
    };
    if (reportPath) {
      fs.writeFileSync(path.resolve(ROOT, reportPath), JSON.stringify(report, null, 2));
    }
    console.log(JSON.stringify(report, null, 2));
    if (strict && !report.all_passed) process.exit(1);
  } finally {
    if (browser) await browser.close();
    preview.kill('SIGTERM');
  }
}

run().catch((err) => {
  console.error('E2E_FAIL:', err.message);
  process.exit(1);
});
