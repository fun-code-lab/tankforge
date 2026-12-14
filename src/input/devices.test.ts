import { describe, expect, it } from 'vitest';
import { Devices } from './devices';
import type { GamepadLike } from './gamepad';
import { KeyboardInput } from './keyboard';
import { PlayerSlots, bindingFor, reassign } from './players';
import type { DeviceId } from './types';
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

  it('ignores the joining press until it has been released', () => {
    const t = setup();
    t.setPads([t.mk([0])]);
    t.devices.poll();
    t.devices.releaseAll();
    t.devices.poll();
    expect(t.devices.readPlayer({ keyboards: [], gamepads: 'all' }).fire).toBe(
      false,
    );
    t.setPads([t.mk([])]);
    t.devices.poll();
    t.setPads([t.mk([0])]);
    t.devices.poll();
    expect(t.devices.readPlayer({ keyboards: [], gamepads: 'all' }).fire).toBe(
      true,
    );
  });
});

describe('joining', () => {
  const left: DeviceId = { kind: 'keyboard', layout: 'left' };
  const right: DeviceId = { kind: 'keyboard', layout: 'right' };
  const pad = (index: number): DeviceId => ({ kind: 'gamepad', index });

  it('assigns each device to one player', () => {
    const t = setup();
    const slots = new PlayerSlots();
    t.key('keydown', 'Space');
    t.devices.poll();
    expect(t.devices.presses()).toEqual([{ device: left, action: 'fire' }]);
    expect(slots.press({ device: left, action: 'fire' })).toEqual({
      type: 'joined',
      player: 0,
    });
    // The same device cannot take the second place.
    expect(slots.press({ device: left, action: 'fire' })).toEqual({
      type: 'none',
    });
    expect(slots.complete).toBe(false);
    expect(slots.press({ device: right, action: 'fire' })).toEqual({
      type: 'joined',
      player: 1,
    });
    expect(slots.complete).toBe(true);
    // A third device finds no free place.
    expect(slots.press({ device: pad(0), action: 'fire' })).toEqual({
      type: 'none',
    });
    expect(slots.bindings()).toEqual([
      { keyboards: ['left'], gamepads: [] },
      { keyboards: ['right'], gamepads: [] },
    ]);
    // Back on an assigned device releases only that device's player.
    expect(slots.press({ device: right, action: 'back' })).toEqual({
      type: 'released',
      player: 1,
    });
    expect(slots.devices).toEqual([left, null]);
    // The freed place can be taken by another device.
    expect(slots.press({ device: pad(2), action: 'fire' })).toEqual({
      type: 'joined',
      player: 1,
    });
    // Escape releases the keyboard that joined last, then leaves.
    expect(slots.press({ device: null, action: 'back' })).toEqual({
      type: 'released',
      player: 0,
    });
    expect(slots.press({ device: null, action: 'back' })).toEqual({
      type: 'leave',
    });
    // Back on a device that never joined leaves the screen.
    expect(slots.press({ device: pad(5), action: 'back' })).toEqual({
      type: 'leave',
    });
  });

  it('lets two gamepads join without a keyboard', () => {
    const t = setup();
    const slots = new PlayerSlots();
    t.setPads([t.mk([], 0), t.mk([], 1)]);
    t.devices.poll();
    expect(t.devices.presses()).toEqual([]);

    t.setPads([t.mk([0], 0), t.mk([], 1)]);
    t.devices.poll();
    for (const press of t.devices.presses()) slots.press(press);
    t.setPads([t.mk([0], 0), t.mk([7], 1)]);
    t.devices.poll();
    for (const press of t.devices.presses()) slots.press(press);

    expect(slots.complete).toBe(true);
    expect(slots.devices).toEqual([pad(0), pad(1)]);
    const [first, second] = slots.bindings();
    t.setPads([t.mk([13], 0), t.mk([14], 1)]);
    t.devices.poll();
    expect(t.devices.readPlayer(first).move).toBe('down');
    expect(t.devices.readPlayer(second).move).toBe('left');
    // The back button of a gamepad is a back press of that device.
    t.setPads([t.mk([13, 1], 0), t.mk([14], 1)]);
    t.devices.poll();
    expect(t.devices.presses()).toEqual([{ device: pad(0), action: 'back' }]);
  });

  it('reassigns a player after losing a gamepad', () => {
    const bindings = [bindingFor(pad(0)), bindingFor(pad(1))];
    // The other player's gamepad and keyboard-less spare ones are not free.
    expect(reassign(bindings, 1, pad(0))).toBeNull();
    // The same gamepad can come back.
    expect(reassign(bindings, 1, pad(1))).toEqual(bindings);
    // Any free device takes the place, and the other player is untouched.
    expect(reassign(bindings, 1, pad(3))).toEqual([
      bindingFor(pad(0)),
      bindingFor(pad(3)),
    ]);
    expect(reassign(bindings, 1, left)).toEqual([
      bindingFor(pad(0)),
      bindingFor(left),
    ]);
    // A keyboard half held by the other player is taken.
    const mixed = [bindingFor(left), bindingFor(pad(1))];
    expect(reassign(mixed, 1, left)).toBeNull();
    expect(reassign(mixed, 1, right)).toEqual([
      bindingFor(left),
      bindingFor(right),
    ]);
    expect(reassign(mixed, 2, right)).toBeNull();
  });
});
