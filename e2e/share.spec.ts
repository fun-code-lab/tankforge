import { readFileSync } from 'node:fs';
import { chromium, firefox } from '@playwright/test';
import type { Browser, BrowserType, Page } from '@playwright/test';
import type { Level } from '../src/core/level/types';
import { encodeLevel } from '../src/core/share/codec';
import { expect, test } from './support/page';

test.use({ viewport: { width: 1024, height: 640 } });

const COLUMNS = 36;
const ROWS = 20;
const SIZE = { width: 1024, height: 640 };

function campaignLevel(index: number): Level {
  const file = `src/levels/campaign/${String(index + 1).padStart(2, '0')}.json`;
  return JSON.parse(readFileSync(file, 'utf8')) as Level;
}

async function linkOf(level: Level, base: string): Promise<string> {
  return `${base}#map=${await encodeLevel(level)}`;
}

async function screenIs(page: Page, name: string): Promise<void> {
  await page.waitForFunction(
    (expected) => window.__tankforge?.state().screen === expected,
    name,
  );
}

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__tankforge?.ready === true);
}

/** Records what the page writes to the clipboard, so every browser can be read the same way. */
async function recordClipboard(page: Page, refuse = false): Promise<void> {
  await page.addInitScript((refused) => {
    const copied: string[] = [];
    Object.defineProperty(window, '__copied', { value: copied });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (text: string) => {
          if (refused) return Promise.reject(new Error('refused'));
          copied.push(text);
          return Promise.resolve();
        },
      },
    });
  }, refuse);
}

async function copiedText(page: Page): Promise<string> {
  await page.waitForFunction(
    () => (window as unknown as { __copied: string[] }).__copied.length > 0,
  );
  return page.evaluate(
    () => (window as unknown as { __copied: string[] }).__copied[0],
  );
}

async function click(page: Page, x: number, y: number): Promise<void> {
  const box = await page.locator('#field canvas').boundingBox();
  if (!box) throw new Error('The field has no canvas');
  await page.mouse.click(
    box.x + ((x + 0.5) * box.width) / COLUMNS,
    box.y + ((y + 0.5) * box.height) / ROWS,
  );
}

async function editorState(page: Page) {
  return page.evaluate(() => {
    const state = window.__tankforge?.state().editor;
    if (!state) throw new Error('The editor is not open');
    return state;
  });
}

/** A complete level named `name`, drawn in a new editor. */
async function drawLevel(page: Page, name: string): Promise<void> {
  await page.goto('./');
  await ready(page);
  await page.getByRole('button', { name: 'Level editor' }).click();
  await screenIs(page, 'editor-start');
  await page.getByRole('button', { name: 'New empty level' }).click();
  await screenIs(page, 'editor');
  await page.keyboard.press('b');
  await click(page, 17, 17);
  await page.keyboard.press('p');
  await click(page, 12, 17);
  await page.keyboard.press('p');
  await click(page, 22, 17);
  await page.getByRole('button', { name: /^Level/ }).click();
  await page.getByLabel('Name').fill(name);
  await page.keyboard.press('Tab');
  await page.keyboard.press('2');
  await click(page, 5, 5);
  await expect.poll(async () => (await editorState(page)).canPlay).toBe(true);
}

/** Draws a level and presses "Share link"; returns what reached the clipboard. */
async function shareLevel(page: Page, name: string): Promise<string> {
  await recordClipboard(page);
  await drawLevel(page, name);
  await page.getByRole('button', { name: 'Share link' }).click();
  await expect(page.getByText('Link copied.')).toBeVisible();
  return copiedText(page);
}

test('copies a link and plays it in a clean browser context', async ({
  page,
  browser,
  baseURL,
}) => {
  const link = await shareLevel(page, 'Shared by link');
  expect(link.startsWith(`${baseURL ?? ''}#map=1.`)).toBe(true);

  const clean = await browser.newContext({ viewport: SIZE, baseURL });
  try {
    const other = await clean.newPage();
    await other.goto(link);
    await ready(other);
    await screenIs(other, 'shared');
    await expect(
      other.getByRole('heading', { name: 'Shared level' }),
    ).toBeVisible();
    await expect(other.getByText('Level name: Shared by link')).toBeVisible();
    // Nothing is saved, and the address no longer holds the level.
    expect(await other.evaluate(() => location.hash)).toBe('');
    expect(
      await other.evaluate(() => localStorage.getItem('tankforge.levels')),
    ).toBeNull();
    await other.getByRole('button', { name: 'Play', exact: true }).click();
    await screenIs(other, 'game');
    expect(
      await other.evaluate(() => window.__tankforge?.state().session),
    ).toBe('running');

    // Reloading does not bring the preview back.
    await other.reload();
    await ready(other);
    await screenIs(other, 'title');
  } finally {
    await clean.close();
  }
});

test('edits a copy of a shared level', async ({ page, baseURL }) => {
  const level = { ...campaignLevel(2), name: 'Somebody else' };
  await page.goto(await linkOf(level, baseURL ?? ''));
  await ready(page);
  await screenIs(page, 'shared');
  await page.getByRole('button', { name: 'Edit a copy' }).click();
  await screenIs(page, 'editor');
  const state = await editorState(page);
  expect(state.name).toBe('Somebody else');
  expect(state.terrain).toEqual(level.terrain);
  expect(state.dirty).toBe(false);
  expect(
    await page.evaluate(() => localStorage.getItem('tankforge.levels')),
  ).toBeNull();

  // Editing the copy is the author's own: it saves as a new library level.
  await page.keyboard.press('1');
  await click(page, 0, 0);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved to My levels.')).toBeVisible();
  await page.getByRole('button', { name: 'Exit' }).click();
  await screenIs(page, 'title');
  await page.getByRole('button', { name: 'Level editor' }).click();
  await expect(
    page.getByRole('button', { name: /^My levels \(1\)/ }),
  ).toBeVisible();
});

test('shows a name with HTML as plain text', async ({ page, baseURL }) => {
  const name = '<img src=x onerror=pwned=1><b>x</b>';
  await page.goto(await linkOf({ ...campaignLevel(0), name }, baseURL ?? ''));
  await ready(page);
  await screenIs(page, 'shared');
  await expect(page.locator('.screen-shared')).toContainText(name);
  expect(await page.locator('#ui img, #ui b').count()).toBe(0);
  // Give an image that did load a chance to fail and run its handler.
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => 'pwned' in window)).toBe(false);
});

test('explains broken, too large and newer-version links', async ({
  page,
  baseURL,
}) => {
  // Five page loads in a row; a loaded host can take over a minute.
  test.setTimeout(240_000);
  const base = baseURL ?? '';
  const cases: [string, string][] = [
    ['#map=1.!!!', 'The link is damaged or incomplete.'],
    ['#map=', 'The link is damaged or incomplete.'],
    [`#map=1.${'A'.repeat(9000)}`, 'The link is too large'],
    ['#map=2.AAAA', 'made with a newer version of the game'],
    [
      (await linkOf({ ...campaignLevel(0), roster: [] }, base)).slice(
        base.length,
      ),
      'not a valid level',
    ],
  ];
  for (const [hash, text] of cases) {
    await page.goto(`${base}${hash}`);
    await ready(page);
    await screenIs(page, 'shared-error');
    await expect(
      page.getByRole('heading', { name: 'This link cannot be opened' }),
    ).toBeVisible();
    await expect(page.locator('.screen-shared-error')).toContainText(text);
    expect(await page.evaluate(() => location.hash)).toBe('');
    await page.getByRole('button', { name: 'Go to the title screen' }).click();
    await screenIs(page, 'title');
  }
});

test('asks before leaving a game in progress', async ({ page }) => {
  const level = campaignLevel(0);
  await page.goto('./');
  await ready(page);
  await page.evaluate((start) => {
    window.__tankforge?.start({ level: start, seed: 5 });
  }, level);
  await screenIs(page, 'game');
  const hash = await linkOf({ ...level, name: 'Incoming' }, '');

  await page.evaluate((next) => {
    location.hash = next;
  }, hash);
  await screenIs(page, 'shared-leave');
  expect(await page.evaluate(() => window.__tankforge?.state().session)).toBe(
    'paused',
  );
  await expect(
    page.getByRole('button', { name: 'Keep what I was doing' }),
  ).toBeFocused();

  // Keeping the game puts the pause menu back; the game is still there.
  await page.getByRole('button', { name: 'Keep what I was doing' }).click();
  await screenIs(page, 'pause');
  expect(await page.evaluate(() => window.__tankforge?.state().stepCount)).toBe(
    0,
  );

  await page.evaluate((next) => {
    location.hash = next;
  }, hash);
  await screenIs(page, 'shared-leave');
  await page.getByRole('button', { name: 'Open the shared level' }).click();
  await screenIs(page, 'shared');
  await expect(page.getByText('Level name: Incoming')).toBeVisible();
  expect(await page.evaluate(() => window.__tankforge?.state().session)).toBe(
    null,
  );
});

test('offers the link to copy by hand when the browser refuses', async ({
  page,
}) => {
  await recordClipboard(page, true);
  await drawLevel(page, 'By hand');
  await page.getByRole('button', { name: 'Share link' }).click();
  const field = page.getByLabel('Link to this level');
  await expect(field).toBeVisible();
  await expect(field).toBeFocused();
  const link = await field.inputValue();
  expect(link).toContain('#map=1.');
  expect((await editorState(page)).shareLink).toBe(link);
});

// A link made in one browser opens in the other, both ways.
for (const [maker, opener] of [
  [chromium, firefox],
  [firefox, chromium],
] as const) {
  test(`opens in ${opener.name()} a link made in ${maker.name()}`, async ({
    baseURL,
  }) => {
    test.setTimeout(240_000);
    const launch = (type: BrowserType): Promise<Browser> =>
      type.launch(
        type === chromium
          ? { args: ['--use-angle=swiftshader'] }
          : { firefoxUserPrefs: { 'webgl.force-enabled': true } },
      );
    const first = await launch(maker);
    let link: string;
    try {
      const context = await first.newContext({ viewport: SIZE, baseURL });
      const page = await context.newPage();
      link = await shareLevel(page, 'Across browsers');
    } finally {
      await first.close();
    }
    const second = await launch(opener);
    try {
      const context = await second.newContext({ viewport: SIZE, baseURL });
      const page = await context.newPage();
      await page.goto(link);
      await ready(page);
      await screenIs(page, 'shared');
      await expect(page.getByText('Level name: Across browsers')).toBeVisible();
    } finally {
      await second.close();
    }
  });
}
