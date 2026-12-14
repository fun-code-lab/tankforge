import AxeBuilder from '@axe-core/playwright';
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
