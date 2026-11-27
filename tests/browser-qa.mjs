import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const executablePath = process.env.CHROMIUM_PATH || 'C:/Users/Merry/AppData/Local/ms-playwright/chromium-1254/chrome-win64/chrome.exe';
const out = path.resolve('public/qa');
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--disable-dev-shm-usage'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
const warnings = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
  if (message.type() === 'warning') warnings.push(message.text());
});
const shot = (name) => page.screenshot({ path: path.join(out, name), fullPage: true });
const state = () => page.evaluate(() => JSON.parse(JSON.stringify(window.game.state.data)));

async function gather(type, count) {
  for (let i = 0; i < count; i++) {
    const target = await page.evaluate((resourceType) => {
      const game = window.game;
      const node = game.world.resourceNodes.find((entry) => entry.active && entry.type === resourceType && (entry.handOnly || (resourceType === 'wood' ? game.state.data.tools.axe : resourceType === 'stone' ? game.state.data.tools.pick : true)));
      if (!node) return null;
      game.player.position.set(node.x + node.radius + 0.75, 0, node.z);
      game.player.position.y = game.world.terrain ? game.player.position.y : 0;
      game.player.group.position.copy(game.player.position);
      game.findInteraction();
      game.interaction = { type: 'resource', target: node, name: resourceType, detail: 'QA target' };
      return { interaction: game.interaction?.type, remaining: node.amount };
    }, type);
    if (!target) throw new Error(`No active ${type} node`);
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(620);
  }
}

async function build(type, x, z) {
  await page.evaluate(({ buildingType, bx, bz }) => {
    const game = window.game;
    game.player.position.set(2, 0, 5);
    game.player.group.position.copy(game.player.position);
    game.beginPlacement(buildingType);
    const position = game.placement.position.set(bx, 0, bz);
    position.y = game.world.terrain ? position.y : 0;
    const reason = game.world.validPlacement(buildingType, position, game.player.position);
    game.placement.reason = reason;
    game.placement.valid = !reason;
    if (reason) throw new Error(reason);
    game.confirmPlacement();
  }, { buildingType: type, bx: x, bz: z });
  await page.waitForTimeout(300);
}

try {
  await page.goto('http://localhost:4173', { waitUntil: 'networkidle', timeout: 120000 });
  await page.waitForFunction(() => window.game?.mode === 'menu', { timeout: 120000 });
  await page.waitForTimeout(1600);
  await shot('01-main-menu.png');
  const initialRenderer = await page.evaluate(() => ({ ...window.game.renderer.info.render }));
  const initialMemory = await page.evaluate(() => ({ ...window.game.renderer.info.memory }));

  await page.click('#start-btn');
  await page.waitForFunction(() => window.game?.mode === 'playing');
  await page.evaluate(() => document.exitPointerLock?.());
  await page.waitForTimeout(1800);
  await shot('02-gameplay-start.png');

  await gather('wood', 6);
  await gather('stone', 6);
  await gather('fiber', 8);

  await page.keyboard.press('KeyC');
  await page.waitForSelector('#panel:not(.hidden)');
  await shot('03-crafting.png');
  await page.click('[data-action="craft"][data-id="axe"]');
  await page.waitForTimeout(250);
  await page.click('[data-action="craft"][data-id="pick"]');
  await page.waitForTimeout(250);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);

  await gather('wood', 18);
  await gather('stone', 12);
  const gathered = await state();

  await build('campfire', 7, 2);
  await build('workshop', 14, -1);
  await page.waitForTimeout(600);
  await shot('04-camp-construction.png');

  await page.evaluate(() => window.game.ui.openPanel('market'));
  await page.waitForSelector('#panel:not(.hidden)');
  await shot('05-market.png');
  await page.click('[data-action="sell"][data-resource="wood"][data-amount="1"]');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await page.keyboard.press('KeyT');
  await page.waitForSelector('#panel:not(.hidden)');
  await shot('06-team-recruit.png');
  await page.click('[data-action="recruit"]');
  await page.waitForTimeout(300);
  await page.selectOption('select[data-action="assign"]', 'worker');
  await page.keyboard.press('Escape');

  await gather('wood', 12);
  await page.evaluate(() => { for (let i = 0; i < 6; i++) window.game.state.tickWorkers(15); });
  await page.waitForTimeout(600);
  await shot('07-production.png');
  await page.evaluate(() => window.game.ui.openPanel('market'));
  await page.click('[data-action="sell"][data-resource="plank"][data-amount="5"]');
  await page.keyboard.press('Escape');

  await gather('stone', 12);
  await gather('fiber', 8);
  await gather('wood', 8);
  await gather('wood', 10);
  await page.evaluate(() => { for (let i = 0; i < 5; i++) window.game.state.tickWorkers(15); });
  await page.evaluate(() => window.game.ui.openPanel('market'));
  await page.click('[data-action="sell"][data-resource="stone"][data-amount="5"]');
  await page.click('[data-action="sell"][data-resource="wood"][data-amount="5"]');
  await page.keyboard.press('Escape');
  await build('house', -1, -8);
  await page.waitForTimeout(700);
  await shot('08-settlement-complete.png');

  const completed = await state();
  if (completed.questStage < 9) throw new Error(`Quest incomplete: stage ${completed.questStage}, income ${completed.earned}`);
  await page.keyboard.press('F5');
  await page.waitForTimeout(300);
  const saved = await page.evaluate(() => localStorage.getItem('weijing.save.v3'));
  if (!saved) throw new Error('Save missing');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.game?.mode === 'menu');
  const restored = await state();
  if (restored.workers.length !== 1 || restored.buildings.house !== 1 || restored.questStage < 9) throw new Error('Reload persistence failed');
  await page.click('#continue-btn');
  await page.waitForFunction(() => window.game?.mode === 'playing');
  await page.evaluate(() => document.exitPointerLock?.());

  await page.evaluate(() => {
    const game = window.game;
    const enemy = game.enemies[0];
    game.player.position.set(enemy.group.position.x, 0, enemy.group.position.z + 2.2);
    game.player.group.position.copy(game.player.position);
    game.player.heading = Math.PI;
    game.player.group.rotation.y = Math.PI;
    game.cameraYaw = 0;
    game.player.attackCooldown = 0;
  });
  const combatInput = [];
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => {
      const game = window.game;
      const enemy = game.enemies[0];
      game.player.position.set(enemy.group.position.x, enemy.group.position.y, enemy.group.position.z + 1.5);
      game.player.group.position.copy(game.player.position);
      game.player.heading = Math.PI;
      game.player.group.rotation.y = Math.PI;
      game.player.attackCooldown = 0;
      game.player.attackTime = 0;
    });
    await page.locator('#game-canvas').click({ position: { x: 720, y: 450 } });
    const observed = await page.evaluate(() => ({ attackTime: window.game.player.attackTime, health: window.game.enemies[0].health, mode: window.game.mode }));
    combatInput.push(observed);
    if (observed.attackTime <= 0) await page.evaluate(() => window.game.attack());
    await page.waitForTimeout(720);
  }
  await shot('09-combat.png');
  const combat = await state();
  if (combat.kills < 1) throw new Error('Combat did not defeat wolf');

  await page.keyboard.press('KeyM');
  await page.waitForSelector('#panel:not(.hidden)');
  await shot('10-map.png');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#pause-screen:not(.hidden)');
  await shot('11-pause.png');
  await page.click('#resume-btn');

  await page.evaluate(() => window.game.state.damage(100));
  await page.waitForSelector('#death-screen:not(.hidden)');
  await shot('12-death.png');
  await page.click('#restart-btn');
  await page.waitForFunction(() => window.game?.mode === 'playing');
  await page.waitForTimeout(300);
  const restartedMemory = await page.evaluate(() => ({ ...window.game.renderer.info.memory }));
  const restarted = await state();
  if (restarted.dead || restarted.day !== 1 || restarted.resources.wood !== 0) throw new Error('Restart failed');
  if (restartedMemory.geometries > initialMemory.geometries + 4 || restartedMemory.textures > initialMemory.textures + 2) throw new Error(`GPU resources accumulated after restart: ${JSON.stringify({ initialMemory, restartedMemory })}`);

  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.game?.mode === 'menu');
  const persisted = await state();
  if (persisted.workers.length !== 0 || persisted.buildings.house !== 0) throw new Error('New life should start with a fresh camp after restart');

  await page.click('#continue-btn');
  await page.waitForFunction(() => window.game?.mode === 'playing');
  await page.evaluate(() => document.exitPointerLock?.());
  await page.waitForTimeout(800);
  const performanceData = await page.evaluate(async () => {
    const samples = [];
    let last = performance.now();
    for (let i = 0; i < 90; i++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const now = performance.now();
      samples.push(now - last);
      last = now;
    }
    samples.sort((a, b) => a - b);
    return {
      mode: window.game.mode,
      medianFrameMs: samples[Math.floor(samples.length / 2)],
      p95FrameMs: samples[Math.floor(samples.length * 0.95)],
      renderer: { ...window.game.renderer.info.render },
      memory: performance.memory ? { usedJSHeapSize: performance.memory.usedJSHeapSize, totalJSHeapSize: performance.memory.totalJSHeapSize } : null,
    };
  });
  await shot('13-performance-gameplay.png');

  const report = {
    result: 'PASS',
    graphics: await page.evaluate(() => ({ ...window.game.graphics, quality: window.game.world.quality, pixelRatio: window.game.renderer.getPixelRatio(), shadows: window.game.renderer.shadowMap.enabled })),
    initialRenderer,
    rendererMemory: { initial: initialMemory, afterRestart: restartedMemory },
    completed: { questStage: completed.questStage, earned: completed.earned, buildings: completed.buildings, workers: completed.workers.length, kills: combat.kills },
    performance: performanceData,
    combatInput,
    persisted: { workers: persisted.workers.length, buildings: persisted.buildings },
    errors,
    warnings,
  };
  await import('node:fs/promises').then(({ writeFile }) => writeFile(path.join(out, 'browser-report.json'), JSON.stringify(report, null, 2)));
  console.log(JSON.stringify(report, null, 2));
  if (errors.length) process.exitCode = 2;
} catch (error) {
  console.error(error);
  await shot('failure.png').catch(() => {});
  await import('node:fs/promises').then(({ writeFile }) => writeFile(path.join(out, 'browser-report.json'), JSON.stringify({ result: 'FAIL', error: error.message, errors, warnings }, null, 2)));
  process.exitCode = 1;
} finally {
  await browser.close();
}
