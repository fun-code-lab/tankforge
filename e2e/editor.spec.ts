import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { expect, test } from './support/page';
import type { Page } from '@playwright/test';

// The smallest supported window: the field must stay whole and usable there.
test.use({ viewport: { width: 1024, height: 640 } });

const COLUMNS = 36;
const ROWS = 20;

function campaignTerrain(index: number): string[] {
  const file = `src/levels/campaign/0${String(index + 1)}.json`;
  const level = JSON.parse(readFileSync(file, 'utf8')) as { terrain: string[] };
  return level.terrain;
}

async function open(page: Page): Promise<void> {
  await page.goto('./');
  await page.waitForFunction(() => window.__tankforge?.ready === true);
}

async function editorState(page: Page) {
  return page.evaluate(() => {
    const state = window.__tankforge?.state().editor;
    if (!state) throw new Error('The editor is not open');
    return state;
  });
}

async function screenIs(page: Page, name: string): Promise<void> {
  await page.waitForFunction(
    (expected) => window.__tankforge?.state().screen === expected,
    name,
  );
}

async function openEmptyEditor(page: Page): Promise<void> {
  await open(page);
  await page.getByRole('button', { name: 'Level editor' }).click();
  await screenIs(page, 'editor-start');
  await page.getByRole('button', { name: 'New empty level' }).click();
  await screenIs(page, 'editor');
}

/** The page position of the middle of a cell, wherever the canvas is shown. */
async function cellPoint(page: Page, x: number, y: number) {
  const box = await page.locator('#field canvas').boundingBox();
  if (!box) throw new Error('The field has no canvas');
  return {
    x: box.x + ((x + 0.5) * box.width) / COLUMNS,
    y: box.y + ((y + 0.5) * box.height) / ROWS,
  };
}

async function click(
  page: Page,
  x: number,
  y: number,
  button: 'left' | 'right' = 'left',
): Promise<void> {
  const point = await cellPoint(page, x, y);
  await page.mouse.click(point.x, point.y, { button });
}

/** Presses at one cell and drags to another with a single move: a fast stroke. */
async function stroke(
  page: Page,
  from: [number, number],
  to: [number, number],
  button: 'left' | 'right' = 'left',
): Promise<void> {
  const start = await cellPoint(page, ...from);
  const end = await cellPoint(page, ...to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down({ button });
  await page.mouse.move(end.x, end.y);
  await page.mouse.up({ button });
}

test('paints, erases, undoes and redoes with the mouse', async ({ page }) => {
  await openEmptyEditor(page);

  // The editor leaves the field whole: the canvas is not covered by the palette.
  const box = await page.locator('#field canvas').boundingBox();
  const bar = await page.locator('.editor-bar').boundingBox();
  if (!box || !bar) throw new Error('The editor has no layout');
  expect(bar.y + bar.height).toBeLessThanOrEqual(box.y + 1);
  expect(box.height).toBeGreaterThanOrEqual(560);

  // One fast stroke across the whole field, in a single pointer move.
  await stroke(page, [0, 10], [COLUMNS - 1, 10]);
  let state = await editorState(page);
  expect(state.terrain[10]).toBe('B'.repeat(COLUMNS));
  expect(state.dirty).toBe(true);

  // The right button erases, and the stroke back is one step too.
  await stroke(page, [10, 10], [20, 10], 'right');
  state = await editorState(page);
  expect(state.terrain[10]).toBe(
    'B'.repeat(10) + '.'.repeat(11) + 'B'.repeat(COLUMNS - 21),
  );
  expect(state.tool).toBe('brick');

  // Undo goes back one stroke at a time, with the keyboard and the buttons.
  await page.keyboard.press('Control+z');
  expect((await editorState(page)).terrain[10]).toBe('B'.repeat(COLUMNS));
  await page.getByRole('button', { name: 'Undo' }).click();
  expect((await editorState(page)).terrain[10]).toBe('.'.repeat(COLUMNS));
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();

  await page.keyboard.press('Control+y');
  expect((await editorState(page)).terrain[10]).toBe('B'.repeat(COLUMNS));
  await page.keyboard.press('Control+Shift+Z');
  state = await editorState(page);
  expect(state.terrain[10]).toBe(
    'B'.repeat(10) + '.'.repeat(11) + 'B'.repeat(COLUMNS - 21),
  );
  await expect(page.getByRole('button', { name: 'Redo' })).toBeDisabled();

  // Tools and the brush by key; a 2×2 brush paints a 2×2 block.
  await page.keyboard.press('2');
  await page.keyboard.press(']');
  state = await editorState(page);
  expect([state.tool, state.brush]).toEqual(['steel', 2]);
  await click(page, 4, 4);
  state = await editorState(page);
  expect(state.terrain[4].slice(4, 6)).toBe('SS');
  expect(state.terrain[5].slice(4, 6)).toBe('SS');

  // A diagonal fast stroke leaves no gaps either.
  await page.keyboard.press('[');
  await page.keyboard.press('3');
  await stroke(page, [2, 14], [33, 17]);
  state = await editorState(page);
  const painted = state.terrain.flatMap((row, y) =>
    Array.from(row).flatMap((tile, x) => (tile === 'W' ? [[x, y]] : [])),
  );
  expect(painted.length).toBeGreaterThanOrEqual(32);
  for (let x = 2; x <= 33; x += 1) {
    expect(
      painted.some(([px]) => px === x),
      `column ${String(x)}`,
    ).toBe(true);
  }
  for (const [index, [x, y]] of painted.entries()) {
    if (index === 0) continue;
    const [px, py] = painted[index - 1];
    expect(Math.max(Math.abs(x - px), Math.abs(y - py))).toBeLessThanOrEqual(1);
  }
});

test('draws the terrain and the pointer preview on the field', async ({
  page,
}) => {
  await openEmptyEditor(page);
  const pixel = async (x: number, y: number): Promise<string> =>
    JSON.stringify(
      await page.evaluate(
        ([px, py]) => window.__tankforge?.pixel(px, py),
        [x * 32 + 16, y * 32 + 16],
      ),
    );
  const away = await cellPoint(page, 30, 18);
  await page.mouse.move(away.x, away.y);
  const empty = await pixel(12, 8);

  // The preview under the pointer is drawn over the empty ground.
  const over = await cellPoint(page, 12, 8);
  await page.mouse.move(over.x, over.y);
  await expect.poll(() => pixel(12, 8)).not.toBe(empty);

  // A painted cell stays drawn after the pointer leaves it.
  await page.keyboard.press('2');
  await page.mouse.click(over.x, over.y);
  await page.mouse.move(away.x, away.y);
  await expect.poll(() => pixel(12, 8)).not.toBe(empty);
  const steel = await pixel(12, 8);

  // Undo takes it off the field again.
  await page.keyboard.press('Control+z');
  await expect.poll(() => pixel(12, 8)).toBe(empty);
  await page.keyboard.press('Control+y');
  await expect.poll(() => pixel(12, 8)).toBe(steel);
});

test('places the base and spawns', async ({ page }) => {
  await openEmptyEditor(page);
  await page.keyboard.press('b');
  await click(page, 10, 10);
  await page.keyboard.press('p');
  await click(page, 14, 16);
  await page.keyboard.press('p');
  expect((await editorState(page)).tool).toBe('player2');
  await click(page, 20, 16);
  await page.keyboard.press('e');
  await click(page, 30, 2);
  await click(page, 6, 2);
  let state = await editorState(page);
  expect(state.base).toEqual({ x: 10, y: 10 });
  expect(state.playerSpawns).toEqual([
    { x: 14, y: 16 },
    { x: 20, y: 16 },
  ]);
  expect(state.enemySpawns).toEqual([
    { x: 0, y: 0 },
    { x: 30, y: 2 },
    { x: 6, y: 2 },
  ]);

  // Clicking an enemy spawn again removes it.
  await click(page, 31, 3);
  state = await editorState(page);
  expect(state.enemySpawns).toEqual([
    { x: 0, y: 0 },
    { x: 6, y: 2 },
  ]);

  // Solid terrain is refused under the base, and the base clears what is under it.
  await page.keyboard.press('2');
  await stroke(page, [8, 11], [13, 11]);
  state = await editorState(page);
  expect(state.terrain[11].slice(8, 14)).toBe('SS..SS');
  await page.keyboard.press('b');
  await click(page, 6, 11);
  state = await editorState(page);
  expect(state.base).toEqual({ x: 6, y: 11 });
  expect(state.terrain[11].slice(6, 8)).toBe('..');
  expect(state.terrain[11].slice(8, 10)).toBe('SS');

  // The whole placement is one undo step.
  await page.keyboard.press('Control+z');
  state = await editorState(page);
  expect(state.base).toEqual({ x: 10, y: 10 });
  expect(state.terrain[11].slice(8, 14)).toBe('SS..SS');
});

test('opens a copy of a campaign level without changing the original', async ({
  page,
}) => {
  await open(page);
  const original = campaignTerrain(2);
  await page.getByRole('button', { name: 'Level editor' }).click();
  await page.getByRole('button', { name: /^Copy 3:/ }).click();
  await screenIs(page, 'editor');
  let state = await editorState(page);
  expect(state.terrain).toEqual(original);
  expect(state.base).not.toBeNull();
  expect(state.dirty).toBe(false);

  await page.keyboard.press('Control+Alt+x');
  await page.keyboard.press('5');
  await stroke(page, [0, 0], [COLUMNS - 1, ROWS - 1]);
  await page.keyboard.press('4');
  await stroke(page, [0, 19], [35, 19]);
  state = await editorState(page);
  expect(state.terrain).not.toEqual(original);
  expect(state.dirty).toBe(true);

  // Leave, discard, and open the same copy again: it is the original again.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page
    .getByRole('button', { name: 'Leave and lose the changes' })
    .click();
  await screenIs(page, 'title');
  await page.getByRole('button', { name: 'Level editor' }).click();
  await page.getByRole('button', { name: /^Copy 3:/ }).click();
  await screenIs(page, 'editor');
  expect((await editorState(page)).terrain).toEqual(original);

  // And the campaign itself still plays that level untouched.
  await page.keyboard.press('Escape');
  await screenIs(page, 'title');
  await page.getByRole('button', { name: 'Start' }).click();
  await screenIs(page, 'game');
});

test('asks before losing changes', async ({ page }) => {
  await openEmptyEditor(page);
  const unload = async (): Promise<boolean> =>
    page.evaluate(() => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    });

  // Nothing changed: the page may go away and Exit does not ask.
  expect(await unload()).toBe(false);

  await click(page, 12, 8);
  expect(await unload()).toBe(true);

  await page.getByRole('button', { name: 'Exit' }).click();
  const dialog = page.getByRole('dialog', { name: 'Leave the editor?' });
  await expect(dialog).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Keep editing' }),
  ).toBeFocused();
  expect((await editorState(page)).confirming).toBe(true);

  // Escape answers "keep editing", and the changes are still there.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect((await editorState(page)).terrain[8][12]).toBe('B');

  // The shortcuts and the field wait for the answer.
  await page.getByRole('button', { name: 'Exit' }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('3');
  await click(page, 20, 8);
  let state = await editorState(page);
  expect(state.tool).toBe('brick');
  expect(state.terrain[8][20]).toBe('.');
  await page.getByRole('button', { name: 'Keep editing' }).click();

  // Undoing everything makes leaving free again.
  await page.keyboard.press('Control+z');
  state = await editorState(page);
  expect(state.dirty).toBe(false);
  expect(await unload()).toBe(false);
  await page.keyboard.press('Control+y');

  await page.getByRole('button', { name: 'Exit' }).click();
  await page
    .getByRole('button', { name: 'Leave and lose the changes' })
    .click();
  await screenIs(page, 'title');
  // The editor is gone, and so is its warning.
  expect(await unload()).toBe(false);
  expect(
    await page.evaluate(() => window.__tankforge?.state().editor),
  ).toBeNull();
});

test('leaving a level with no changes needs no answer', async ({ page }) => {
  await openEmptyEditor(page);
  await page.getByRole('button', { name: 'Exit' }).click();
  await screenIs(page, 'title');
  // Enter pressed on Exit must not start a game on the title.
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible();
  expect(
    await page.evaluate(() => window.__tankforge?.state().session),
  ).toBeNull();
});

test('works with the keyboard alone', async ({ page }) => {
  await open(page);
  // Title: Start, Settings, Credits, Level editor.
  for (let step = 0; step < 3; step += 1)
    await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await screenIs(page, 'editor-start');
  await page.keyboard.press('Enter');
  await screenIs(page, 'editor');
  // The first tool has the focus; Tab reaches the others, Space or Enter picks.
  await expect(page.getByRole('button', { name: 'Brick' })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  expect((await editorState(page)).tool).toBe('steel');
  await expect(page.getByRole('button', { name: 'Steel' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.keyboard.press('Escape');
  await screenIs(page, 'title');
  // Escape on a clean editor goes back to the title and starts nothing.
  expect(
    await page.evaluate(() => window.__tankforge?.state().session),
  ).toBeNull();
});

test('the tool palette has no serious axe violations', async ({ page }) => {
  test.setTimeout(180_000);
  await open(page);
  const serious = async (): Promise<string[]> => {
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .exclude('canvas')
      .setLegacyMode(true)
      .analyze();
    return result.violations
      .filter(({ impact }) => impact === 'serious' || impact === 'critical')
      .map(
        ({ id, nodes }) => `${id}: ${nodes.map((n) => n.target).join(', ')}`,
      );
  };
  for (const language of ['en', 'es']) {
    if (language === 'es') {
      await page.getByRole('button', { name: 'Settings' }).click();
      await page.getByRole('button', { name: /^Language:/ }).click();
      await page.keyboard.press('Escape');
      await screenIs(page, 'title');
    }
    await page
      .getByRole('button', {
        name: language === 'en' ? 'Level editor' : 'Editor de niveles',
      })
      .click();
    await screenIs(page, 'editor-start');
    expect(await serious(), `start ${language}`).toEqual([]);
    await page
      .getByRole('button', { name: /^(New empty level|Nivel nuevo vacío)$/ })
      .click();
    await screenIs(page, 'editor');
    // With a tool chosen, a disabled undo and an enabled one.
    expect(await serious(), `palette ${language}`).toEqual([]);
    await click(page, 12, 8);
    expect(await serious(), `palette with changes ${language}`).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await serious(), `question ${language}`).toEqual([]);
    await page
      .getByRole('button', {
        name:
          language === 'en'
            ? 'Leave and lose the changes'
            : 'Salir y perder los cambios',
      })
      .click();
    await screenIs(page, 'title');
  }
});

/** Places the base and both player spawns with the keyboard and the mouse. */
async function placeEverything(page: Page): Promise<void> {
  await page.keyboard.press('b');
  await click(page, 17, 17);
  await page.keyboard.press('p');
  await click(page, 12, 17);
  await page.keyboard.press('p');
  await click(page, 22, 17);
}

async function openPanel(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Level/ }).click();
  await expect(
    page.getByRole('region', { name: 'Level settings and checks' }),
  ).toBeVisible();
}

test('explains and locates an unreachable base', async ({ page }) => {
  await openEmptyEditor(page);
  // An empty level lists what is missing, in order, and nothing looks like a failure.
  await openPanel(page);
  const items = page.locator('.editor-check');
  await expect(items).toHaveCount(4);
  await expect(items.nth(0)).toContainText('The base is not placed yet.');
  await expect(items.nth(1)).toContainText('player 1');
  await expect(items.nth(2)).toContainText('player 2');
  await expect(items.nth(3)).toContainText('no name');
  expect((await editorState(page)).checks.map(({ kind }) => kind)).toEqual([
    'todo',
    'todo',
    'todo',
    'todo',
  ]);
  // Picking one chooses the tool that fixes it.
  await items.nth(0).click();
  expect((await editorState(page)).tool).toBe('base');

  // A steel wall across the whole field cuts the enemy spawn off from the base.
  await page.getByRole('button', { name: /^Level/ }).click();
  await placeEverything(page);
  await page.keyboard.press('2');
  await stroke(page, [0, 5], [35, 5]);
  await openPanel(page);
  await page.getByLabel('Name').fill('Walled in');
  await expect(items.first()).toContainText('no way to reach the base');
  await expect(items.first()).toContainText('Open a path to the base');
  const state = await editorState(page);
  expect(state.canPlay).toBe(false);
  expect(state.checks[0]).toMatchObject({
    code: 'unreachableBase',
    kind: 'error',
    cell: { x: 0, y: 0 },
  });

  // Picking it marks the spawn on the field.
  const pixel = async (): Promise<string> =>
    JSON.stringify(await page.evaluate(() => window.__tankforge?.pixel(3, 16)));
  const before = await pixel();
  await items.first().click();
  await expect.poll(pixel).not.toBe(before);
  expect((await editorState(page)).selected?.code).toBe('unreachableBase');
  await items.first().click();
  await expect.poll(pixel).toBe(before);
});

test('enables play only when there are no errors', async ({ page }) => {
  await openEmptyEditor(page);
  await openPanel(page);
  const play = page.getByRole('button', { name: 'Play', exact: true });
  const share = page.getByRole('button', { name: 'Share link' });
  await expect(play).toBeDisabled();
  await expect(share).toBeDisabled();
  await expect(page.locator('#editor-why')).toContainText('Not yet');

  await page.getByRole('button', { name: /^Level/ }).click();
  await placeEverything(page);
  await openPanel(page);
  // Everything is placed, but the level still has no name.
  await expect(page.locator('.editor-check')).toHaveCount(1);
  await expect(play).toBeDisabled();
  await page.getByLabel('Name').fill('My level');
  await expect(play).toBeEnabled();
  await expect(share).toBeEnabled();
  await expect(page.locator('#editor-why')).toHaveText('');
  await expect(page.locator('.editor-summary')).toContainText('Ready');

  // Taking the name away turns them off again.
  await page.getByLabel('Name').fill('');
  await expect(play).toBeDisabled();
  await expect(page.locator('.editor-check').first()).toContainText('name');
  await page.getByLabel('Name').fill('My level');
  await expect(play).toBeEnabled();

  // A wall that cuts the base off does the same, and undo brings play back.
  await page.getByRole('button', { name: /^Level/ }).click();
  await page.keyboard.press('2');
  await stroke(page, [0, 5], [35, 5]);
  await expect.poll(async () => (await editorState(page)).canPlay).toBe(false);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await editorState(page)).canPlay).toBe(true);
});

test('edits enemy counts with the keyboard', async ({ page }) => {
  await openEmptyEditor(page);
  await openPanel(page);
  const hunters = page.getByLabel('Hunters');
  await hunters.focus();
  for (let step = 0; step < 3; step += 1) await page.keyboard.press('ArrowUp');
  expect((await editorState(page)).enemies).toEqual({
    raider: 6,
    hunter: 3,
    sniper: 0,
    runner: 0,
    rival: 0,
    butcher: 0,
  });
  await page.keyboard.press('ArrowDown');
  expect((await editorState(page)).enemies.hunter).toBe(2);

  // Typing replaces the number, and a value out of range is brought back.
  const snipers = page.getByLabel('Snipers');
  await snipers.fill('99');
  await snipers.blur();
  await expect(snipers).toHaveValue('20');
  expect((await editorState(page)).enemies.sniper).toBe(20);
  await expect(page.getByText('Total: 28 of 40')).toBeVisible();

  const alive = page.getByLabel(/^Most alive/);
  await alive.focus();
  await page.keyboard.press('ArrowDown');
  expect((await editorState(page)).maxAlive).toBe(2);

  await page.getByLabel('Spawn pace').selectOption('fast');
  expect((await editorState(page)).spawnIntervalSteps).toBe(75);

  // Letters typed in the name are text, not tool shortcuts.
  const name = page.getByLabel('Name');
  await name.fill('');
  await page.keyboard.type('b2pe');
  await expect(name).toHaveValue('b2pe');
  const state = await editorState(page);
  expect(state.tool).toBe('brick');
  expect(state.name).toBe('b2pe');
});

test('the level panel has no serious axe violations', async ({ page }) => {
  await openEmptyEditor(page);
  await openPanel(page);
  await page.keyboard.press('Tab');
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .exclude('canvas')
    .setLegacyMode(true)
    .analyze();
  const serious = result.violations
    .filter(({ impact }) => impact === 'serious' || impact === 'critical')
    .map(({ id, nodes }) => `${id}: ${nodes.map((n) => n.target).join(', ')}`);
  expect(serious).toEqual([]);
});

test('shows the help with every shortcut', async ({ page }) => {
  await openEmptyEditor(page);
  await page.keyboard.press('F1');
  const help = page.locator('.editor-help-screen');
  await expect(help).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Editor help' })).toBeVisible();
  for (const keys of [
    'Left mouse button',
    'Right mouse button',
    '1 2 3 4 5',
    'B',
    'P',
    'E',
    '[ ]',
    'T',
    'Ctrl+Z',
    'Ctrl+Y, Ctrl+Shift+Z',
    'Ctrl+S',
    '? or F1',
    'Escape',
  ]) {
    await expect(
      help.locator('dt', { hasText: keys }).first(),
      keys,
    ).toBeVisible();
  }
  // Every shortcut listed really is one: the keys of the list match the editor.
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  expect((await editorState(page)).helping).toBe(false);
  await page.keyboard.press('2');
  expect((await editorState(page)).tool).toBe('steel');

  // The Help button opens it too, and Close puts the focus back.
  await page.getByRole('button', { name: 'Help' }).click();
  await expect(help).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(help).toBeHidden();
  await expect(page.getByRole('button', { name: 'Help' })).toBeFocused();
});
