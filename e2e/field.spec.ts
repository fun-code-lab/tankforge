import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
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

interface Atlas {
  frames: Record<string, { frame: { x: number; y: number } }>;
}
const atlasJson = JSON.parse(
  readFileSync('public/assets/atlas.json', 'utf8'),
) as Atlas;
const atlasPng = PNG.sync.read(readFileSync('public/assets/atlas.png'));

/** One pixel of an atlas frame: what the field must draw for that sprite. */
function sprite(key: string, x: number, y: number): Rgb {
  const { frame } = atlasJson.frames[key];
  const at = ((frame.y + y) * atlasPng.width + frame.x + x) * 4;
  expect(
    atlasPng.data[at + 3],
    `${key} ${String(x)},${String(y)} is opaque`,
  ).toBe(255);
  return [atlasPng.data[at], atlasPng.data[at + 1], atlasPng.data[at + 2]];
}

type Rgb = readonly [number, number, number];

function rgb(hex: number): Rgb {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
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

  // Terrain: the atlas sprites, one pixel inside each cell.
  await expectPixel(
    page,
    2 * CELL + 4,
    2 * CELL + 3,
    sprite('terrain.brick', 4, 3),
  );
  await expectPixel(
    page,
    4 * CELL + 12,
    2 * CELL + 12,
    sprite('terrain.steel', 12, 12),
  );
  await expectPixel(page, 6 * CELL + 1, 2 * CELL + 1, rgb(PALETTE.water));
  // Forest is 90 % opaque over the ground.
  const treeGround = sprite('terrain.ground', 16, 16);
  const tree = sprite('terrain.forest', 16, 16);
  await expectPixel(
    page,
    8 * CELL + 16,
    2 * CELL + 16,
    [0, 1, 2].map((i) =>
      Math.round(tree[i] * 0.9 + treeGround[i] * 0.1),
    ) as unknown as Rgb,
  );
  await expectPixel(page, 20 * CELL, 18 * CELL, sprite('terrain.ground', 0, 0));

  // Base with its three hit points lit (generated: the pack has no base).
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

  // Player 1: hull, track and turret sprite pixels, facing up.
  const tankX = 12 * CELL;
  const tankY = 10 * CELL;
  await expectPixel(
    page,
    tankX + 32,
    tankY + 38,
    sprite('tank.player1', 32, 38),
  );
  await expectPixel(page, tankX + 8, tankY + 30, sprite('tank.player1', 8, 30));
  await expectPixel(
    page,
    tankX + 16,
    tankY + 20,
    sprite('tank.player1', 16, 20),
  );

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
  // White centre with a dark outline (the marker pulses, so compare, not match).
  const ground = sprite('terrain.ground', 0, 0);
  const centre = await pixel(page, 34 * CELL + 32, 32);
  const outline = await pixel(page, 34 * CELL + 32 + 6, 32);
  for (let channel = 0; channel < 3; channel++) {
    expect(centre[channel]).toBeGreaterThan(outline[channel] + 20);
    expect(outline[channel]).toBeLessThan(ground[channel]);
  }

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

test('draws the atlas sprites', async ({ page }) => {
  await page.goto('./');
  await page.waitForFunction(() => window.__tankforge?.ready === true);
  await start(page);
  const hull = await pixel(page, 12 * CELL + 32, 10 * CELL + 38);
  expect(hull).not.toEqual(rgb(PALETTE.player1));
  await expectPixel(
    page,
    12 * CELL + 32,
    10 * CELL + 38,
    sprite('tank.player1', 32, 38),
  );
  const brick = await pixel(page, 2 * CELL + 4, 2 * CELL + 3);
  expect(brick).not.toEqual(rgb(PALETTE.brick));
});
