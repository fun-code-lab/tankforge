// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Level } from '../core/level/types';
import { validateLevel } from '../core/level/validate';
import type { EditorFieldView } from '../render/editor-renderer';
import prototype from '../levels/prototype.json';
import { setLanguage } from '../i18n';
import type { MenuAction } from '../input/types';
import { defaultSettings } from '../platform/settings';
import { App } from './app';

function baseLevel(): Level {
  const checked = validateLevel(prototype);
  if (!checked.ok) throw new Error('prototype');
  return checked.level;
}

function setup() {
  setLanguage('en');
  const ui = document.createElement('div');
  document.body.replaceChildren(ui);
  const canvas = document.createElement('canvas');
  canvas.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 1152, height: 640 }) as DOMRect;
  document.body.append(canvas);
  const menu: MenuAction[] = [];
  const frames = new Set<(elapsedMs: number) => void>();
  const shown: (EditorFieldView | null)[] = [];
  const resetInput = vi.fn();
  const campaign = [baseLevel()];
  const app = new App({
    doc: document,
    ui,
    field: {
      show: () => undefined,
      handle: () => undefined,
      clear: () => undefined,
      objectCount: () => 0,
      readPixel: () => Promise.resolve([0, 0, 0, 0]),
      showEditor: (view) => {
        shown.push(view);
      },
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
    resetInput,
    settings: defaultSettings({ languages: ['en'], reducedMotion: false }),
    firstLevel: campaign[0],
    campaign,
    nextSeed: () => 1,
  });
  app.showTitle();
  const click = (name: string | RegExp): void => {
    const button = [...ui.querySelectorAll('button')].find((candidate) =>
      typeof name === 'string'
        ? candidate.textContent === name
        : name.test(candidate.textContent),
    );
    if (!button) throw new Error(`no button ${String(name)}`);
    button.click();
  };
  const screen = (): string => app.snapshot().screen;
  const paint = (x: number, y: number): void => {
    for (const type of ['pointerdown', 'pointerup']) {
      canvas.dispatchEvent(
        new PointerEvent(type, {
          clientX: x * 32 + 16,
          clientY: y * 32 + 16,
          pointerId: 1,
          bubbles: true,
          cancelable: true,
        }),
      );
    }
  };
  return { app, ui, menu, frames, shown, resetInput, click, screen, paint };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('editor entry in the app', () => {
  it('opens the editor from the title with an empty level', () => {
    const { app, click, screen, shown, ui } = setup();
    expect(screen()).toBe('title');
    click('Level editor');
    expect(screen()).toBe('editor-start');
    click('New empty level');
    expect(screen()).toBe('editor');
    expect(ui.querySelector('[role="toolbar"]')).not.toBeNull();
    const state = app.snapshot().editor;
    expect(state?.base).toBeNull();
    expect(state?.enemySpawns).toEqual([{ x: 0, y: 0 }]);
    expect(state?.dirty).toBe(false);
    expect(shown.at(-1)?.terrain).toHaveLength(20);
  });

  it('opens a copy of a campaign level and leaves the original alone', () => {
    const { app, click, screen, paint } = setup();
    const original = baseLevel();
    click('Level editor');
    click(/^Copy 1:/);
    expect(screen()).toBe('editor');
    expect(app.snapshot().editor?.terrain).toEqual(original.terrain);
    expect(app.snapshot().editor?.base).toEqual(original.base);

    // Paint a cell that is empty in the level.
    let at = { x: 0, y: 0 };
    for (let y = 0; y < original.terrain.length; y += 1) {
      for (let x = 0; x < original.terrain[y].length; x += 1) {
        if (original.terrain[y][x] === '.' && at.x === 0 && at.y === 0) {
          const free = [
            original.base,
            ...original.playerSpawns,
            ...original.enemySpawns,
          ].every(
            (spawn) => Math.abs(spawn.x - x) > 1 || Math.abs(spawn.y - y) > 1,
          );
          if (free) at = { x, y };
        }
      }
    }
    paint(at.x, at.y);
    expect(app.snapshot().editor?.terrain[at.y][at.x]).toBe('B');
    expect(app.snapshot().editor?.dirty).toBe(true);
    // The level the campaign plays is untouched.
    expect(original.terrain[at.y][at.x]).toBe('.');
    expect(baseLevel().terrain).toEqual(original.terrain);
  });

  it('goes back to the title from the editor start and from the editor', () => {
    const { app, click, screen, resetInput, menu, frames } = setup();
    click('Level editor');
    menu.push('back');
    for (const frame of frames) frame(16);
    expect(screen()).toBe('title');

    click('Level editor');
    click('New empty level');
    resetInput.mockClear();
    click('Exit');
    expect(screen()).toBe('title');
    expect(app.snapshot().editor).toBeNull();
    // The keys pressed in the editor are forgotten, so Enter on Exit does not
    // also start a game from the title.
    expect(resetInput).toHaveBeenCalled();
  });

  it('asks before leaving an edited level', () => {
    const { app, click, screen, paint } = setup();
    click('Level editor');
    click('New empty level');
    paint(10, 10);
    click('Exit');
    expect(screen()).toBe('editor');
    expect(app.snapshot().editor?.confirming).toBe(true);
    click('Keep editing');
    expect(app.snapshot().editor?.confirming).toBe(false);
    click('Exit');
    click('Leave and lose the changes');
    expect(screen()).toBe('title');
  });
});
