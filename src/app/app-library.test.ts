// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CAMPAIGN } from '../../tests/support/campaign';
import { fromLevel } from '../editor/model/document';
import { setLanguage } from '../i18n';
import type { MenuAction } from '../input/types';
import { LevelLibrary } from '../platform/level-store';
import { createStore } from '../platform/storage';
import { defaultSettings } from '../platform/settings';
import { App } from './app';

function storageOf(data: Map<string, string>, full = false): Storage {
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (full) throw new DOMException('quota', 'QuotaExceededError');
      data.set(key, value);
    },
    removeItem: (key: string) => void data.delete(key),
  } as unknown as Storage;
}

function setup(options: { full?: boolean; data?: Map<string, string> } = {}) {
  setLanguage('en');
  const data = options.data ?? new Map<string, string>();
  const library = new LevelLibrary(
    createStore(() => storageOf(data, options.full)),
  );
  const ui = document.createElement('div');
  document.body.replaceChildren(ui);
  const canvas = document.createElement('canvas');
  canvas.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 1152, height: 640 }) as DOMRect;
  document.body.append(canvas);
  const menu: MenuAction[] = [];
  const frames = new Set<(elapsedMs: number) => void>();
  const app = new App({
    doc: document,
    ui,
    field: {
      show: () => undefined,
      handle: () => undefined,
      clear: () => undefined,
      objectCount: () => 0,
      readPixel: () => Promise.resolve([0, 0, 0, 0]),
      showEditor: () => undefined,
      canvas,
    },
    devices: {
      poll: () => menu.splice(0),
      readPlayer: () => ({ move: null, fire: false }),
    },
    frames: {
      subscribe: (callback) => {
        frames.add(callback);
        return () => {
          frames.delete(callback);
        };
      },
    },
    focus: { onLost: () => () => undefined },
    resetInput: () => undefined,
    settings: defaultSettings({ languages: ['en'], reducedMotion: false }),
    firstLevel: CAMPAIGN[0],
    campaign: CAMPAIGN,
    library,
    nextSeed: () => 1,
  });
  app.showTitle();
  const find = (name: string | RegExp): HTMLButtonElement | undefined =>
    [...ui.querySelectorAll('button')].find((candidate) =>
      typeof name === 'string'
        ? candidate.textContent === name
        : name.test(candidate.textContent),
    );
  const click = (name: string | RegExp): void => {
    const button = find(name);
    if (!button) throw new Error(`no button ${String(name)}`);
    button.click();
  };
  /** Sends menu presses, as a keyboard or a gamepad would, and runs a frame. */
  const press = (...actions: MenuAction[]): void => {
    menu.push(...actions);
    for (const callback of [...frames]) callback(16);
  };
  const screen = (): string => app.snapshot().screen;
  return { app, ui, library, data, click, find, press, screen };
}

function openLibrary(s: ReturnType<typeof setup>): void {
  s.click('Level editor');
  s.click(/^My levels/);
}

beforeEach(() => {
  // jsdom has no canvas: the thumbnails are drawn only where there is one.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('level library screens', () => {
  it('saves from the editor, marks it saved and lists it', () => {
    const s = setup();
    s.click('Level editor');
    s.click(/^Copy 1:/);
    expect(s.app.snapshot().editor?.dirty).toBe(false);
    s.click('Save');
    expect(s.library.list().entries).toHaveLength(1);
    expect(s.library.list().entries[0].draft).toBe(false);
    expect(s.app.snapshot().editor?.saveNote).toBe('Saved to My levels.');
    // Saving again replaces it instead of adding a second one.
    s.click('Save');
    expect(s.library.list().entries).toHaveLength(1);

    s.click('Exit');
    expect(s.screen()).toBe('title');
    s.click('Level editor');
    s.click(/^My levels \(1\)/);
    expect(s.screen()).toBe('library');
    expect(
      s.ui.querySelector('.library-item')?.getAttribute('aria-label'),
    ).toMatch(/^.+\. Preview: \d+ enemies;/);
  });

  it('saves an unfinished level as a draft and says so', () => {
    const s = setup();
    s.click('Level editor');
    s.click('New empty level');
    s.click('Save');
    expect(s.library.list().entries.map((e) => e.draft)).toEqual([true]);
    expect(s.app.snapshot().editor?.saveNote).toBe(
      'Saved as a draft: it still has problems.',
    );
  });

  it('keeps the edit and says so when the storage is full', () => {
    const s = setup({ full: true });
    s.click('Level editor');
    s.click(/^Copy 1:/);
    s.click('Save');
    const editor = s.app.snapshot().editor;
    expect(editor?.saveNote).toMatch(/storage is full/);
    expect(editor?.name).toBe(fromLevel(CAMPAIGN[0]).name);
    expect(s.screen()).toBe('editor');
    expect(s.library.list().entries).toHaveLength(0);
  });

  it('opens a saved level in the editor and keeps saving over it', () => {
    const s = setup();
    s.library.save({ ...fromLevel(CAMPAIGN[1]), name: 'Mine' });
    openLibrary(s);
    s.click(/^Mine/);
    expect(s.screen()).toBe('library-level');
    s.click('Edit');
    expect(s.screen()).toBe('editor');
    expect(s.app.snapshot().editor?.name).toBe('Mine');
    expect(s.app.snapshot().editor?.dirty).toBe(false);
    s.click('Save');
    expect(s.library.list().entries).toHaveLength(1);
  });

  it('asks before deleting and keeps the level when told to keep it', () => {
    const s = setup();
    s.library.save({ ...fromLevel(CAMPAIGN[0]), name: 'Doomed' });
    openLibrary(s);
    s.click(/^Doomed/);
    s.click('Delete');
    expect(s.screen()).toBe('library-delete');
    expect(document.activeElement?.textContent).toBe('Keep it');
    s.click('Keep it');
    expect(s.library.list().entries).toHaveLength(1);
    expect(s.screen()).toBe('library-level');
    s.click('Delete');
    s.click('Delete'); // the confirming button
    expect(s.library.list().entries).toHaveLength(0);
    expect(s.screen()).toBe('library');
  });

  it('renames and duplicates', () => {
    const s = setup();
    s.library.save({ ...fromLevel(CAMPAIGN[0]), name: 'Old name' });
    openLibrary(s);
    s.click(/^Old name/);
    s.click('Rename');
    const input = s.ui.querySelector<HTMLInputElement>('input');
    expect(document.activeElement).toBe(input);
    if (!input) throw new Error('no input');
    // Typing a space must reach the field, not be cancelled by the screen layer.
    const space = new KeyboardEvent('keydown', {
      code: 'Space',
      key: ' ',
      bubbles: true,
      cancelable: true,
    });
    input.dispatchEvent(space);
    expect(space.defaultPrevented).toBe(false);
    input.value = 'New name';
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    expect(s.library.list().entries[0].document.name).toBe('New name');
    expect(s.screen()).toBe('library-level');
    s.click('Duplicate');
    expect(s.library.list().entries.map((e) => e.document.name)).toEqual([
      'New name',
      'New name (copy)',
    ]);
  });

  it('says how many levels could not be read', () => {
    const data = new Map<string, string>();
    data.set(
      'tankforge.levels',
      JSON.stringify({ version: 1, data: { levels: [1, 'x'] } }),
    );
    const s = setup({ data });
    s.library.save({ ...fromLevel(CAMPAIGN[0]), name: 'Fine' });
    // Saving removed the unreadable ones; put them back to see the message.
    data.set(
      'tankforge.levels',
      JSON.stringify({
        version: 1,
        data: {
          levels: [
            ...(
              JSON.parse(data.get('tankforge.levels') ?? '') as {
                data: { levels: unknown[] };
              }
            ).data.levels,
            'junk',
            7,
          ],
        },
      }),
    );
    openLibrary(s);
    expect(s.ui.textContent).toMatch(/2 saved level\(s\) could not be read/);
    expect(s.find(/^Fine/)).toBeDefined();
  });

  it('is usable with a keyboard or a gamepad only', () => {
    const s = setup();
    s.library.save({ ...fromLevel(CAMPAIGN[0]), name: 'First' });
    s.library.save({ ...fromLevel(CAMPAIGN[1]), name: 'Second' });
    openLibrary(s);
    expect(document.activeElement?.textContent).toMatch(/^First/);
    press(s, 'down');
    expect(document.activeElement?.textContent).toMatch(/^Second/);
    press(s, 'confirm');
    expect(s.screen()).toBe('library-level');
    // Down to Delete: Edit, Play, Play with two, Copy link, Rename, Duplicate, Delete.
    for (let n = 0; n < 6; n += 1) press(s, 'down');
    expect(document.activeElement?.textContent).toBe('Delete');
    press(s, 'confirm');
    expect(s.screen()).toBe('library-delete');
    // Back keeps the level.
    press(s, 'back');
    expect(s.screen()).toBe('library-level');
    expect(s.library.list().entries).toHaveLength(2);
    press(s, 'back');
    expect(s.screen()).toBe('library');
    press(s, 'back');
    expect(s.screen()).toBe('editor-start');
  });

  it('plays a saved level and returns to its page', () => {
    const s = setup();
    s.library.save({ ...fromLevel(CAMPAIGN[0]), name: 'Playable' });
    openLibrary(s);
    s.click(/^Playable/);
    s.click('Play');
    expect(s.app.snapshot().session).toBe('running');
    s.app.advance(1);
    const world = s.app.world;
    if (!world) throw new Error('no world');
    world.base.hp = 0;
    s.app.advance(1);
    expect(s.screen()).toBe('lost');
    s.click('Back to My levels');
    expect(s.screen()).toBe('library-level');
    // Menu presses work again after the game.
    press(s, 'back');
    expect(s.screen()).toBe('library');
  });

  it('offers no play for a draft', () => {
    const s = setup();
    s.click('Level editor');
    s.click('New empty level');
    s.click('Save');
    s.click('Exit');
    s.click('Level editor');
    s.click(/^My levels/);
    s.click(/Untitled/);
    expect(s.find('Play')).toBeUndefined();
    expect(s.find('Edit')).toBeDefined();
  });
});

function press(s: ReturnType<typeof setup>, action: MenuAction): void {
  s.press(action);
}
