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

async function waitForFrames(p, minDelta = 2, timeoutMs = 6000) {
  const base = await p.evaluate(() => window.__GAME_DEBUG__.getState().frameCount);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const s = await p.evaluate(() => window.__GAME_DEBUG__.getState());
    if (s.frameCount - base >= minDelta) return s;
    await new Promise((r) => setTimeout(r, 80));
  }
  return p.evaluate(() => window.__GAME_DEBUG__.getState());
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
    const startPathJson = JSON.stringify(initialState.path);
    if (startPathLen < 12) {
      throw new Error(`Starter/broken pathLength=${startPathLen} (<12)`);
    }

    if (target === '03_reference_solution') {
      // Hover flank pad (4,3) -> buildable, and hover locked road (5,4) -> non-buildable
      const hoverPos = await page.evaluate(() => window.__GAME_DEBUG__.getGridCellScreenPos(4, 3));
      await page.mouse.move(hoverPos.x, hoverPos.y);
      await page.waitForTimeout(80);
      const hoverState = await getState();
      if (!hoverState.hoverCell || !hoverState.hoverCanBuild || JSON.stringify(hoverState.path) !== startPathJson) {
        throw new Error(`Hover flank preview failed: ${JSON.stringify({ hoverCell: hoverState.hoverCell, canBuild: hoverState.hoverCanBuild, len: hoverState.pathLength })}`);
      }
      const roadHoverPos = await page.evaluate(() => window.__GAME_DEBUG__.getGridCellScreenPos(5, 4));
      await page.mouse.move(roadHoverPos.x, roadHoverPos.y);
      await page.waitForTimeout(80);
      const roadHoverState = await getState();
      if (!roadHoverState.hoverCell || roadHoverState.hoverCanBuild) {
        throw new Error(`Hover road rejection failed: ${JSON.stringify(roadHoverState.hoverCanBuild)}`);
      }
      await page.mouse.move(20, 20);
      await page.screenshot({ path: path.join(ROOT, 'docs/screenshots/01_title_and_grid.png') });
    }

    // Test obstacle rejection at (2,1)
    const obsPos = await page.evaluate(() => window.__GAME_DEBUG__.getGridCellScreenPos(2, 1));
    await page.mouse.click(obsPos.x, obsPos.y);
    await page.waitForTimeout(60);
    const afterObsClick = await getState();
    if (!afterObsClick.lastNoticeError || afterObsClick.towers.length !== 0) {
      throw new Error(`Obstacle (2,1) reject failed: ${JSON.stringify(afterObsClick.lastNotice)}`);
    }

    // REQ-01 part 1: Build flank wing + switch target priority + verify fixed road (5,4) rejection keeps gold & route intact
    await page.click('.tower-card[data-family="rapid"]');
    await clickCell(10, 3);
    await page.click('.prio-btn[data-prio="strongest"]');
    await clickCell(10, 5);
    const afterGateWalls = await getState();
    const firstTower = afterGateWalls.towers.find((t) => t.gx === 10 && t.gz === 3);
    if (!firstTower || firstTower.targetPriority !== 'strongest') {
      throw new Error(`Target priority UI switch failed: ${JSON.stringify(firstTower)}`);
    }
    const goldBeforeRoadClick = afterGateWalls.gold;
    await clickCell(5, 4); // fixed stone road tile MUST be rejected
    const afterRoadAttempt = await getState();
    if (
      afterRoadAttempt.towers.length !== 2 ||
      afterRoadAttempt.gold !== goldBeforeRoadClick ||
      !afterRoadAttempt.lastNoticeError ||
      JSON.stringify(afterRoadAttempt.path) !== startPathJson
    ) {
      throw new Error(`REQ-01 road rejection failed: gold ${goldBeforeRoadClick}->${afterRoadAttempt.gold}, path=${afterRoadAttempt.pathLength}, towers=${afterRoadAttempt.towers.length}`);
    }

    // REQ-02 sell preview: sell (10,5) for exact floor(0.7 * 50) = +35g -> 195g
    await clickCell(10, 5);
    await page.click('#btn-sell-tower');
    const afterSell = await getState();
    const expectedSellGold = goldBeforeRoadClick + Math.floor(50 * 0.7);
    if (afterSell.gold !== expectedSellGold || afterSell.towers.length !== 1 || JSON.stringify(afterSell.path) !== startPathJson) {
      throw new Error(`REQ-02 sell refund mismatch: got ${afterSell.gold}, expected ${expectedSellGold}`);
    }

    // REQ-03: Compare enemy arc traversal distance along fixedPath under 1x vs 2x vs 4x over identical wall-clock windows
    const arcPos = (pts, ex, ez) => {
      let bestDist = Infinity;
      let bestArc = 0;
      let acc = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const ax = pts[i][0] + 0.5;
        const az = pts[i][1] + 0.5;
        const bx = pts[i + 1][0] + 0.5;
        const bz = pts[i + 1][1] + 0.5;
        const segLen = Math.hypot(bx - ax, bz - az) || 1;
        const t = Math.max(0, Math.min(1, ((ex - ax) * (bx - ax) + (ez - az) * (bz - az)) / (segLen * segLen)));
        const px = ax + t * (bx - ax);
        const pz = az + t * (bz - az);
        const d = Math.hypot(ex - px, ez - pz);
        if (d < bestDist) {
          bestDist = d;
          bestArc = acc + t * segLen;
        }
        acc += segLen;
      }
      return bestArc;
    };
    const speedWindowMs = 600;
    const ensureEnemyNearStart = async (btnId) => {
      let s = await getState();
      for (let k = 0; k < 25 && !s.enemies.some((e) => e.x < 7.5); k++) {
        if (s.phase === 'ready' && s.enemies.length === 0) {
          await page.click('#btn-wave');
        }
        await page.waitForTimeout(50);
        s = await getState();
      }
      if (!s.enemies.some((e) => e.x < 7.5)) {
        // Flush any stragglers past exit at 4x so next wave can spawn cleanly near start
        await page.click('#btn-speed-4');
        for (let k = 0; k < 60; k++) {
          s = await getState();
          if (s.phase === 'ready' && s.enemies.length === 0) {
            await page.click('#btn-wave');
            break;
          }
          await page.waitForTimeout(100);
        }
        for (let k = 0; k < 30; k++) {
          s = await getState();
          if (s.enemies.some((e) => e.x < 7.5)) break;
          await page.waitForTimeout(50);
        }
        await page.click(btnId);
        await waitForFrames(page, 2);
        s = await getState();
      }
      return s;
    };
    const measureSpeedWindow = async (btnId) => {
      await page.click(btnId);
      await waitForFrames(page, 2);
      for (let attempt = 0; attempt < 5; attempt++) {
        const sA = await ensureEnemyNearStart(btnId);
        const candidates = sA.enemies.filter((e) => e.x < 7.5);
        const target = candidates.at(-1) || sA.enemies[0];
        const tStart = Date.now();
        await page.waitForTimeout(speedWindowMs);
        const sB = await getState();
        const elapsedMs = Date.now() - tStart;
        const frames = sB.frameCount - sA.frameCount;
        const eB = target ? sB.enemies.find((e) => e.id === target.id) : null;
        if (target && eB && frames >= 2) {
          return {
            prog: arcPos(initialState.path, eB.x, eB.z) - arcPos(initialState.path, target.x, target.z),
            elapsedMs,
            frames
          };
        }
      }
      return { prog: 0, elapsedMs: 0, frames: 0 };
    };

    await page.click('#btn-speed-1');
    await page.click('#btn-wave');
    // Warm up first-enemy shader/mesh creation under software WebGL before timing 4x -> 2x -> 1x
    for (let k = 0; k < 30; k++) {
      const sWarm = await getState();
      if (sWarm.enemies.length > 0) break;
      await page.waitForTimeout(50);
    }
    await waitForFrames(page, 4);
    const m4 = await measureSpeedWindow('#btn-speed-4');
    const m2 = await measureSpeedWindow('#btn-speed-2');
    const m1 = await measureSpeedWindow('#btn-speed-1');
    const prog1x = m1.prog;
    const prog2x = m2.prog;
    const prog4x = m4.prog;

    if (prog1x <= 0.15 || prog2x <= prog1x * 1.35 || prog4x <= prog2x * 1.35) {
      throw new Error(
        `REQ-03 speed scaling failed: 1x=${prog1x.toFixed(3)} (${m1.elapsedMs}ms/${m1.frames}f), 2x=${prog2x.toFixed(3)} (${m2.elapsedMs}ms/${m2.frames}f), 4x=${prog4x.toFixed(3)} (${m4.elapsedMs}ms/${m4.frames}f)`
      );
    }

    // Build Frost (65g) at (4,3) + Laser (75g) at (4,4) + Rapid (50g) at (7,5) IN-FLIGHT and assert route NEVER changes
    await page.click('#btn-autowave');
    await page.click('#btn-speed-1');
    await page.click('.tower-card[data-family="frost"]');
    await clickCell(4, 3);
    await page.click('.tower-card[data-family="laser"]');
    await clickCell(4, 4);
    let preBuild = await getState();
    for (let k = 0; k < 40 && preBuild.enemies.length === 0; k++) {
      await page.waitForTimeout(60);
      preBuild = await getState();
    }
    const movingEnemy = preBuild.enemies[0];
    if (!movingEnemy) throw new Error('REQ-01 no active enemy for immutable route verification');
    await page.click('.tower-card[data-family="rapid"]');
    await clickCell(7, 5);
    const postBuild = await getState();
    const sameEnemy = postBuild.enemies.find((e) => e.id === movingEnemy.id);
    if (
      postBuild.pathLength !== startPathLen ||
      JSON.stringify(postBuild.path) !== startPathJson ||
      (sameEnemy && JSON.stringify(sameEnemy.path) !== JSON.stringify(movingEnemy.path))
    ) {
      throw new Error(`REQ-01 fixed route mutated after building flank towers: pathLen=${postBuild.pathLength}`);
    }
    await page.click('#btn-speed-4');
    reqResults['REQ-01'] = {
      passed: true,
      detail: `Fixed road stayed strictly immutable (${startPathLen} cells) across flank builds/sells and active wave; road tile (5,4) and obstacle (2,1) rejected with gold intact (${goldBeforeRoadClick}g).`
    };

    // Build Splash tower + additional synergy towers flanking S-curve + upgrade Lv.2 to finish REQ-02 & Victory
    const buildPlan = [
      { family: 'frost', gx: 6, gz: 5, cost: 65 },
      { family: 'splash', gx: 3, gz: 3, cost: 85 },
      { family: 'laser', gx: 3, gz: 4, cost: 75 },
      { family: 'splash', gx: 7, gz: 4, cost: 85 },
      { family: 'laser', gx: 8, gz: 5, cost: 75 },
      { family: 'frost', gx: 6, gz: 3, cost: 65 },
      { family: 'laser', gx: 8, gz: 4, cost: 75 },
      { family: 'splash', gx: 6, gz: 4, cost: 85 },
      { family: 'rapid', gx: 4, gz: 5, cost: 50 },
      { family: 'laser', gx: 4, gz: 1, cost: 75 }
    ];
    let upgradedCount = 0;
    const upgradeTargets = [[4, 4], [8, 5], [3, 3], [7, 4], [8, 4], [6, 4]];

    let planIdx = 0;
    let shotCaptured = false;
    let wave7Captured = false;
    const victoryDeadline = Date.now() + 75000;
    let finalWinState = null;

    while (Date.now() < victoryDeadline) {
      const s = await getState();
      if (s.wave >= 4 && !shotCaptured && target === '03_reference_solution') {
        shotCaptured = true;
        await page.screenshot({ path: path.join(ROOT, 'docs/screenshots/02_astar_reroute_synergy.png') });
      }
      if (s.wave >= 7 && !wave7Captured && target === '03_reference_solution') {
        wave7Captured = true;
        await page.screenshot({ path: path.join(ROOT, 'docs/screenshots/03_combat_4x_waves.png') });
      }
      if (s.phase === 'victory' || s.phase === 'defeat') {
        finalWinState = await waitForFrames(page, 2);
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
      }
      if ((planIdx >= 4 || planIdx >= buildPlan.length) && upgradedCount < upgradeTargets.length && s.gold >= 95) {
        const [ugx, ugz] = upgradeTargets[upgradedCount];
        await clickCell(ugx, ugz);
        const curState = await getState();
        if (curState.phase === 'victory' || curState.phase === 'defeat') {
          finalWinState = await waitForFrames(page, 2);
          break;
        }
        const upgBtn = page.locator('#btn-upgrade-tower:not([disabled])');
        if (await upgBtn.count()) {
          try {
            await upgBtn.click({ timeout: 2500 });
            upgradedCount++;
            continue;
          } catch {
            // Wave may end and open victory modal right between hover and click
          }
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

    // Strict same-enemyType & same-towerLevel chilled vs unchilled Laser damage verification (must match 1.35x)
    const laserHits = postWin.damageSamples.filter((d) => d.family === 'laser');
    let pairedUnchilled = null;
    let pairedChilled = null;
    for (const u of laserHits) {
      if (u.chilled) continue;
      const match = laserHits.find(
        (c) => c.chilled && c.enemyType === u.enemyType && c.towerLevel === u.towerLevel
      );
      if (match) {
        pairedUnchilled = u;
        pairedChilled = match;
        break;
      }
    }
    if (!pairedUnchilled || !pairedChilled) {
      throw new Error(`REQ-02 missing same-enemy/same-level Laser chilled comparison sample (${laserHits.length} samples)`);
    }
    const synergyRatio = pairedChilled.damageDealt / pairedUnchilled.damageDealt;
    if (Math.abs(synergyRatio - 1.35) > 0.01) {
      throw new Error(`REQ-02 synergy ratio deviation: ${synergyRatio.toFixed(4)} (${pairedUnchilled.damageDealt} -> ${pairedChilled.damageDealt})`);
    }

    reqResults['REQ-02'] = {
      passed: true,
      detail: `Built all 4 tower families (${postWin.towers.length} total), upgraded Lv.2 (${upgradedCount}), 70% sell refund (${goldBeforeRoadClick}->${afterSell.gold}, +${expectedSellGold - goldBeforeRoadClick}g), Laser Lv.${pairedUnchilled.towerLevel} vs ${pairedUnchilled.enemyType}: unchilled=${pairedUnchilled.damageDealt} vs chilled=${pairedChilled.damageDealt} (${synergyRatio.toFixed(2)}x).`
    };
    reqResults['REQ-03'] = {
      passed: postWin.kills > 0 && postWin.goldEarned > 0,
      detail: `${speedWindowMs}ms equal-window traversal: 1x=${prog1x.toFixed(2)} (${m1.elapsedMs}ms/${m1.frames}f) vs 2x=${prog2x.toFixed(2)} (${m2.elapsedMs}ms/${m2.frames}f, ${(prog2x / prog1x).toFixed(2)}x) vs 4x=${prog4x.toFixed(2)} (${m4.elapsedMs}ms/${m4.frames}f, ${(prog4x / prog1x).toFixed(2)}x) cells; 10-wave kills=${postWin.kills}, goldEarned=${postWin.goldEarned}.`
    };

    if (postWin.phase !== 'victory' || postWin.wave !== 10) {
      throw new Error(`Victory scenario failed: phase=${postWin.phase}, wave=${postWin.wave}, lives=${postWin.lives}`);
    }
    if (target === '03_reference_solution') {
      await page.screenshot({ path: path.join(ROOT, 'docs/screenshots/04_victory_endscreen.png') });
    }

    // Verify ALL 6 victory modal DOM metrics match runtime state verbatim
    const assertEndModalMatches = async (p, expectedTitle, stateSnap) => {
      const m = await p.evaluate(() => ({
        title: document.getElementById('end-title')?.textContent?.trim(),
        wave: document.getElementById('end-wave')?.textContent?.trim(),
        lives: document.getElementById('end-lives')?.textContent?.trim(),
        kills: document.getElementById('end-kills')?.textContent?.trim(),
        gold: document.getElementById('end-gold')?.textContent?.trim(),
        leaked: document.getElementById('end-leaked')?.textContent?.trim(),
        score: document.getElementById('end-score')?.textContent?.trim()
      }));
      if (
        m.title !== expectedTitle ||
        m.wave !== `${stateSnap.wave} / ${stateSnap.totalWaves}` ||
        m.lives !== String(stateSnap.lives) ||
        m.kills !== String(stateSnap.kills) ||
        m.gold !== String(stateSnap.goldEarned) ||
        m.leaked !== String(stateSnap.leaked) ||
        m.score !== String(stateSnap.score)
      ) {
        throw new Error(`End modal mismatch (${expectedTitle}): dom=${JSON.stringify(m)} vs state=${JSON.stringify({ wave: stateSnap.wave, lives: stateSnap.lives, kills: stateSnap.kills, goldEarned: stateSnap.goldEarned, leaked: stateSnap.leaked, score: stateSnap.score })}`);
      }
    };
    await assertEndModalMatches(page, 'VICTORY', postWin);
    if (
      postWin.enemies.length !== 0 ||
      postWin.projectileCount !== 0 ||
      postWin.sceneEntityCounts.enemies !== 0 ||
      postWin.sceneEntityCounts.projectiles !== 0 ||
      postWin.sceneEntityCounts.vfx !== 0
    ) {
      throw new Error(`Victory combat cleanup failed: ${JSON.stringify(postWin.sceneEntityCounts)}`);
    }

    // REQ-05 part 1: Restart & verify clean reset including scene entity counts
    await page.click('#btn-end-restart');
    const afterRestart = await waitForFrames(page, 2);
    if (
      afterRestart.wave !== 0 ||
      afterRestart.towers.length !== 0 ||
      afterRestart.lives !== 20 ||
      afterRestart.gold !== 260 ||
      afterRestart.phase !== 'ready' ||
      JSON.stringify(afterRestart.path) !== startPathJson ||
      afterRestart.enemies.length !== 0 ||
      afterRestart.projectileCount !== 0 ||
      afterRestart.sceneEntityCounts.towers !== 0 ||
      afterRestart.sceneEntityCounts.enemies !== 0 ||
      afterRestart.sceneEntityCounts.projectiles !== 0 ||
      afterRestart.sceneEntityCounts.vfx !== 0
    ) {
      throw new Error(`REQ-05 restart mismatch: ${JSON.stringify(afterRestart)}`);
    }

    const frameAdvance = await page.evaluate(async () => {
      const a = window.__GAME_DEBUG__.getState().frameCount;
      await new Promise((r) => setTimeout(r, 700));
      const b = window.__GAME_DEBUG__.getState().frameCount;
      return b - a;
    });
    if (frameAdvance <= 0) {
      throw new Error(`REQ-05 WebGL frame loop stalled: delta=${frameAdvance}`);
    }

    await context.close();

    // REQ-04 & REQ-05 part 2: Defeat scenario WITH 1 active Rapid tower firing mid-air projectiles & residual enemies!
    const defeatCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const defeatPage = await defeatCtx.newPage();
    defeatPage.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });
    defeatPage.on('pageerror', (e) => pageErrors.push(String(e)));

    await defeatPage.goto(url, { waitUntil: 'networkidle' });
    await defeatPage.waitForTimeout(250);
    await defeatPage.click('.tower-card[data-family="rapid"]');
    const rapidCell = await defeatPage.evaluate(() => window.__GAME_DEBUG__.getGridCellScreenPos(10, 3));
    await defeatPage.mouse.click(rapidCell.x, rapidCell.y);
    await defeatPage.click('#btn-speed-4');
    await defeatPage.click('#btn-autowave');
    await defeatPage.click('#btn-wave');

    let defeatState = null;
    let sawActiveCombat = false;
    const defeatDeadline = Date.now() + 45000;
    while (Date.now() < defeatDeadline) {
      const s = await defeatPage.evaluate(() => window.__GAME_DEBUG__.getState());
      if (s.enemies.length >= 2 && s.projectileCount >= 1) sawActiveCombat = true;
      if (s.phase === 'defeat') {
        defeatState = await waitForFrames(defeatPage, 2);
        break;
      }
      await defeatPage.waitForTimeout(60);
    }
    if (!sawActiveCombat) {
      throw new Error('REQ-05 defeat scenario never observed active enemies + mid-air projectiles before defeat');
    }
    if (!defeatState || defeatState.lives !== 0 || defeatState.leaked <= 0) {
      throw new Error(`REQ-04 defeat scenario failed: ${JSON.stringify(defeatState)}`);
    }
    await assertEndModalMatches(defeatPage, 'DEFEAT', defeatState);
    // Assert residual enemies, mid-air projectiles, and VFX are ALL zero BEFORE clicking Restart!
    if (
      defeatState.enemies.length !== 0 ||
      defeatState.projectileCount !== 0 ||
      defeatState.sceneEntityCounts.enemies !== 0 ||
      defeatState.sceneEntityCounts.projectiles !== 0 ||
      defeatState.sceneEntityCounts.vfx !== 0
    ) {
      throw new Error(`REQ-05 defeat entity cleanup failed before Restart: enemies=${defeatState.enemies.length}, proj=${defeatState.projectileCount}, scene=${JSON.stringify(defeatState.sceneEntityCounts)}`);
    }

    await defeatPage.click('#btn-end-restart');
    const defeatRestarted = await waitForFrames(defeatPage, 2);
    if (
      defeatRestarted.wave !== 0 ||
      defeatRestarted.lives !== 20 ||
      defeatRestarted.gold !== 260 ||
      defeatRestarted.towers.length !== 0 ||
      JSON.stringify(defeatRestarted.path) !== startPathJson ||
      defeatRestarted.enemies.length !== 0 ||
      defeatRestarted.projectileCount !== 0 ||
      defeatRestarted.sceneEntityCounts.towers !== 0 ||
      defeatRestarted.sceneEntityCounts.enemies !== 0 ||
      defeatRestarted.sceneEntityCounts.projectiles !== 0 ||
      defeatRestarted.sceneEntityCounts.vfx !== 0
    ) {
      throw new Error(`REQ-05 post-defeat restart failed: ${JSON.stringify(defeatRestarted)}`);
    }
    await defeatCtx.close();

    reqResults['REQ-04'] = {
      passed: true,
      detail: `Verified VICTORY (wave 10, lives=${postWin.lives}, kills=${postWin.kills}, score=${postWin.score}) and DEFEAT (lives=0, leaked=${defeatState.leaked}, score=${defeatState.score}) with all 6 modal DOM fields matching state.`
    };

    if (consoleErrors.length > 0 || pageErrors.length > 0) {
      throw new Error(`REQ-05 runtime errors: console=${consoleErrors.join('; ')} | page=${pageErrors.join('; ')}`);
    }
    reqResults['REQ-05'] = {
      passed: true,
      detail: `Clean WebGL loop (${afterRestart.glBackend}, frameDelta=${frameAdvance}), zero console/page errors; pre-Restart DEFEAT cleanup (sawActiveCombat=${sawActiveCombat}, scene=${JSON.stringify(defeatState.sceneEntityCounts)}) and Restart reset (wave=0/towers=0/lives=20/gold=260) verified.`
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
