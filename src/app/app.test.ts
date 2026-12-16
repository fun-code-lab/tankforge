// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { validateLevel } from '../core/level/validate';
import prototype from '../levels/prototype.json';
import { setLanguage } from '../i18n';
import type { MenuAction } from '../input/types';
import { defaultSettings } from '../platform/settings';
import type { Settings } from '../platform/settings';
import { App } from './app';
import type { FullscreenControl } from './app';

function setup(options: { fullscreen?: FullscreenControl | null } = {}) {
  setLanguage('en');
  const ui = document.createElement('div');
  document.body.replaceChildren(ui);
  const checked = validateLevel(prototype);
  if (!checked.ok) throw new Error('prototype');
  const pending: MenuAction[] = [];
  let frame: ((elapsedMs: number) => void) | null = null;
  const changes: Settings[] = [];
  const resetInput = vi.fn();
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
      canvas: document.createElement('canvas'),
    },
    devices: {
      poll: () => pending.splice(0),
      readPlayer: () => ({ move: null, fire: false }),
    },
    frames: {
      subscribe: (callback) => {
        frame = callback;
        return () => {
          frame = null;
        };
      },
    },
    focus: { onLost: () => () => undefined },
    resetInput,
    settings: defaultSettings({ languages: ['en'], reducedMotion: false }),
    onSettingsChange: (settings) => changes.push(settings),
    fullscreen: options.fullscreen,
    firstLevel: checked.level,
    nextSeed: () => 1,
  });
  app.showTitle();
  const press = (...actions: MenuAction[]): void => {
    pending.push(...actions);
    frame?.(16);
  };
  const heading = (): string | null =>
    ui.querySelector('h1')?.textContent ?? null;
  const focused = (): string | null =>
    document.activeElement?.textContent ?? null;
  return { app, ui, press, heading, focused, changes, resetInput };
}

afterEach(() => {
  setLanguage('en');
  document.documentElement.lang = 'en';
});

describe('menu navigation', () => {
  it('reaches settings and credits from the title and comes back', () => {
    const { press, heading, focused } = setup();
    expect(heading()).toBe('TankForge');
    press('down', 'confirm');
    expect(heading()).toBe('Settings');
    press('back');
    expect(heading()).toBe('TankForge');
    expect(focused()).toBe('Settings');
    press('down', 'confirm');
    expect(heading()).toBe('Credits');
    press('confirm');
    expect(heading()).toBe('TankForge');
    expect(focused()).toBe('Credits');
  });

  it('opens settings from the pause screen and returns to it', () => {
    const { app, press, heading, ui } = setup();
    app.start({ level: validLevel(), realTime: true });
    press('pause');
    expect(heading()).toBe('Paused');
    press('down', 'confirm');
    expect(heading()).toBe('Settings');
    // Escape means back and pause: it must come back to the pause screen once.
    press('back', 'pause');
    expect(heading()).toBe('Paused');
    expect(ui.querySelector('[data-screen="pause"]')).not.toBeNull();
    press('back', 'pause');
    expect(ui.querySelector('[data-screen]')).toBeNull();
  });

  it('does not let a confirming press reach the game', () => {
    const { app, press, resetInput } = setup();
    app.start({ level: validLevel(), realTime: true });
    press('pause');
    resetInput.mockClear();
    press('confirm');
    expect(resetInput).toHaveBeenCalled();
  });
});

describe('settings', () => {
  it('changes language at once, keeps the focus and sets the page language', () => {
    const { press, heading, focused, changes } = setup();
    press('down', 'confirm', 'down');
    expect(focused()).toBe('Language: English');
    press('confirm');
    expect(document.documentElement.lang).toBe('es');
    expect(heading()).toBe('Ajustes');
    expect(focused()).toBe('Idioma: Español');
    expect(changes.at(-1)?.language).toBe('es');
  });

  it('steps the volume with left and right and wraps with confirm', () => {
    const { press, focused, changes } = setup();
    press('down', 'confirm');
    expect(focused()).toBe('Volume: 70 %');
    press('right', 'right');
    expect(focused()).toBe('Volume: 90 %');
    press('right', 'right');
    expect(focused()).toBe('Volume: 100 %');
    press('confirm');
    expect(focused()).toBe('Volume: 0 %');
    press('left');
    expect(focused()).toBe('Volume: 0 %');
    expect(changes.at(-1)?.volume).toBe(0);
  });

  it('turns shake off and on', () => {
    const { press, focused, changes } = setup();
    press('down', 'confirm', 'down', 'down');
    expect(focused()).toBe('Screen shake: On');
    press('confirm');
    expect(focused()).toBe('Screen shake: Off');
    expect(changes.at(-1)?.shake).toBe(false);
  });

  it('hides full screen when the browser has none', () => {
    const { press, ui } = setup({ fullscreen: null });
    press('down', 'confirm');
    expect(ui.textContent).not.toContain('Full screen');
  });

  it('explains a refused full screen request without breaking', async () => {
    let active = false;
    const fullscreen: FullscreenControl = {
      active: () => active,
      request: () => Promise.resolve(false),
      exit: () => Promise.resolve(),
      onChange: () => () => undefined,
    };
    const { press, ui, focused, changes } = setup({ fullscreen });
    press('down', 'confirm', 'down', 'down', 'down');
    expect(focused()).toBe('Full screen: Off');
    press('confirm');
    await vi.waitFor(() => {
      expect(ui.querySelector('[role="status"]')?.textContent).toContain(
        'did not allow full screen',
      );
    });
    expect(focused()).toBe('Full screen: Off');
    expect(changes.at(-1)?.fullscreen).toBe(false);
    active = true;
  });

  it('turns full screen on when the browser allows it', async () => {
    const fullscreen: FullscreenControl = {
      active: () => false,
      request: () => Promise.resolve(true),
      exit: () => Promise.resolve(),
      onChange: () => () => undefined,
    };
    const { press, focused } = setup({ fullscreen });
    press('down', 'confirm', 'down', 'down', 'down', 'confirm');
    await vi.waitFor(() => {
      expect(focused()).toBe('Full screen: On');
    });
  });
});

function validLevel() {
  const checked = validateLevel(prototype);
  if (!checked.ok) throw new Error('prototype');
  return checked.level;
}
