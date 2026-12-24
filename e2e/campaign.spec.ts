import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './support/page';
import type { Page } from '@playwright/test';

const LEVELS = 18;
/** Every stack of every upgrade: after this many picks nothing is offered. */
const UPGRADE_STACKS = 16;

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

async function expectScreen(page: Page, name: string): Promise<void> {
  await expect.poll(async () => (await state(page)).screen).toBe(name);
}

async function winLevel(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.__tankforge?.winLevel();
  });
}

async function loseLevel(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.__tankforge?.loseLevel();
  });
}

/** The card the first player has selected, by upgrade id. */
async function selectedCard(page: Page): Promise<string> {
  const id = await page
    .locator('[data-player="0"] [data-selected="true"]')
    .getAttribute('data-upgrade');
  if (id === null) throw new Error('No card selected');
  return id;
}

/** Wins the level, then confirms the first card. Returns the chosen upgrade. */
async function winAndChoose(page: Page): Promise<string> {
  await winLevel(page);
  await expectScreen(page, 'upgrade');
  // Fire is ignored for a moment, so a last shot does not pick a card.
  await expect.poll(async () => (await state(page)).upgrade?.ready).toBe(true);
  const id = await selectedCard(page);
  await page.keyboard.press('Enter');
  await expectScreen(page, 'game');
  return id;
}

async function startCampaign(page: Page): Promise<void> {
  await open(page);
  await expect(page.getByRole('button', { name: 'Start' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expectScreen(page, 'game');
}

test('plays from level 1 to victory', async ({ page }) => {
  await startCampaign(page);
  // The level intro holds the game and names the level.
  expect((await state(page)).intro).toBe(true);
  await expect(page.locator('.intro')).toContainText(
    `Level 1 of ${String(LEVELS)}`,
  );
  expect((await state(page)).stepCount).toBe(0);

  const chosen: string[] = [];
  for (let level = 0; level < LEVELS - 1; level++) {
    expect((await state(page)).run).toMatchObject({ level, phase: 'playing' });
    if (level < UPGRADE_STACKS) chosen.push(await winAndChoose(page));
    else {
      // Everything is at its maximum: the next level starts at once.
      await winLevel(page);
      await expectScreen(page, 'game');
    }
    const next = await state(page);
    // The chosen upgrade is active in the next level.
    expect(next.run?.level).toBe(level + 1);
    expect(next.players[0].upgrades).toEqual(chosen);
    expect(next.stepCount).toBe(0);
  }

  await winLevel(page);
  await expectScreen(page, 'victory');
  await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
  await expect(page.getByText('Time:')).toBeVisible();
  const finished = await state(page);
  expect(finished.run?.phase).toBe('victory');
  const score = finished.run?.score ?? 0;
  expect(score).toBeGreaterThan(0);
  await expect(page.getByText(`Score: ${String(score)}`)).toBeVisible();

  // Victory removes the saved run and updates the best score.
  const stored = await page.evaluate(() => ({
    run: window.localStorage.getItem('tankforge.run'),
    best: window.localStorage.getItem('tankforge.best'),
  }));
  expect(stored.run).toBeNull();
  expect(JSON.parse(stored.best ?? 'null')).toEqual({
    version: 1,
    data: score,
  });

  // The title no longer offers Continue and shows the best score.
  await page.getByRole('button', { name: 'Quit to title' }).click();
  await expectScreen(page, 'title');
  await expect(page.getByRole('button', { name: /^Continue/ })).toHaveCount(0);
  await expect(page.getByText(`Best score: ${String(score)}`)).toBeVisible();
});

test('continues at the start of the saved level after reloading', async ({
  page,
}) => {
  await startCampaign(page);
  const id = await winAndChoose(page);
  // The run is saved at the start of level 2.
  expect((await state(page)).run).toMatchObject({ level: 1 });

  await page.reload();
  await page.waitForFunction(() => window.__tankforge?.ready === true);
  await expectScreen(page, 'title');
  const resume = page.getByRole('button', {
    name: `Continue: level 2 of ${String(LEVELS)}`,
  });
  await expect(resume).toBeFocused();
  await page.keyboard.press('Enter');
  await expectScreen(page, 'game');
  const resumed = await state(page);
  expect(resumed.run).toMatchObject({ level: 1, phase: 'playing' });
  expect(resumed.players[0].upgrades).toEqual([id]);
  expect(resumed.stepCount).toBe(0);
  await expect(page.locator('.intro')).toContainText(
    `Level 2 of ${String(LEVELS)}`,
  );
});

test('retry keeps upgrades and resets the score', async ({ page }) => {
  await startCampaign(page);
  const id = await winAndChoose(page);
  const before = await state(page);
  expect(before.run?.score).toBeGreaterThan(0);

  await loseLevel(page);
  await expectScreen(page, 'lost');
  await expect(page.getByText('score back to 0')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry level' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expectScreen(page, 'game');

  const after = await state(page);
  expect(after.run).toMatchObject({ level: 1, attempt: 1, score: 0 });
  expect(after.players[0].upgrades).toEqual([id]);
  expect(after.reserve).toBe(2);
  await expect(page.getByRole('img', { name: 'Score: 0' })).toBeVisible();
});

test('asks before replacing a saved run', async ({ page }) => {
  await startCampaign(page);
  const seed = async (): Promise<number> =>
    page.evaluate(
      () =>
        (
          JSON.parse(
            window.localStorage.getItem('tankforge.run') ?? 'null',
          ) as { data: { seed: number } }
        ).data.seed,
    );
  const first = await seed();

  await page.reload();
  await page.waitForFunction(() => window.__tankforge?.ready === true);
  await expectScreen(page, 'title');
  await page.getByRole('button', { name: 'Start', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expectScreen(page, 'confirm-new-run');
  // The safe answer is the first one: nothing is lost by pressing Enter.
  await expect(
    page.getByRole('button', { name: 'Keep the saved run' }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expectScreen(page, 'title');
  expect(await seed()).toBe(first);

  await page.getByRole('button', { name: 'Start', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expectScreen(page, 'confirm-new-run');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expectScreen(page, 'game');
  expect((await state(page)).run).toMatchObject({ level: 0, attempt: 0 });
  expect(await seed()).not.toBe(first);
});

test('the level intro and the upgrade screen have no serious axe violations', async ({
  page,
}) => {
  const serious = async (): Promise<string[]> => {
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
      .map(
        ({ id, nodes }) => `${id}: ${nodes.map((n) => n.target).join(', ')}`,
      );
  };
  await startCampaign(page);
  expect(await serious(), 'intro').toEqual([]);
  await winLevel(page);
  await expectScreen(page, 'upgrade');
  expect(await serious(), 'upgrade').toEqual([]);
});
