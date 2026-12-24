import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { encodeLevel } from '../src/core/share/codec';
import { expect, test } from './support/page';
import type { Page } from '@playwright/test';

async function open(page: Page): Promise<void> {
  await page.goto('./');
  await page.waitForFunction(() => window.__tankforge?.ready === true);
}

async function serious(page: Page): Promise<string[]> {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .exclude('canvas')
    // Legacy mode runs axe in the page itself. The default opens a second blank
    // page per run, and on a busy software-rendered Chromium that call stalls
    // for minutes. There are no iframes here, so the checks are identical.
    .setLegacyMode(true)
    .analyze();
  return result.violations
    .filter(({ impact }) => impact === 'serious' || impact === 'critical')
    .map(({ id, nodes }) => `${id}: ${nodes.map((n) => n.target).join(', ')}`);
}

test('menus have no serious axe violations', async ({ page }) => {
  // Eight axe runs and many screen changes on a software-rendered page.
  test.setTimeout(300_000);
  await open(page);
  for (const language of ['en', 'es']) {
    if (language === 'es') {
      await page.getByRole('button', { name: 'Settings' }).click();
      await page.getByRole('button', { name: /^Language:/ }).click();
      await expect(page.locator('html')).toHaveAttribute('lang', 'es');
      await page.keyboard.press('Escape');
    }
    const [start, settings, credits] =
      language === 'en'
        ? ['Start', 'Settings', 'Credits']
        : ['Empezar', 'Ajustes', 'Créditos'];
    expect(await serious(page), `title ${language}`).toEqual([]);

    await page.getByRole('button', { name: settings }).click();
    expect(await serious(page), `settings ${language}`).toEqual([]);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: credits }).click();
    expect(await serious(page), `credits ${language}`).toEqual([]);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: start }).click();
    if (language === 'es') {
      // The first pass left a saved run, so Start asks before replacing it.
      await page.waitForFunction(
        () => window.__tankforge?.state().screen === 'confirm-new-run',
      );
      expect(await serious(page), `confirm ${language}`).toEqual([]);
      await page
        .getByRole('button', { name: 'Empezar una partida nueva' })
        .click();
    }
    await page.waitForFunction(
      () => window.__tankforge?.state().screen === 'game',
    );
    await page.keyboard.press('Escape');
    await page.waitForFunction(
      () => window.__tankforge?.state().screen === 'pause',
    );
    expect(await serious(page), `pause ${language}`).toEqual([]);
    await page.getByRole('button', { name: /Quit|Salir/ }).click();
    await page.waitForFunction(
      () => window.__tankforge?.state().screen === 'title',
    );
  }
});

async function screenIs(page: Page, name: string): Promise<void> {
  await page.waitForFunction(
    (expected) => window.__tankforge?.state().screen === expected,
    name,
  );
}

test('campaign screens have no serious axe violations', async ({ page }) => {
  // Five axe runs and a whole campaign played through the hook.
  test.setTimeout(300_000);
  await open(page);
  await page.getByRole('button', { name: 'Start' }).click();
  await screenIs(page, 'game');

  // The level intro is a caption over the field.
  await expect(page.locator('.intro')).toBeVisible();
  expect(await serious(page), 'level intro').toEqual([]);

  const win = async (): Promise<void> => {
    await page.evaluate(() => {
      window.__tankforge?.winLevel();
    });
  };
  const chooseFirstCard = async (): Promise<void> => {
    await screenIs(page, 'upgrade');
    // Fire is ignored for a moment so the last shot does not pick a card.
    await page.waitForFunction(
      () => window.__tankforge?.state().upgrade?.ready === true,
    );
    await page.keyboard.press('Enter');
    await screenIs(page, 'game');
  };

  await win();
  await screenIs(page, 'upgrade');
  await page.waitForFunction(
    () => window.__tankforge?.state().upgrade?.ready === true,
  );
  expect(await serious(page), 'upgrade cards').toEqual([]);
  await page.keyboard.press('Enter');
  await screenIs(page, 'game');

  await page.evaluate(() => {
    window.__tankforge?.loseLevel();
  });
  await screenIs(page, 'lost');
  expect(await serious(page), 'retry').toEqual([]);
  await page.getByRole('button', { name: 'Quit to title' }).click();
  await screenIs(page, 'title');
  // The run is saved, so the title offers to continue it.
  await expect(page.getByRole('button', { name: /^Continue/ })).toBeVisible();
  expect(await serious(page), 'title with a saved run').toEqual([]);

  await page.getByRole('button', { name: /^Continue/ }).click();
  // The run resumes at level 2: fifteen more cards take every upgrade to its
  // maximum, so level 17 leads straight to the last one.
  await screenIs(page, 'game');
  for (let level = 1; level < 16; level++) {
    await win();
    await chooseFirstCard();
  }
  await win();
  await screenIs(page, 'game');
  await win();
  await screenIs(page, 'victory');
  expect(await serious(page), 'victory').toEqual([]);
});

test('editor, library and shared level screens have no serious axe violations', async ({
  page,
  baseURL,
}) => {
  // Seven axe runs and many screen changes on a software-rendered page.
  test.setTimeout(300_000);
  const base = baseURL ?? '';
  const level = JSON.parse(
    readFileSync('src/levels/campaign/03.json', 'utf8'),
  ) as object;
  const link = `${base}#map=${await encodeLevel(level as never)}`;

  // A damaged link shows the error screen.
  await page.goto(`${base}#map=1.!!!`);
  await page.waitForFunction(() => window.__tankforge?.ready === true);
  await screenIs(page, 'shared-error');
  expect(await serious(page), 'shared error').toEqual([]);
  await page.getByRole('button', { name: 'Go to the title screen' }).click();
  await screenIs(page, 'title');

  await page.goto(link);
  await screenIs(page, 'shared');
  expect(await serious(page), 'shared level').toEqual([]);

  await page.getByRole('button', { name: 'Edit a copy' }).click();
  await screenIs(page, 'editor');
  expect(await serious(page), 'editor').toEqual([]);
  await page.keyboard.press('F1');
  await expect(page.locator('.editor-help-screen')).toBeVisible();
  expect(await serious(page), 'editor help').toEqual([]);
  await page.keyboard.press('Escape');
  await expect(page.locator('.editor-help-screen')).toBeHidden();

  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved to My levels.')).toBeVisible();
  await page.getByRole('button', { name: 'Exit' }).click();
  await screenIs(page, 'title');
  await page.getByRole('button', { name: 'Level editor' }).click();
  await screenIs(page, 'editor-start');
  expect(await serious(page), 'editor start').toEqual([]);
  await page.getByRole('button', { name: /^My levels \(1\)/ }).click();
  await screenIs(page, 'library');
  expect(await serious(page), 'library').toEqual([]);
  await page.locator('.library-thumb').first().click();
  await screenIs(page, 'library-level');
  expect(await serious(page), 'library level').toEqual([]);
});
