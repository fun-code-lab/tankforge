import { describe, expect, it } from 'vitest';
import { Devices } from './devices';
import type { GamepadLike } from './gamepad';
import { KeyboardInput } from './keyboard';
import type { KeyEventLike } from './keyboard';

function setup() {
  const handlers = new Map<string, (e: KeyEventLike) => void>();
  const keyboard = new KeyboardInput(
    {
      addEventListener: (t, f) => void handlers.set(t, f),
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
  const key = (type: string, code: string) =>
    handlers.get(type)?.({ code, preventDefault: () => undefined });
  const mk = (pressed: number[], index = 0): GamepadLike => ({
    index,
    connected: true,
    mapping: 'standard',
    axes: [0, 0],
    buttons: Array.from({ length: 17 }, (_, i) => ({
      pressed: pressed.includes(i),
    })),
  });
  return {
    devices,
    key,
    setPads: (p: (GamepadLike | null)[]) => (pads = p),
    mk,
  };
}

describe('devices', () => {
  it('emits one menu action per press', () => {
    const t = setup();
    t.key('keydown', 'Enter');
    expect(t.devices.poll()).toEqual(['confirm']);
    expect(t.devices.poll()).toEqual([]);
    t.key('keyup', 'Enter');
    t.setPads([t.mk([0, 14])]);
    expect(t.devices.poll()).toEqual(['left', 'confirm']);
    expect(t.devices.poll()).toEqual([]);
    t.setPads([t.mk([1, 9])]);
    expect(t.devices.poll()).toEqual(['back', 'pause']);
    expect(t.devices.poll()).toEqual([]);
    t.key('keydown', 'Escape');
    expect(t.devices.poll()).toEqual(['back', 'pause']);
  });

  it('combines keyboard and gamepads for one player', () => {
    const t = setup();
    t.key('keydown', 'KeyD');
    t.setPads([t.mk([0], 0), t.mk([13], 1)]);
    t.devices.poll();
    expect(
      t.devices.readPlayer({ keyboards: ['left'], gamepads: 'all' }),
    ).toEqual({
      move: 'right',
      fire: true,
    });
    expect(t.devices.readPlayer({ keyboards: [], gamepads: [1] })).toEqual({
      move: 'down',
      fire: false,
    });
    expect(t.devices.connectedGamepads()).toEqual([0, 1]);
  });
});
