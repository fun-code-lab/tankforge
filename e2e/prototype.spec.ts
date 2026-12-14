import { expect, test } from './support/page';
import type { Page } from '@playwright/test';

const WIDTH = 36;
const HEIGHT = 20;

/** An open field. The raider spawns straight above the player, who fires up. */
function duelLevel(name: string) {
  return {
    format: 'tankforge-level',
    version: 1,
    name,
    terrain: Array.from({ length: HEIGHT }, () => '.'.repeat(WIDTH)),
    base: { x: 30, y: 9 },
    playerSpawns: [
      { x: 12, y: 10 },
      { x: 12, y: 14 },
    ],
    enemySpawns: [{ x: 12, y: 0 }],
    roster: ['raider'],
    maxAlive: 1,
    spawnIntervalSteps: 150,
  };
}

async function open(page: Page): Promise<void> {
  await page.goto('./');
  await page.waitForFunction(() => window.__tankforge?.ready === true);
}

async function state(page: Page) {
  return page.evaluate(() => {
    const snapshot = window.__tankforge?.state();
    if (!snapshot) throw new Error('No E2E hook');
    return snapshot;
  });
}

async function startScripted(page: Page, name: string): Promise<void> {
  await page.evaluate((level) => {
    window.__tankforge?.start({ level, seed: 1, players: 1 });
  }, duelLevel(name));
}

async function playerPosition(page: Page): Promise<{ x: number; y: number }> {
  const { tanks } = await state(page);
  const player = tanks.find((tank) => tank.kind === 'player');
  if (!player) throw new Error('No player tank');
  return { x: player.x, y: player.y };
}

test('starts from the title and moves with the keyboard', async ({ page }) => {
  await open(page);
  await expect(
    page.getByRole('heading', { name: 'TankForge', level: 1 }),
  ).toBeVisible();
  const start = page.getByRole('button', { name: 'Start' });
  await expect(start).toBeFocused();
  expect((await state(page)).screen).toBe('title');

  await page.keyboard.press('Enter');
  await expect(page.locator('[data-screen]')).toHaveCount(0);
  await expect.poll(async () => (await state(page)).session).toBe('running');
  expect((await state(page)).screen).toBe('game');

  // The HUD shows the base, the reserve and the enemies left.
  await expect(
    page.getByRole('img', { name: 'Base: 3 of 3 hit points left' }),
  ).toBeVisible();
  await expect(
    page.getByRole('img', { name: 'Reserve: 2 spare tanks' }),
  ).toBeVisible();
  await expect(
    page.getByRole('img', { name: /^Enemies left: \d+$/ }),
  ).toBeVisible();
  await expect(page.getByRole('img', { name: 'Score: 0' })).toBeVisible();

  const before = await playerPosition(page);
  await page.keyboard.down('KeyA');
  await expect
    .poll(async () => before.x - (await playerPosition(page)).x, {
      timeout: 5000,
    })
    .toBeGreaterThan(20);
  await page.keyboard.up('KeyA');
  await expect(page.locator('#field canvas')).toBeVisible();
});

test('shows the win and loss screens and restarts', async ({ page }) => {
  await open(page);

  // Win: the raider spawns in the player's line of fire.
  await startScripted(page, 'Win');
  await page.evaluate(() => {
    window.__tankforge?.advance(400, [{ move: null, fire: true }]);
  });
  expect(await state(page)).toMatchObject({ status: 'won', session: 'ended' });
  await expect(
    page.getByRole('heading', { name: 'Level cleared' }),
  ).toBeVisible();

  // Enter on "Play again" starts the same level again.
  await expect(page.getByRole('button', { name: 'Play again' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-screen]')).toHaveCount(0);
  expect(await state(page)).toMatchObject({
    status: 'playing',
    session: 'running',
    stepCount: 0,
  });

  // Loss: nobody defends the base.
  await page.evaluate(() => {
    window.__tankforge?.advance(3000);
  });
  expect(await state(page)).toMatchObject({ status: 'lost', session: 'ended' });
  await expect(page.getByRole('heading', { name: 'Level lost' })).toBeVisible();

  await page.getByRole('button', { name: 'Play again' }).click();
  expect(await state(page)).toMatchObject({ status: 'playing', stepCount: 0 });

  // Back to the title with the keyboard alone.
  await page.evaluate(() => {
    window.__tankforge?.advance(3000);
  });
  await page.keyboard.press('ArrowDown');
  await expect(
    page.getByRole('button', { name: 'Quit to title' }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { name: 'TankForge', level: 1 }),
  ).toBeVisible();
  expect((await state(page)).session).toBeNull();
});

test('pauses and resumes', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Enter');
  await expect
    .poll(async () => (await state(page)).stepCount)
    .toBeGreaterThan(10);

  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  expect(await state(page)).toMatchObject({ session: 'paused' });
  const frozen = (await state(page)).stepCount;
  await page.waitForTimeout(400);
  expect((await state(page)).stepCount).toBe(frozen);

  await page.keyboard.press('Escape');
  await expect(page.locator('[data-screen]')).toHaveCount(0);
  await expect
    .poll(async () => (await state(page)).stepCount)
    .toBeGreaterThan(frozen);

  // Losing the window focus pauses too; "Resume" then works with Enter.
  await page.evaluate(() => {
    window.dispatchEvent(new Event('blur'));
  });
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Resume' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await state(page)).session).toBe('running');

  // Quit from the pause screen returns to the title.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(
    page.getByRole('button', { name: 'Quit to title' }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { name: 'TankForge', level: 1 }),
  ).toBeVisible();
});

/** Bricks and steel to shoot at, a few raiders arriving over time. */
function playLevel() {
  const rows = Array.from({ length: HEIGHT }, () =>
    Array.from({ length: WIDTH }, () => '.'),
  );
  for (let x = 4; x < 32; x += 1) {
    if (x % 2 === 0) rows[5][x] = 'B';
    if (x % 3 === 0) rows[17][x] = 'B';
  }
  for (let y = 2; y < 18; y += 4) rows[y][20] = 'S';
  return {
    ...duelLevel('Play'),
    terrain: rows.map((row) => row.join('')),
    enemySpawns: [
      { x: 0, y: 0 },
      { x: 17, y: 0 },
    ],
    roster: ['raider', 'raider', 'raider', 'raider', 'raider', 'raider'],
    maxAlive: 2,
    spawnIntervalSteps: 300,
  };
}

test('plays a whole level without errors', async ({ page }, testInfo) => {
  await open(page);
  await page.evaluate((level) => {
    window.__tankforge?.start({ level, seed: 7, players: 1 });
  }, playLevel());

  // 60 simulated seconds: the script fires all the time and changes
  // direction every half second. Browser errors fail the test by themselves.
  const directions = ['up', 'right', 'down', 'left'] as const;
  for (let chunk = 0; chunk < 120; chunk++) {
    await page.evaluate(
      ({ move }) => {
        window.__tankforge?.advance(30, [{ move, fire: true }]);
      },
      { move: directions[chunk % directions.length] },
    );
    if ((await state(page)).status !== 'playing') break;
  }

  const final = await state(page);
  expect(final.stepCount).toBeGreaterThan(0);
  expect(['playing', 'won', 'lost']).toContain(final.status);
  await expect(page.locator('#field canvas')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('play.png') });
});
