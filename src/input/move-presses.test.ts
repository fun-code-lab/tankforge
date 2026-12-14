import { describe, expect, it } from 'vitest';
import { Devices } from './devices';
import type { GamepadLike } from './gamepad';
import { KeyboardInput } from './keyboard';
import type { KeyEventLike } from './keyboard';

function setup() {
  const handlers = new Map<string, (e: KeyEventLike) => void>();
  const keyboard = new KeyboardInput(
    {
      addEventListener: (type, fn) => void handlers.set(type, fn),
      removeEventListener: () => undefined,
    },
    { isPlaying: () => false },
  );
  let pads: (GamepadLike | null)[] = [];
  const devices = new Devices({
    keyboard,
    getGamepads: () => pads,
    isPlaying: () => false,
  });
  const key = (type: 'keydown' | 'keyup', code: string, repeat = false) =>
    handlers.get(type)?.({ code, repeat, preventDefault: () => undefined });
  const pad = (index: number, axis: number): GamepadLike => ({
    index,
    connected: true,
    mapping: 'standard',
    axes: [axis, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
  });
  return {
    devices,
    key,
    setPads: (next: (GamepadLike | null)[]) => (pads = next),
    pad,
  };
}

describe('direction presses by device', () => {
  it('tells which half of the keyboard pressed a direction key', () => {
    const { devices, key } = setup();
    key('keydown', 'KeyD');
    key('keydown', 'ArrowLeft');
    key('keydown', 'KeyQ');
    devices.poll();
    expect(devices.movePresses()).toEqual([
      { device: { kind: 'keyboard', layout: 'left' }, direction: 'right' },
      { device: { kind: 'keyboard', layout: 'right' }, direction: 'left' },
    ]);
    // Each press is reported once, and key repeat adds nothing.
    key('keydown', 'KeyD', true);
    devices.poll();
    expect(devices.movePresses()).toEqual([]);
  });

  it('reports a gamepad direction when it changes, once per push', () => {
    const { devices, setPads, pad } = setup();
    setPads([pad(0, 0), pad(1, 0)]);
    devices.poll();
    expect(devices.movePresses()).toEqual([]);
    setPads([pad(0, 1), pad(1, 0)]);
    devices.poll();
    expect(devices.movePresses()).toEqual([
      { device: { kind: 'gamepad', index: 0 }, direction: 'right' },
    ]);
    devices.poll();
    expect(devices.movePresses()).toEqual([]);
    setPads([pad(0, 1), pad(1, -1)]);
    devices.poll();
    expect(devices.movePresses()).toEqual([
      { device: { kind: 'gamepad', index: 1 }, direction: 'left' },
    ]);
  });

  it('forgets presses when the keys are released all at once', () => {
    const { devices, key } = setup();
    key('keydown', 'KeyW');
    devices.releaseAll();
    devices.poll();
    expect(devices.movePresses()).toEqual([]);
  });
});
