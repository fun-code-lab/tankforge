// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { Devices } from '../input/devices';
import type { GamepadLike } from '../input/gamepad';
import { KeyboardInput } from '../input/keyboard';
import type { KeyEventLike } from '../input/keyboard';
import { FocusRing } from './focus';
import { ScreenManager } from './screen-manager';
import { buildMenu } from './screens/menu';

function buttons(count: number): HTMLButtonElement[] {
  document.body.replaceChildren();
  return Array.from({ length: count }, (_, index) => {
    const button = document.createElement('button');
    button.textContent = `item ${String(index)}`;
    document.body.append(button);
    return button;
  });
}

describe('FocusRing', () => {
  it('moves focus and wraps around', () => {
    const items = buttons(3);
    const ring = new FocusRing(items);
    ring.focus();
    expect(document.activeElement).toBe(items[0]);
    ring.move(1);
    ring.move(1);
    expect(document.activeElement).toBe(items[2]);
    ring.move(1);
    expect(document.activeElement).toBe(items[0]);
    ring.move(-1);
    expect(document.activeElement).toBe(items[2]);
    expect(ring.index).toBe(2);
  });

  it('follows a click or Tab that moved the browser focus', () => {
    const items = buttons(3);
    const ring = new FocusRing(items);
    ring.follow(items[1]);
    ring.move(1);
    expect(document.activeElement).toBe(items[2]);
    ring.follow(document.body);
    expect(ring.index).toBe(2);
  });

  it('skips hidden and disabled items', () => {
    const items = buttons(5);
    items[1].disabled = true;
    items[2].hidden = true;
    const wrapper = document.createElement('div');
    wrapper.hidden = true;
    document.body.append(wrapper);
    wrapper.append(items[3]);
    const ring = new FocusRing(items);
    ring.focus();
    ring.move(1);
    expect(document.activeElement).toBe(items[4]);
    ring.move(1);
    expect(document.activeElement).toBe(items[0]);
    ring.move(-1);
    expect(document.activeElement).toBe(items[4]);
    // The first item to take focus is also an available one.
    items[0].disabled = true;
    expect(new FocusRing(items).current()).toBe(items[4]);
    expect(new FocusRing(items, 1).current()).toBe(items[4]);
  });

  it('does not loop forever when nothing can take focus', () => {
    const items = buttons(2);
    for (const item of items) item.disabled = true;
    const ring = new FocusRing(items);
    ring.move(1);
    ring.move(-1);
    expect(ring.index).toBe(0);
  });
});

describe('a confirming press', () => {
  function setup() {
    const handlers = new Map<string, (e: KeyEventLike) => void>();
    const keyboard = new KeyboardInput(
      {
        addEventListener: (type, fn) => void handlers.set(type, fn),
        removeEventListener: () => undefined,
      },
      { isPlaying: () => false },
    );
    let pad: GamepadLike | null = null;
    const devices = new Devices({
      keyboard,
      getGamepads: () => [pad],
      isPlaying: () => true,
    });
    const press = (pressed: number[]): void => {
      pad = {
        index: 0,
        connected: true,
        mapping: 'standard',
        axes: [0, 0],
        buttons: Array.from({ length: 17 }, (_, i) => ({
          pressed: pressed.includes(i),
        })),
      };
    };
    const key = (type: 'keydown' | 'keyup', code: string): void => {
      handlers.get(type)?.({ code, preventDefault: () => undefined });
    };
    const layer = document.createElement('div');
    document.body.replaceChildren(layer);
    const start = vi.fn();
    const manager = new ScreenManager(layer, {
      afterConfirm: () => {
        devices.releaseAll();
      },
    });
    manager.show(
      buildMenu(document, {
        id: 'title',
        heading: 'Title',
        items: [{ label: 'Start', action: start }],
      }),
    );
    const binding = { keyboards: ['left', 'right'], gamepads: 'all' } as const;
    return { devices, manager, press, key, start, binding };
  }

  it('does not leak the confirming press into the game', () => {
    const { devices, manager, press, key, start, binding } = setup();
    // Enter pressed on the menu: a tap latched for the right-hand layout.
    key('keydown', 'Enter');
    manager.handle(devices.poll());
    expect(start).toHaveBeenCalledTimes(1);
    expect(devices.readPlayer(binding).fire).toBe(false);

    // The same with the gamepad: A is still down while the game runs.
    press([0]);
    manager.handle(devices.poll());
    expect(start).toHaveBeenCalledTimes(2);
    expect(devices.readPlayer(binding).fire).toBe(false);
    press([0]);
    devices.poll();
    expect(devices.readPlayer(binding).fire).toBe(false);
    // Letting go and pressing again fires: only the old press was swallowed.
    press([]);
    devices.poll();
    press([0]);
    devices.poll();
    expect(devices.readPlayer(binding).fire).toBe(true);
  });

  it('runs the focused item once per confirm', () => {
    const { manager, start } = setup();
    manager.handle(['confirm']);
    expect(start).toHaveBeenCalledTimes(1);
  });
});

describe('Escape across screens', () => {
  it('does not let the pause half of Escape act on the screen that back opened', () => {
    const layer = document.createElement('div');
    document.body.replaceChildren(layer);
    const manager = new ScreenManager(layer);
    const resume = vi.fn();
    const pause = buildMenu(document, {
      id: 'pause',
      heading: 'Paused',
      items: [{ label: 'Resume', action: resume }],
      onBack: resume,
      onPause: resume,
    });
    const settings = buildMenu(document, {
      id: 'settings',
      heading: 'Settings',
      items: [{ label: 'Back', action: () => undefined }],
      onBack: () => {
        manager.show(pause);
      },
    });
    manager.show(settings);
    manager.handle(['back', 'pause']);
    expect(manager.active).toBe(pause);
    expect(resume).not.toHaveBeenCalled();
    // A later Escape on the pause screen still resumes.
    manager.handle(['back', 'pause']);
    expect(resume).toHaveBeenCalledTimes(2);
  });

  it('lets left and right change a value or else move the focus', () => {
    const layer = document.createElement('div');
    document.body.replaceChildren(layer);
    const manager = new ScreenManager(layer);
    const adjust = vi.fn();
    manager.show(
      buildMenu(document, {
        id: 'settings',
        heading: 'Settings',
        items: [
          { label: 'Volume', action: () => undefined, adjust },
          { label: 'Back', action: () => undefined },
        ],
        initial: 0,
      }),
    );
    manager.handle(['right', 'left']);
    expect(adjust.mock.calls).toEqual([[1], [-1]]);
    expect(document.activeElement?.textContent).toBe('Volume');
    manager.handle(['down', 'right']);
    expect(document.activeElement?.textContent).toBe('Volume');
    expect(manager.focusIndex).toBe(0);
  });
});
