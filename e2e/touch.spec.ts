import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// A phone held sideways. Only Chromium can emulate a touch phone.
test.skip(
  ({ browserName }) => browserName !== 'chromium',
  'no phone in this browser',
);
test.use({
  viewport: { width: 844, height: 390 },
  hasTouch: true,
  isMobile: true,
});

const state = (page: Page) => page.evaluate(() => window.__tankforge?.state());

const player = async (page: Page) =>
  (await state(page))?.tanks.find((tank) => tank.kind === 'player');

/** Every button of the screen is big enough to tap and needs no scrolling. */
async function expectTappable(page: Page, screen: string): Promise<void> {
  const buttons = page.locator(`[data-screen="${screen}"] .menu button`);
  await expect(buttons.first()).toBeVisible();
  for (const button of await buttons.all()) {
    await expect(button).toBeInViewport({ ratio: 1 });
    expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(40);
  }
}

test('plays the campaign with the on-screen controls', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('.notice')).toBeHidden();
  await expectTappable(page, 'title');
  await expect(page.getByRole('button', { name: /editor/i })).toHaveCount(0);
  await expect(page.locator('.touch-controls')).toBeHidden();

  await page.getByRole('button', { name: /^Start/ }).tap();
  const controls = page.locator('.touch-controls');
  await expect(controls).toBeVisible();

  // The controls sit beside the field, not over it.
  const app = await page.locator('#app').boundingBox();
  const pad = await page.locator('.touch-pad').boundingBox();
  const fire = page.locator('.touch-fire');
  const fireBox = await fire.boundingBox();
  if (!app || !pad || !fireBox) throw new Error('Missing layout');
  expect(pad.x + pad.width).toBeLessThanOrEqual(app.x);
  expect(fireBox.x).toBeGreaterThanOrEqual(app.x + app.width);

  // Fire skips the introduction.
  await fire.tap();
  await expect.poll(async () => (await state(page))?.intro).toBe(false);

  // Holding the top of the pad drives the tank; sliding turns it.
  const start = await player(page);
  if (!start) throw new Error('No player');
  const centre = { x: pad.x + pad.width / 2, y: pad.y + pad.height / 2 };
  await page.mouse.move(centre.x, pad.y + 6);
  await page.mouse.down();
  await expect(page.locator('.touch-pad')).toHaveAttribute(
    'data-direction',
    'up',
  );
  await expect.poll(async () => (await player(page))?.y).toBeLessThan(start.y);
  await page.mouse.move(pad.x + 6, centre.y);
  await expect.poll(async () => (await player(page))?.x).toBeLessThan(start.x);
  await page.mouse.up();

  await page.getByRole('button', { name: 'Pause' }).tap();
  await expectTappable(page, 'pause');
  await expect(controls).toBeHidden();
  await page.getByRole('button', { name: 'Settings' }).tap();
  await expectTappable(page, 'settings');
});

test('asks to turn an upright phone and pauses the game', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: /^Start/ }).tap();
  await expect(page.locator('.touch-controls')).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.notice')).toContainText('sideways');
  await expect.poll(async () => (await state(page))?.session).toBe('paused');

  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator('.notice')).toBeHidden();
  await expectTappable(page, 'pause');
});
