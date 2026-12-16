import { expect, test } from './support/page';
import type { Page } from '@playwright/test';

async function open(page: Page): Promise<void> {
  await page.goto('./');
  await page.waitForFunction(() => window.__tankforge?.ready === true);
}

async function screen(page: Page): Promise<string> {
  return page.evaluate(() => window.__tankforge?.state().screen ?? 'none');
}

async function expectScreen(page: Page, name: string): Promise<void> {
  await expect.poll(() => screen(page)).toBe(name);
}

/** The focused element is always a button inside the active screen. */
async function expectFocusInside(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const active = document.activeElement;
        return (
          active instanceof HTMLButtonElement &&
          active.closest('[data-screen]') !== null
        );
      }),
    )
    .toBe(true);
}

declare global {
  interface Window {
    fakePad: { buttons: boolean[] };
  }
}

/** A standard gamepad that tests drive through `window.fakePad`. */
async function installFakeGamepad(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const pad = { buttons: Array.from({ length: 17 }, () => false) };
    window.fakePad = pad;
    navigator.getGamepads = () =>
      [
        {
          index: 0,
          connected: true,
          mapping: 'standard',
          axes: [0, 0, 0, 0],
          buttons: pad.buttons.map((pressed) => ({
            pressed,
            touched: pressed,
            value: pressed ? 1 : 0,
          })),
        },
      ] as unknown as (Gamepad | null)[];
  });
}

const A = 0;
const B = 1;
const START = 9;
const DOWN = 13;

async function tap(page: Page, button: number): Promise<void> {
  await page.evaluate((index) => {
    window.fakePad.buttons[index] = true;
  }, button);
  // Let a few frames see the press, then release it so the next one is new.
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        let frames = 0;
        const wait = (): void => {
          frames += 1;
          if (frames >= 4) done();
          else requestAnimationFrame(wait);
        };
        requestAnimationFrame(wait);
      }),
  );
  await page.evaluate((index) => {
    window.fakePad.buttons[index] = false;
  }, button);
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            done();
          });
        });
      }),
  );
}

test('reaches every screen with the keyboard only', async ({ page }) => {
  await open(page);
  await expectScreen(page, 'title');
  await expect(page.getByRole('button', { name: 'Start' })).toBeFocused();

  // Settings and back.
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('button', { name: 'Settings' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expectScreen(page, 'settings');
  await expectFocusInside(page);
  await page.keyboard.press('Escape');
  await expectScreen(page, 'title');
  await expectFocusInside(page);

  // Going back puts the focus on the item that opened the screen.
  await expect(page.getByRole('button', { name: 'Settings' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('button', { name: 'Credits' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expectScreen(page, 'credits');
  await expectFocusInside(page);
  await page.keyboard.press('Escape');
  await expectScreen(page, 'title');
  await expect(page.getByRole('button', { name: 'Credits' })).toBeFocused();

  // The focus wraps around from the last item (the editor, after Credits) to
  // the first, then start a game, pause it and open settings from the pause screen.
  await page.keyboard.press('ArrowDown');
  await expect(
    page.getByRole('button', { name: 'Level editor' }),
  ).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('button', { name: 'Start' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expectScreen(page, 'game');
  await page.keyboard.press('Escape');
  await expectScreen(page, 'pause');
  await expectFocusInside(page);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expectScreen(page, 'settings');
  await page.keyboard.press('Escape');
  await expectScreen(page, 'pause');
  await expectFocusInside(page);

  // Resume, let the game run a little, pause again, quit to the title.
  await page.keyboard.press('Escape');
  await expectScreen(page, 'game');
  const resumed = await page.evaluate(
    () => window.__tankforge?.state().stepCount ?? 0,
  );
  await expect
    .poll(() => page.evaluate(() => window.__tankforge?.state().stepCount ?? 0))
    .toBeGreaterThan(resumed + 5);
  await page.keyboard.press('Escape');
  await expectScreen(page, 'pause');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expectScreen(page, 'title');
  await expectFocusInside(page);
});

test('reaches every screen with a gamepad only', async ({ page }) => {
  await installFakeGamepad(page);
  await open(page);
  await expectScreen(page, 'title');

  await tap(page, DOWN);
  await tap(page, A);
  await expectScreen(page, 'settings');
  await tap(page, B);
  await expectScreen(page, 'title');

  await tap(page, DOWN);
  await tap(page, A);
  await expectScreen(page, 'credits');
  await tap(page, B);
  await expectScreen(page, 'title');

  // The press that starts the game must not also fire in it. Credits is not
  // the last item any more: the editor follows it, then the menu wraps to Start.
  await tap(page, DOWN);
  await tap(page, DOWN);
  await tap(page, A);
  await expectScreen(page, 'game');
  await tap(page, START);
  await expectScreen(page, 'pause');
  await tap(page, B);
  await expectScreen(page, 'game');
  await tap(page, START);
  await expectScreen(page, 'pause');
  await tap(page, DOWN);
  await tap(page, DOWN);
  await tap(page, A);
  await expectScreen(page, 'title');
});

test('keeps settings and language after reloading', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await expectScreen(page, 'settings');

  await page.getByRole('button', { name: /^Language:/ }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(
    page.getByRole('heading', { name: 'Ajustes', level: 1 }),
  ).toBeVisible();

  const volume = page.getByRole('button', { name: /^Volumen:/ });
  await volume.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(volume).toHaveText('Volumen: 60 %');
  const shake = page.getByRole('button', { name: /^Temblor/ });
  await expect(shake).toHaveText('Temblor de pantalla: Sí');
  await shake.click();
  await expect(shake).toHaveText('Temblor de pantalla: No');

  await page.reload();
  await page.waitForFunction(() => window.__tankforge?.ready === true);
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(page.getByRole('button', { name: 'Ajustes' })).toBeVisible();
  await page.getByRole('button', { name: 'Ajustes' }).click();
  await expect(page.getByRole('button', { name: /^Volumen:/ })).toHaveText(
    'Volumen: 60 %',
  );
  await expect(page.getByRole('button', { name: /^Temblor/ })).toHaveText(
    'Temblor de pantalla: No',
  );
});

test('shows the notice in a small window', async ({ page }) => {
  await open(page);
  const notice = page.locator('.notice');
  await expect(notice).toBeHidden();

  await page.setViewportSize({ width: 800, height: 500 });
  await expect(notice).toBeVisible();
  await expect(notice).toContainText('too small');

  await page.setViewportSize({ width: 1024, height: 640 });
  await expect(notice).toBeHidden();
});

test('nothing overflows at 1024x640 in Spanish', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 640 });
  await open(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: /^Language:/ }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  for (const name of ['settings', 'title', 'credits']) {
    if (name === 'title') await page.keyboard.press('Escape');
    if (name === 'credits') {
      await page.getByRole('button', { name: 'Créditos' }).click();
    }
    await expectScreen(page, name);
    const overflow = await page.evaluate(() => {
      const root = document.querySelector('#app')?.getBoundingClientRect();
      const screen = document.querySelector('[data-screen]');
      if (!root || !screen) return ['missing'];
      const bad: string[] = [];
      for (const element of screen.querySelectorAll('*')) {
        const box = element.getBoundingClientRect();
        if (
          box.left < root.left - 1 ||
          box.right > root.right + 1 ||
          box.top < root.top - 1 ||
          box.bottom > root.bottom + 1
        ) {
          bad.push(element.tagName);
        }
      }
      const scrolls =
        document.documentElement.scrollWidth >
          document.documentElement.clientWidth ||
        document.documentElement.scrollHeight >
          document.documentElement.clientHeight;
      if (scrolls) bad.push('page scrolls');
      return bad;
    });
    expect(overflow, name).toEqual([]);
  }
});
