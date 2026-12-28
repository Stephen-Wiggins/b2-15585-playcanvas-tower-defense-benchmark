// Offline regression tests for tower hit testing, wave retries and the small-screen dock.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { existsSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const require = createRequire(new URL('../03_reference_solution/package.json', import.meta.url));
const { chromium } = require('playwright');
const local = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({
  headless: true,
  executablePath: !existsSync(chromium.executablePath()) && existsSync(local) ? local : undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const report = { offsets: [], checkpoints: [], mobile: [], errors: [] };
const screen = (page, name) =>
  page.screenshot({ path: fileURLToPath(new URL('../docs/screenshots/' + name + '.png', import.meta.url)) });
async function load(touch) {
  const p = await browser.newPage({
    viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    hasTouch: touch,
    isMobile: touch,
  });
  p.on('pageerror', (e) => report.errors.push(String(e)));
  p.on('console', (m) => {
    if (m.type() === 'error') report.errors.push(m.text());
  });
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) report.errors.push(r.url());
  });
  p.setDefaultTimeout(12000);
  await p.goto(new URL('../BastionGrid-06573.html', import.meta.url).href);
  await p.waitForFunction(() => window.__GAME_DEBUG__?.getState().frameCount > 3);
  const state = () => p.evaluate(() => window.__GAME_DEBUG__.getState());
  const frames = async () =>
    p.waitForFunction(
      (n) => window.__GAME_DEBUG__.getState().frameCount >= n,
      (await state()).frameCount + 3,
    );
  const click = (id) => (touch ? p.tap('#' + id) : p.click('#' + id));
  const at = async (x, z, dy = 0) => {
    const c = await p.evaluate(([x, z]) => window.__GAME_DEBUG__.getGridCellScreenPos(x, z), [x, z]);
    if (touch) await p.touchscreen.tap(c.x, c.y + dy);
    else await p.mouse.click(c.x, c.y + dy);
  };
  return { p, state, frames, at, click };
}
async function desktop() {
  const { p, at, state, click, frames } = await load(false);
  await at(5, 4);
  await click('buy-frost');
  await frames();
  for (const dy of [-42, -34, -26, -18]) {
    await at(5, 4, dy);
    await p.waitForSelector('#manage');
    const s = await state();
    assert.equal(s.selectedTowerId, 1);
    assert.equal(s.oreTarget, null);
    report.offsets.push({ dy, tower: s.selectedTowerId, ore: s.oreTarget });
    await click('dismiss');
  }
  await at(5, 3);
  assert.equal((await state()).oreTarget, 4, 'Mine center must remain usable');
  await at(5, 3);
  assert.equal((await state()).oreTarget, null);
  await click('btn-speed-4');
  await click('btn-wave');
  await p.waitForFunction(
    () => {
      const s = window.__GAME_DEBUG__.getState();
      return s.wave === 1 && s.phase === 'ready';
    },
    undefined,
    { timeout: 25000 },
  );
  const pre = await state();
  await click('btn-wave');
  await click('restart');
  assert.equal(await p.locator('#retry').textContent(), '回到第 2 波开战前');
  await click('retry');
  await frames();
  const rolled = await state();
  assert.equal(rolled.canRetryWave, false);
  assert.equal(rolled.retryWaveNumber, null);
  for (const key of ['wave', 'lives', 'gold', 'kills', 'oreIncome', 'totalSpent', 'leaked'])
    assert.equal(rolled[key], pre[key]);
  await click('restart');
  assert.equal(await p.locator('#retry').isVisible(), false);
  assert.equal(await p.locator('#retry').textContent(), '');
  report.checkpoints.push({
    afterRetry: rolled.wave,
    canRetryWave: rolled.canRetryWave,
    buttonVisible: false,
  });
  await click('continue');
  await p.waitForFunction(() => !window.__GAME_DEBUG__.getState().paused);
  await click('btn-wave');
  await click('restart');
  assert.equal(await p.locator('#retry').isVisible(), true);
  assert.equal((await state()).retryWaveNumber, 2);
  report.checkpoints.push({ restartedWave: 2, buttonVisible: true });
  await p.close();
}
async function mobile() {
  const { p, at, state, click, frames } = await load(true);
  for (const [width, height] of [
    [390, 844],
    [375, 667],
  ]) {
    await p.setViewportSize({ width, height });
    await frames();
    for (const [x, z] of [
      [0, 0],
      [11, 0],
      [0, 8],
      [11, 8],
      [5, 4],
    ]) {
      await at(x, z);
      await p.waitForSelector('#picks');
      await frames();
      const dock = await p.locator('#popup').boundingBox();
      const board = await p.locator('#field').boundingBox();
      assert(dock.y >= board.y + board.height - 0.5, 'Menu overlaps the battlefield');
      assert(dock.x >= 0 && dock.x + dock.width <= width && dock.y + dock.height <= height);
      assert(
        await p.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            document.documentElement.scrollHeight <= innerHeight,
        ),
      );
      for (const item of await p.locator('#picks button').all()) {
        const b = await item.boundingBox();
        assert(b.width >= 44 && b.height >= 44 && b.y + b.height <= dock.y + dock.height + 1);
      }
      report.mobile.push({ width, height, x, z, menuHeight: dock.height, overlap: 0 });
      if (width === 390 && x === 5) await screen(p, '09_touch');
      await click('dismiss');
    }
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await frames();
  await at(5, 4);
  await click('buy-frost');
  await frames();
  await at(5, 4);
  await p.waitForSelector('#level');
  await frames();
  await screen(p, '10_mobile_upgrade');
  await click('level');
  assert.equal((await state()).gold, 125);
  await at(5, 3);
  assert.notEqual((await state()).oreTarget, null);
  await click('btn-wave');
  await p.waitForFunction(() => window.__GAME_DEBUG__.getState().oreIncome === 35);
  await click('restart');
  await click('retry');
  assert.equal((await state()).oreIncome, 0);
  assert.equal((await state()).lives, 20);
  await p.close();
}
try {
  await desktop();
  console.log('Hit testing and checkpoint lifecycle passed');
  await mobile();
  assert.deepEqual(report.errors, []);
  report.passed = true;
  writeFileSync(new URL('interaction_report.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
  console.log('Touchscreen checks passed');
} finally {
  await browser.close();
}
