import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { expect, test } from './support/page';
import type { Page } from '@playwright/test';

interface FakePad {
  connected: boolean;
  buttons: boolean[];
}

declare global {
  interface Window {
    fakePads: FakePad[];
  }
}

const A = 0;
const RIGHT = 15;

async function open(page: Page): Promise<void> {
  await page.goto('./');
  await page.waitForFunction(() => window.__tankforge?.ready === true);
}

async function snapshot(page: Page) {
  return page.evaluate(() => {
    const state = window.__tankforge?.state();
    if (!state) throw new Error('No E2E hook');
    return state;
  });
}

async function expectScreen(page: Page, name: string): Promise<void> {
  await expect.poll(async () => (await snapshot(page)).screen).toBe(name);
}

async function playerTank(page: Page, id: number) {
  const { tanks } = await snapshot(page);
  const tank = tanks.find((candidate) => candidate.id === id);
  if (!tank) throw new Error(`No tank ${String(id)}`);
  return tank;
}

/** Two standard gamepads that tests drive through `window.fakePads`. */
async function installFakePads(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const pads: FakePad[] = [0, 1].map(() => ({
      connected: true,
      buttons: Array.from({ length: 17 }, () => false),
    }));
    window.fakePads = pads;
    navigator.getGamepads = () =>
      pads.map((pad, index) =>
        pad.connected
          ? {
              index,
              connected: true,
              mapping: 'standard',
              axes: [0, 0, 0, 0],
              buttons: pad.buttons.map((pressed) => ({
                pressed,
                touched: pressed,
                value: pressed ? 1 : 0,
              })),
            }
          : null,
      ) as unknown as (Gamepad | null)[];
  });
}

async function frames(page: Page, count: number): Promise<void> {
  await page.evaluate(
    (total) =>
      new Promise<void>((done) => {
        let seen = 0;
        const wait = (): void => {
          seen += 1;
          if (seen >= total) done();
          else requestAnimationFrame(wait);
        };
        requestAnimationFrame(wait);
      }),
    count,
  );
}

async function tap(page: Page, pad: number, button: number): Promise<void> {
  await page.evaluate(
    ([index, which]) => {
      window.fakePads[index].buttons[which] = true;
    },
    [pad, button],
  );
  await frames(page, 4);
  await page.evaluate(
    ([index, which]) => {
      window.fakePads[index].buttons[which] = false;
    },
    [pad, button],
  );
  await frames(page, 3);
}

test('two players join on one keyboard and move independently', async ({
  page,
}) => {
  await open(page);
  await expect(page.getByRole('button', { name: 'Start' })).toBeFocused();

  // Right on Start picks two players, and Enter opens the join screen.
  await page.keyboard.press('ArrowRight');
  await expect(
    page.getByRole('button', { name: 'Start: two players' }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expectScreen(page, 'join');
  await expect(page.getByText('press one of its buttons')).toBeVisible();
  await expect(page.locator('[data-slot="1"]')).toHaveText(
    'Player 2: press fire to join',
  );

  // Space joins the left keyboard, Enter the right one. The game starts.
  await page.keyboard.press('Space');
  await expect(page.locator('[data-slot="0"]')).toHaveText(
    'Player 1: left keyboard (W A S D)',
  );
  await page.keyboard.press('Enter');
  await expectScreen(page, 'game');
  await expect.poll(async () => (await snapshot(page)).session).toBe('running');
  await expect(
    page.getByRole('img', { name: 'Player 1: in play' }),
  ).toBeVisible();
  await expect(
    page.getByRole('img', { name: 'Player 2: in play' }),
  ).toBeVisible();

  // The joining presses did not fire or move anyone.
  const first = await playerTank(page, 1);
  const second = await playerTank(page, 2);

  // Each half of the keyboard moves only its own tank.
  await page.keyboard.down('KeyA');
  await page.keyboard.down('ArrowDown');
  await expect
    .poll(async () => first.x - (await playerTank(page, 1)).x, {
      timeout: 5000,
    })
    .toBeGreaterThan(20);
  await expect
    .poll(async () => (await playerTank(page, 2)).y - second.y, {
      timeout: 5000,
    })
    .toBeGreaterThan(20);
  await page.keyboard.up('KeyA');
  await page.keyboard.up('ArrowDown');
  expect((await playerTank(page, 1)).y).toBe(first.y);
  expect((await playerTank(page, 2)).x).toBe(second.x);
});

test('two fake gamepads join and a disconnection pauses the game', async ({
  page,
}) => {
  await installFakePads(page);
  await open(page);
  await expectScreen(page, 'title');

  await tap(page, 0, RIGHT);
  await expect(
    page.getByRole('button', { name: 'Start: two players' }),
  ).toBeVisible();
  await tap(page, 0, A);
  await expectScreen(page, 'join');

  await tap(page, 1, A);
  await expect(page.locator('[data-slot="0"]')).toHaveText(
    'Player 1: gamepad 2',
  );
  await tap(page, 0, A);
  await expectScreen(page, 'game');
  await expect.poll(async () => (await snapshot(page)).session).toBe('running');

  // Gamepad 1 joined second, so it is player 2's. It goes away.
  await page.evaluate(() => {
    window.fakePads[0].connected = false;
  });
  await expectScreen(page, 'device-lost');
  await expect(
    page.getByRole('heading', { name: 'Player 2: press fire to continue' }),
  ).toBeVisible();
  expect((await snapshot(page)).session).toBe('paused');
  const frozen = (await snapshot(page)).stepCount;
  await frames(page, 20);
  expect((await snapshot(page)).stepCount).toBe(frozen);

  // Pressing fire on the other player's gamepad does nothing.
  await tap(page, 1, A);
  await expectScreen(page, 'device-lost');

  // The gamepad comes back and its player presses fire: the game goes on.
  await page.evaluate(() => {
    window.fakePads[0].connected = true;
  });
  await tap(page, 0, A);
  await expectScreen(page, 'game');
  await expect
    .poll(async () => (await snapshot(page)).stepCount)
    .toBeGreaterThan(frozen + 5);
});

test('each player picks their own upgrade', async ({ page }) => {
  await open(page);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expectScreen(page, 'join');
  await page.keyboard.press('Space');
  await page.keyboard.press('Enter');
  await expectScreen(page, 'game');

  await page.evaluate(() => {
    window.__tankforge?.winLevel();
  });
  await expectScreen(page, 'upgrade');
  await expect(page.locator('.upgrade-half')).toHaveCount(2);
  await expect
    .poll(async () => (await snapshot(page)).upgrade?.ready)
    .toBe(true);
  const card = (player: number, index: number) =>
    page
      .locator(`[data-player="${String(player)}"] [data-upgrade]`)
      .nth(index)
      .getAttribute('data-upgrade');

  // The left keyboard moves the first player, the arrows the second.
  await page.keyboard.press('KeyD');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect
    .poll(async () => (await snapshot(page)).upgrade?.cursors)
    .toEqual([1, 2]);

  // The second player confirms first; the game waits for the first.
  await page.keyboard.press('Enter');
  await expect
    .poll(async () => (await snapshot(page)).upgrade?.chosen)
    .toEqual([null, await card(1, 2)]);
  await expectScreen(page, 'upgrade');
  await expect(page.locator('[data-player="1"] [role="status"]')).toContainText(
    'Waiting for player 1.',
  );

  const first = await card(0, 1);
  const second = await card(1, 2);
  await page.keyboard.press('Space');
  await expectScreen(page, 'game');
  const next = await snapshot(page);
  expect(next.run?.upgrades).toEqual([[first], [second]]);
  expect(next.players.map((player) => player.upgrades)).toEqual([
    [first],
    [second],
  ]);
});

interface AtlasFrames {
  frames: Record<string, { frame: { x: number; y: number } }>;
}
const atlasJson = JSON.parse(
  readFileSync('public/assets/atlas.json', 'utf8'),
) as AtlasFrames;
const atlasPng = PNG.sync.read(readFileSync('public/assets/atlas.png'));

/** One pixel of an atlas frame. */
function atlasPixel(key: string, x: number, y: number): number[] {
  const { frame } = atlasJson.frames[key];
  const at = ((frame.y + y) * atlasPng.width + frame.x + x) * 4;
  return [atlasPng.data[at], atlasPng.data[at + 1], atlasPng.data[at + 2]];
}

/** Grey level a colour has on a grayscale screen (Rec. 709). */
function grey([r, g, b]: readonly number[]): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test('the two tanks can be told apart in grayscale', async ({ page }) => {
  await open(page);
  const level = {
    format: 'tankforge-level',
    version: 1,
    name: 'Pair',
    terrain: Array.from({ length: 20 }, () => '.'.repeat(36)),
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
  await page.evaluate((value) => {
    window.__tankforge?.start({ level: value, seed: 1, players: 2 });
  }, level);
  await frames(page, 3);

  const pixel = (x: number, y: number) =>
    page.evaluate(([px, py]) => window.__tankforge?.pixel(px, py), [
      x,
      y,
    ] as const);
  const hull = [
    await pixel(12 * 32 + 16, 10 * 32 + 20),
    await pixel(12 * 32 + 16, 14 * 32 + 20),
  ];
  // The hulls are the atlas sprites of each player.
  expect(hull[0]?.slice(0, 3)).toEqual(atlasPixel('tank.player1', 16, 20));
  expect(hull[1]?.slice(0, 3)).toEqual(atlasPixel('tank.player2', 16, 20));
  // Different grey levels...
  expect(
    Math.abs(grey(hull[0] ?? [0, 0, 0]) - grey(hull[1] ?? [0, 0, 0])),
  ).toBeGreaterThan(40);
  // ...and a different hue: the second tank is blue, the first green.
  const [r0, , b0] = hull[0] ?? [0, 0, 0];
  const [r1, , b1] = hull[1] ?? [0, 0, 0];
  expect(b1 - r1).toBeGreaterThan(b0 - r0 + 100);
});
