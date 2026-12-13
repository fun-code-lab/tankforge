import { PALETTE } from '../src/render/palette';
import { expect, test } from './support/page';
import type { Page } from '@playwright/test';

const WIDTH = 36;
const HEIGHT = 20;
const CELL = 32;

function blank(): string[][] {
  return Array.from({ length: HEIGHT }, () => Array<string>(WIDTH).fill('.'));
}

function fixedLevel() {
  const rows = blank();
  rows[2][2] = 'B';
  rows[2][4] = 'S';
  rows[2][6] = 'W';
  rows[2][8] = 'F';
  return {
    format: 'tankforge-level',
    version: 1,
    name: 'Pixels',
    terrain: rows.map((row) => row.join('')),
    base: { x: 30, y: 9 },
    playerSpawns: [
      { x: 12, y: 10 },
      { x: 12, y: 14 },
    ],
    enemySpawns: [{ x: 34, y: 0 }],
    roster: ['raider'],
    maxAlive: 1,
    spawnIntervalSteps: 150,
  };
}

type Rgb = readonly [number, number, number];

function rgb(hex: number): Rgb {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
}

function mix(top: number, bottom: number, alpha: number): Rgb {
  const a = rgb(top);
  const b = rgb(bottom);
  return [0, 1, 2].map((i) =>
    Math.round(a[i] * alpha + b[i] * (1 - alpha)),
  ) as unknown as Rgb;
}

async function pixel(page: Page, x: number, y: number): Promise<Rgb> {
  const [r, g, b] = await page.evaluate(
    ([px, py]) => {
      const hook = window.__tankforge;
      if (!hook) throw new Error('No E2E hook');
      return hook.pixel(px, py);
    },
    [x, y] as const,
  );
  return [r, g, b];
}

async function expectPixel(
  page: Page,
  x: number,
  y: number,
  expected: Rgb,
): Promise<void> {
  const actual = await pixel(page, x, y);
  for (let channel = 0; channel < 3; channel++)
    expect(
      Math.abs(actual[channel] - expected[channel]),
      `pixel ${String(x)},${String(y)} is ${actual.join(',')}, expected ${expected.join(',')}`,
    ).toBeLessThanOrEqual(6);
}

async function start(page: Page): Promise<void> {
  await page.evaluate((level) => {
    window.__tankforge?.start({ level, seed: 1 });
  }, fixedLevel());
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
}

test('draws terrain, base and tanks', async ({ page }, testInfo) => {
  await page.goto('./');
  await page.waitForFunction(() => window.__tankforge?.ready === true);
  await start(page);

  // Terrain: a pixel that is plain texture colour, inside each cell.
  await expectPixel(page, 2 * CELL + 4, 2 * CELL + 3, rgb(PALETTE.brick));
  await expectPixel(page, 4 * CELL + 12, 2 * CELL + 12, rgb(PALETTE.steel));
  await expectPixel(page, 6 * CELL + 1, 2 * CELL + 1, rgb(PALETTE.water));
  // Forest is 90 % opaque over the ground.
  await expectPixel(
    page,
    8 * CELL + 31,
    2 * CELL + 31,
    mix(PALETTE.forest, PALETTE.ground, 0.9),
  );
  await expectPixel(page, 20 * CELL, 18 * CELL, rgb(PALETTE.ground));

  // Base with its three hit points lit.
  const baseX = 30 * CELL;
  const baseY = 9 * CELL;
  await expectPixel(page, baseX + 12, baseY + 12, rgb(PALETTE.base));
  for (const pip of [0, 1, 2])
    await expectPixel(
      page,
      baseX + 17 + pip * 14,
      baseY + 52,
      rgb(PALETTE.baseLit),
    );

  // Player 1: hull, track and one stripe, facing up.
  const tankX = 12 * CELL;
  const tankY = 10 * CELL;
  await expectPixel(page, tankX + 16, tankY + 20, rgb(PALETTE.player1));
  await expectPixel(page, tankX + 8, tankY + 30, rgb(PALETTE.track));
  await expectPixel(page, tankX + 24, tankY + 46, rgb(PALETTE.stripe));
  await expectPixel(page, tankX + 24, tankY + 52, rgb(PALETTE.player1));

  // An announced enemy spawn shows a marker at its spawn point.
  await page.evaluate(() => {
    window.__tankforge?.advance(100);
  });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          resolve();
        });
      }),
  );
  const [r, g, b] = await pixel(page, 34 * CELL + 32, 32);
  const ground = rgb(PALETTE.ground);
  expect(r).toBeGreaterThan(ground[0] + 40);
  expect(g).toBeGreaterThan(ground[1] + 40);
  expect(b).toBeGreaterThan(ground[2] + 40);

  await page.screenshot({ path: testInfo.outputPath('field.png') });
});

test('does not leak Phaser objects across 20 restarts', async ({ page }) => {
  await page.goto('./');
  await page.waitForFunction(() => window.__tankforge?.ready === true);
  await start(page);
  const first = await page.evaluate(() => window.__tankforge?.objectCount());
  // Ground, four terrain cells, the base and the player tank.
  expect(first).toBe(7);

  for (let restart = 0; restart < 20; restart++) {
    await start(page);
    expect(await page.evaluate(() => window.__tankforge?.objectCount())).toBe(
      first,
    );
  }
});
