// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Level } from '../core/level/types';
import { validateLevel } from '../core/level/validate';
import { startRun } from '../core/run/run';
import prototype from '../levels/prototype.json';
import { setLanguage } from '../i18n';
import type { DeviceId, DevicePress, MenuAction } from '../input/types';
import { memoryRunStorage } from '../platform/run-store';
import { defaultSettings } from '../platform/settings';
import { App } from './app';

const left: DeviceId = { kind: 'keyboard', layout: 'left' };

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
  const runs = memoryRunStorage();
  const menu: MenuAction[] = [];
  const presses: DevicePress[] = [];
  const frames = new Set<(elapsedMs: number) => void>();
  const editorViews: unknown[] = [];
  const seeds: number[] = [];
  const level = baseLevel();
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
        editorViews.push(view);
      },
      canvas,
    },
    devices: {
      poll: () => menu.splice(0),
      presses: () => presses.splice(0),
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
    resetInput: vi.fn(),
    settings: defaultSettings({ languages: ['en'], reducedMotion: false }),
    firstLevel: level,
    campaign: [level],
    runs,
    nextSeed: () => {
      seeds.push(seeds.length + 100);
      return seeds.length + 99;
    },
  });
  app.showTitle();
  const frame = (): void => {
    for (const callback of [...frames]) callback(16);
  };
  const click = (name: string): void => {
    const button = [...ui.querySelectorAll('button')].find(
      (candidate) => candidate.textContent === name,
    );
    if (!button) throw new Error(`no button ${name}`);
    button.click();
  };
  const key = (name: string): void => {
    document.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: name,
        bubbles: true,
        cancelable: true,
      }),
    );
  };
  const openCopy = (): void => {
    click('Level editor');
    click('Copy 1: Switchback');
  };
  const win = (): void => {
    const world = app.world;
    if (!world) throw new Error('No level');
    world.tanks = world.tanks.filter((tank) => tank.kind === 'player');
    world.rosterLeft = 0;
    world.spawner.announced = [];
    app.advance(1);
  };
  const lose = (): void => {
    const world = app.world;
    if (!world) throw new Error('No level');
    world.base.hp = 0;
    app.advance(1);
  };
  const fire = (device: DeviceId): void => {
    presses.push({ device, action: 'fire' });
    menu.push('confirm');
    frame();
  };
  const screen = (): string => app.snapshot().screen;
  return {
    app,
    ui,
    runs,
    seeds,
    editorViews,
    click,
    key,
    openCopy,
    win,
    lose,
    fire,
    screen,
    frame,
    press: (action: MenuAction): void => {
      menu.push(action);
      frame();
    },
  };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('single-level mode (playtest)', () => {
  it('does not change the saved run or best score', () => {
    const { app, runs, openCopy, key, win, lose, click, screen } = setup();
    const saved = startRun(5, 1);
    runs.save(saved);
    runs.saveBest(1234);
    openCopy();

    key('t');
    expect(screen()).toBe('game');
    expect(app.snapshot().run).toBeNull();
    win();
    expect(screen()).toBe('won');
    expect(runs.load()).toEqual(saved);
    expect(runs.best()).toBe(1234);

    click('Play again');
    expect(screen()).toBe('game');
    lose();
    expect(screen()).toBe('lost');
    expect(runs.load()).toEqual(saved);
    expect(runs.best()).toBe(1234);
    expect(app.snapshot().run).toBeNull();
    // No upgrade choice follows a win, and nothing carries over.
    expect(app.snapshot().upgrade).toBeNull();
  });

  it('returns to the editor with the document and the undo history', () => {
    const { app, openCopy, key, win, click, screen, ui } = setup();
    openCopy();
    const before = app.snapshot().editor;
    expect(before?.canUndo).toBe(false);
    key('1');
    // One stroke so the history is not empty.
    const canvas = document.querySelector('canvas');
    if (!canvas) throw new Error('no canvas');
    for (const type of ['pointerdown', 'pointerup']) {
      canvas.dispatchEvent(
        new PointerEvent(type, {
          clientX: 0 * 32 + 16,
          clientY: 19 * 32 + 16,
          pointerId: 1,
          bubbles: true,
          cancelable: true,
        }),
      );
    }
    const edited = app.snapshot().editor;
    expect(edited?.canUndo).toBe(true);

    key('t');
    expect(screen()).toBe('game');
    // The editor is hidden, not gone, and ignores keys while the game runs.
    expect(ui.querySelector<HTMLElement>('.editor')?.hidden).toBe(true);
    key('z');
    key('5');
    win();
    click('Edit');
    expect(screen()).toBe('editor');
    expect(ui.querySelector<HTMLElement>('.editor')?.hidden).toBe(false);
    const back = app.snapshot().editor;
    expect(back).toMatchObject({
      terrain: edited?.terrain,
      base: edited?.base,
      name: edited?.name,
      tool: edited?.tool,
      canUndo: true,
      canRedo: false,
      dirty: true,
    });
    expect(app.world).toBeNull();

    // Undo still goes back through the whole history.
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }),
    );
    expect(app.snapshot().editor?.terrain).toEqual(before?.terrain);
  });

  it('plays again with another seed', () => {
    const { openCopy, key, win, click, seeds } = setup();
    openCopy();
    key('t');
    win();
    expect(seeds).toHaveLength(1);
    click('Play again');
    expect(seeds).toHaveLength(2);
    expect(seeds[0]).not.toBe(seeds[1]);
  });

  it('goes back to the editor from the pause menu', () => {
    const { app, openCopy, key, click, screen, press } = setup();
    openCopy();
    key('t');
    press('pause');
    expect(screen()).toBe('pause');
    click('Back to the editor');
    expect(screen()).toBe('editor');
    expect(app.world).toBeNull();
  });

  it('asks for two devices once and remembers them while the editor is open', () => {
    const { app, openCopy, click, fire, win, screen } = setup();
    openCopy();
    // Wait for validation: Play with two players flushes it.
    click('Play with two players');
    expect(screen()).toBe('join');
    fire(left);
    fire({ kind: 'gamepad', index: 1 });
    expect(screen()).toBe('game');
    expect(
      app.snapshot().tanks.filter((tank) => tank.kind === 'player'),
    ).toHaveLength(2);
    win();
    click('Edit');
    expect(screen()).toBe('editor');
    // The second time there is no join screen.
    click('Play with two players');
    expect(screen()).toBe('game');
    expect(
      app.snapshot().tanks.filter((tank) => tank.kind === 'player'),
    ).toHaveLength(2);
  });

  it('leaves the join screen back to the editor', () => {
    const { openCopy, click, fire, screen, app } = setup();
    openCopy();
    click('Play with two players');
    expect(screen()).toBe('join');
    fire(left);
    // Back on the only joined device releases it and leaves the screen.
    const back = [...document.querySelectorAll('button')].find(
      (button) => button.textContent === 'Back',
    );
    back?.click();
    expect(screen()).toBe('editor');
    expect(app.snapshot().editor).not.toBeNull();
  });
});
