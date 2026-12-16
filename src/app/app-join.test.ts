// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { validateLevel } from '../core/level/validate';
import prototype from '../levels/prototype.json';
import { setLanguage } from '../i18n';
import type { DeviceId, DevicePress, MenuAction } from '../input/types';
import { defaultSettings } from '../platform/settings';
import { App } from './app';

const left: DeviceId = { kind: 'keyboard', layout: 'left' };
const right: DeviceId = { kind: 'keyboard', layout: 'right' };

function setup() {
  setLanguage('en');
  const ui = document.createElement('div');
  document.body.replaceChildren(ui);
  const checked = validateLevel(prototype);
  if (!checked.ok) throw new Error('prototype');
  const menu: MenuAction[] = [];
  const presses: DevicePress[] = [];
  let frame: ((elapsedMs: number) => void) | null = null;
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
      poll: () => menu.splice(0),
      presses: () => presses.splice(0),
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
    firstLevel: checked.level,
    nextSeed: () => 1,
  });
  app.showTitle();
  const press = (...actions: MenuAction[]): void => {
    menu.push(...actions);
    frame?.(16);
  };
  const fire = (device: DeviceId | null, action: 'fire' | 'back' = 'fire') => {
    presses.push({ device, action });
    frame?.(16);
  };
  const screen = (): string | undefined =>
    ui.querySelector<HTMLElement>('[data-screen]')?.dataset.screen;
  return { app, ui, press, fire, screen, resetInput };
}

afterEach(() => {
  setLanguage('en');
});

describe('two-player start', () => {
  it('switches the Start entry between one and two players', () => {
    const { press, ui, app } = setup();
    expect(ui.querySelector('button')?.textContent).toBe('Start');
    press('right');
    expect(ui.querySelector('button')?.textContent).toBe('Start: two players');
    expect(document.activeElement?.textContent).toBe('Start: two players');
    press('left');
    expect(ui.querySelector('button')?.textContent).toBe('Start');
    press('confirm');
    expect(app.snapshot().session).toBe('running');
    expect(
      app.snapshot().tanks.filter((tank) => tank.kind === 'player'),
    ).toHaveLength(1);
  });

  it('starts the game when two devices have joined', () => {
    const { app, press, fire, screen, ui, resetInput } = setup();
    press('right', 'confirm');
    expect(screen()).toBe('join');
    expect(ui.querySelectorAll('.join-slot')).toHaveLength(2);
    fire(left);
    expect(screen()).toBe('join');
    expect(ui.querySelector('[data-slot="0"]')?.textContent).toBe(
      'Player 1: left keyboard (W A S D)',
    );
    expect(ui.querySelector('[data-slot="1"]')?.textContent).toBe(
      'Player 2: press fire to join',
    );
    // The same device pressing again does not take the second place.
    fire(left);
    expect(screen()).toBe('join');

    resetInput.mockClear();
    fire({ kind: 'gamepad', index: 1 });
    expect(app.snapshot().session).toBe('running');
    expect(app.snapshot().screen).toBe('game');
    expect(
      app.snapshot().tanks.filter((tank) => tank.kind === 'player'),
    ).toHaveLength(2);
    // The press that joined must not also fire in the game.
    expect(resetInput).toHaveBeenCalled();
  });

  it('releases a device with back and leaves the screen when none is left', () => {
    const { press, fire, screen, ui } = setup();
    press('right', 'confirm');
    fire(left);
    fire(null, 'back');
    expect(ui.querySelector('[data-slot="0"]')?.textContent).toBe(
      'Player 1: press fire to join',
    );
    expect(screen()).toBe('join');
    fire(right);
    fire({ kind: 'gamepad', index: 0 }, 'back');
    expect(screen()).toBe('title');
    // The title remembers that two players were picked.
    expect(ui.querySelector('button')?.textContent).toBe('Start: two players');
  });

  it('does not let a confirming press click Back while joining', () => {
    const { press, fire, screen } = setup();
    press('right', 'confirm');
    press('confirm');
    expect(screen()).toBe('join');
    fire(right);
    expect(screen()).toBe('join');
  });
});
