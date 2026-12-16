import { expect, test } from './support/page';
import type { Page } from '@playwright/test';

test.use({ viewport: { width: 1024, height: 640 } });

const COLUMNS = 36;
const ROWS = 20;

async function screenIs(page: Page, name: string): Promise<void> {
  await page.waitForFunction(
    (expected) => window.__tankforge?.state().screen === expected,
    name,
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

async function openEditor(page: Page): Promise<void> {
  await page.goto('./');
  await page.waitForFunction(() => window.__tankforge?.ready === true);
  await page.getByRole('button', { name: 'Level editor' }).click();
  await screenIs(page, 'editor-start');
  await page.getByRole('button', { name: 'New empty level' }).click();
  await screenIs(page, 'editor');
}

/** Places the base and both spawns and names the level, so it can be saved as playable. */
async function buildLevel(page: Page, name: string): Promise<void> {
  await page.keyboard.press('b');
  await click(page, 17, 17);
  await page.keyboard.press('p');
  await click(page, 12, 17);
  await page.keyboard.press('p');
  await click(page, 22, 17);
  await page.getByRole('button', { name: /^Level/ }).click();
  await page.getByLabel('Name').fill(name);
  await page.getByRole('button', { name: /^Level/ }).click();
  await page.keyboard.press('2');
  await click(page, 5, 5);
}

async function editorState(page: Page) {
  return page.evaluate(() => {
    const state = window.__tankforge?.state().editor;
    if (!state) throw new Error('The editor is not open');
    return state;
  });
}

test('saves from the editor and opens it after reloading', async ({ page }) => {
  await openEditor(page);
  await buildLevel(page, 'Saved level');
  await expect.poll(async () => (await editorState(page)).canPlay).toBe(true);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved to My levels.')).toBeVisible();
  expect((await editorState(page)).dirty).toBe(false);

  await page.reload();
  await page.waitForFunction(() => window.__tankforge?.ready === true);
  await page.getByRole('button', { name: 'Level editor' }).click();
  await page.getByRole('button', { name: /^My levels \(1\)/ }).click();
  await screenIs(page, 'library');
  await expect(page.locator('.library-thumb')).toHaveCount(1);
  await page.getByRole('button', { name: /^Saved level/ }).click();
  await screenIs(page, 'library-level');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await screenIs(page, 'editor');
  const state = await editorState(page);
  expect(state.name).toBe('Saved level');
  expect(state.terrain[5][5]).toBe('S');
  expect(state.dirty).toBe(false);
});

test('asks before deleting', async ({ page }) => {
  await openEditor(page);
  await buildLevel(page, 'To delete');
  await page.keyboard.press('Control+s');
  await expect(page.getByText('Saved to My levels.')).toBeVisible();
  await page.getByRole('button', { name: 'Exit' }).click();
  await screenIs(page, 'title');
  await page.getByRole('button', { name: 'Level editor' }).click();
  await page.getByRole('button', { name: /^My levels/ }).click();
  await page.getByRole('button', { name: /^To delete/ }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await screenIs(page, 'library-delete');
  await expect(page.getByRole('button', { name: 'Keep it' })).toBeFocused();
  await page.getByRole('button', { name: 'Keep it' }).click();
  await screenIs(page, 'library-level');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await screenIs(page, 'library');
  await expect(page.locator('.library-item')).toHaveCount(0);
  await expect(page.getByText('Deleted.')).toBeVisible();
});

test('reports a full storage without losing the edit', async ({ page }) => {
  await openEditor(page);
  await buildLevel(page, 'Too big');
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException(
        'The quota has been exceeded.',
        'QuotaExceededError',
      );
    };
  });
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText(/storage is full/)).toBeVisible();
  const state = await editorState(page);
  expect(state.dirty).toBe(true);
  expect(state.name).toBe('Too big');
  expect(state.terrain[5][5]).toBe('S');
  await screenIs(page, 'editor');
});

test('uses the library with the keyboard only', async ({ page }) => {
  await openEditor(page);
  await buildLevel(page, 'Keys only');
  await page.keyboard.press('Control+s');
  await page.getByRole('button', { name: 'Exit' }).click();
  await page.getByRole('button', { name: 'Level editor' }).click();
  // New empty level, My levels: one step down.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await screenIs(page, 'library');
  await page.keyboard.press('Enter');
  await screenIs(page, 'library-level');
  await page.keyboard.press('Escape');
  await screenIs(page, 'library');
  await page.keyboard.press('Escape');
  await screenIs(page, 'editor-start');
});
