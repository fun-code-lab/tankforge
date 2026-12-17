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

async function editorState(page: Page) {
  return page.evaluate(() => {
    const state = window.__tankforge?.state().editor;
    if (!state) throw new Error('The editor is not open');
    return state;
  });
}

async function click(page: Page, x: number, y: number): Promise<void> {
  const box = await page.locator('#field canvas').boundingBox();
  if (!box) throw new Error('The field has no canvas');
  await page.mouse.click(
    box.x + ((x + 0.5) * box.width) / COLUMNS,
    box.y + ((y + 0.5) * box.height) / ROWS,
  );
}

/** A complete, valid level in the editor, with one stroke of steel on top. */
async function openPlayableEditor(page: Page): Promise<void> {
  await page.goto('./');
  await page.waitForFunction(() => window.__tankforge?.ready === true);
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
  await page.getByLabel('Name').fill('Playtest level');
  await page.getByRole('button', { name: /^Level/ }).click();
  await page.keyboard.press('2');
  await click(page, 5, 5);
  await expect.poll(async () => (await editorState(page)).canPlay).toBe(true);
}

async function winNow(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.__tankforge?.winLevel();
  });
}

test('plays the draft and returns with undo history intact', async ({
  page,
}) => {
  await openPlayableEditor(page);
  const before = await editorState(page);
  expect(before.canUndo).toBe(true);

  await page.keyboard.press('t');
  await screenIs(page, 'game');
  await expect(page.locator('.editor')).toBeHidden();
  const players = await page.evaluate(
    () => window.__tankforge?.state().players.length,
  );
  expect(players).toBe(1);

  // Typing in the game does not touch the editor.
  await page.keyboard.press('1');
  await winNow(page);
  await screenIs(page, 'won');
  // The campaign run and best score are untouched.
  expect(
    await page.evaluate(() => ({
      run: window.__tankforge?.state().run,
      saved: localStorage.getItem('tankforge.run'),
      best: localStorage.getItem('tankforge.best'),
    })),
  ).toEqual({ run: null, saved: null, best: null });

  await page.getByRole('button', { name: 'Edit' }).click();
  await screenIs(page, 'editor');
  await expect(page.locator('.editor')).toBeVisible();
  const after = await editorState(page);
  expect(after.terrain).toEqual(before.terrain);
  expect(after.base).toEqual(before.base);
  expect(after.name).toBe(before.name);
  expect(after.canUndo).toBe(true);
  expect(after.dirty).toBe(true);

  // Undo still walks back through the history.
  await page.keyboard.press('Control+z');
  expect((await editorState(page)).terrain[5][5]).toBe('.');
});

test('plays again with another seed', async ({ page }) => {
  await openPlayableEditor(page);
  await page.getByRole('button', { name: /^Level/ }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await screenIs(page, 'game');
  await winNow(page);
  await screenIs(page, 'won');
  await page.getByRole('button', { name: 'Play again' }).click();
  await screenIs(page, 'game');
  const state = await page.evaluate(() => window.__tankforge?.state());
  expect(state?.session).toBe('running');
  expect(state?.status).toBe('playing');
  expect(state?.stepCount ?? 0).toBeLessThan(30);
  // The editor is still there to come back to.
  await page.evaluate(() => {
    window.__tankforge?.loseLevel();
  });
  await screenIs(page, 'lost');
  await page.getByRole('button', { name: 'Edit' }).click();
  await screenIs(page, 'editor');
});

test('playtests with two players', async ({ page }) => {
  await openPlayableEditor(page);
  await page.getByRole('button', { name: /^Level/ }).click();
  await page.getByRole('button', { name: 'Play with two players' }).click();
  await screenIs(page, 'join');
  await page.keyboard.press('Space');
  await page.keyboard.press('Enter');
  await screenIs(page, 'game');
  expect(
    await page.evaluate(() => window.__tankforge?.state().players.length),
  ).toBe(2);
  await winNow(page);
  await screenIs(page, 'won');
  await page.getByRole('button', { name: 'Edit' }).click();
  await screenIs(page, 'editor');

  // The devices are remembered: no join screen the second time.
  await page.keyboard.press('t');
  await screenIs(page, 'game');
  expect(
    await page.evaluate(() => window.__tankforge?.state().players.length),
  ).toBe(2);
});

test('going back and forth does not accumulate objects or listeners', async ({
  page,
}) => {
  // Eleven trips with software WebGL do not fit in the default time.
  test.slow();
  await page.addInitScript(() => {
    const counts = { net: 0 };
    const add = Reflect.get(EventTarget.prototype, 'addEventListener') as (
      ...args: unknown[]
    ) => void;
    const remove = Reflect.get(
      EventTarget.prototype,
      'removeEventListener',
    ) as (...args: unknown[]) => void;
    const tracked = (target: EventTarget): boolean =>
      target === document ||
      target === window ||
      target instanceof HTMLCanvasElement;
    EventTarget.prototype.addEventListener = function (
      this: EventTarget,
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | AddEventListenerOptions,
    ): void {
      if (tracked(this) && listener) {
        counts.net += 1;
        const signal = typeof options === 'object' ? options.signal : undefined;
        signal?.addEventListener('abort', () => {
          counts.net -= 1;
        });
      }
      add.call(this, type, listener, options);
    };
    EventTarget.prototype.removeEventListener = function (
      this: EventTarget,
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | EventListenerOptions,
    ): void {
      if (tracked(this) && listener) counts.net -= 1;
      remove.call(this, type, listener, options);
    };
    (window as unknown as { listenerCount: () => number }).listenerCount = () =>
      counts.net;
  });
  await openPlayableEditor(page);

  // The screen changes at once, but the field drops the game's objects on its
  // next frame: count only after two frames have passed.
  const measure = async () => {
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(resolve));
        }),
    );
    return page.evaluate(() => ({
      objects: window.__tankforge?.objectCount() ?? 0,
      listeners: (
        window as unknown as { listenerCount: () => number }
      ).listenerCount(),
    }));
  };
  const trip = async (): Promise<void> => {
    await page.keyboard.press('t');
    await screenIs(page, 'game');
    await winNow(page);
    await screenIs(page, 'won');
    await page.getByRole('button', { name: 'Edit' }).click();
    await screenIs(page, 'editor');
  };

  // The first trip creates what is created once.
  await trip();
  const baseline = await measure();
  for (let index = 0; index < 10; index += 1) await trip();
  const after = await measure();
  expect(after.objects).toBeLessThanOrEqual(baseline.objects);
  expect(after.listeners).toBeLessThanOrEqual(baseline.listeners);
});
