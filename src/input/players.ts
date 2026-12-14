import type { PlayerBinding } from './devices';
import type { DeviceId, DevicePress } from './types';

export function sameDevice(a: DeviceId, b: DeviceId): boolean {
  if (a.kind === 'keyboard')
    return b.kind === 'keyboard' && a.layout === b.layout;
  return b.kind === 'gamepad' && a.index === b.index;
}

/** The binding that makes one device drive one player. */
export function bindingFor(device: DeviceId): PlayerBinding {
  return device.kind === 'keyboard'
    ? { keyboards: [device.layout], gamepads: [] }
    : { keyboards: [], gamepads: [device.index] };
}

/** True when the binding reads this device. */
export function bindingUses(binding: PlayerBinding, device: DeviceId): boolean {
  if (device.kind === 'keyboard')
    return binding.keyboards.includes(device.layout);
  return binding.gamepads === 'all' || binding.gamepads.includes(device.index);
}

/** The first gamepad a player's binding names, or null if it has none. */
export function gamepadOf(binding: PlayerBinding): number | null {
  if (binding.gamepads === 'all') return null;
  return binding.gamepads.at(0) ?? null;
}

/**
 * Gives `device` to `player`. It works for the player's own device again or
 * for a device no other player uses; otherwise it returns null.
 */
export function reassign(
  bindings: readonly PlayerBinding[],
  player: number,
  device: DeviceId,
): PlayerBinding[] | null {
  const taken = bindings.some(
    (binding, index) => index !== player && bindingUses(binding, device),
  );
  if (taken || player < 0 || player >= bindings.length) return null;
  return bindings.map((binding, index) =>
    index === player ? bindingFor(device) : binding,
  );
}

export type JoinResult =
  | { type: 'joined'; player: number }
  | { type: 'released'; player: number }
  | { type: 'leave' }
  | { type: 'none' };

/**
 * Who sits where on the join screen. Players take the first free place in
 * the order their fire buttons are pressed, and each device takes one place.
 */
export class PlayerSlots {
  private readonly slots: (DeviceId | null)[];
  /** Places in the order they were taken, the last one first to be released. */
  private readonly order: number[] = [];

  constructor(readonly size = 2) {
    this.slots = Array.from({ length: size }, () => null);
  }

  get devices(): readonly (DeviceId | null)[] {
    return this.slots;
  }

  get complete(): boolean {
    return this.slots.every((slot) => slot !== null);
  }

  slotOf(device: DeviceId): number {
    return this.slots.findIndex(
      (slot) => slot !== null && sameDevice(slot, device),
    );
  }

  /** Fire joins, back releases. Back with nothing to release leaves the screen. */
  press({ device, action }: DevicePress): JoinResult {
    if (action === 'fire') {
      if (device === null || this.slotOf(device) >= 0) return { type: 'none' };
      const free = this.slots.indexOf(null);
      if (free < 0) return { type: 'none' };
      this.slots[free] = device;
      this.order.push(free);
      return { type: 'joined', player: free };
    }
    // Escape has no half: it releases the keyboard that joined last.
    const player =
      device === null ? this.lastKeyboardPlayer() : this.slotOf(device);
    if (player < 0) return { type: 'leave' };
    this.slots[player] = null;
    this.order.splice(this.order.indexOf(player), 1);
    return { type: 'released', player };
  }

  /** One binding per player. Only valid when `complete`. */
  bindings(): PlayerBinding[] {
    return this.slots.map((slot) =>
      slot === null ? { keyboards: [], gamepads: [] } : bindingFor(slot),
    );
  }

  private lastKeyboardPlayer(): number {
    for (let index = this.order.length - 1; index >= 0; index--) {
      if (this.slots[this.order[index]]?.kind === 'keyboard') {
        return this.order[index];
      }
    }
    return -1;
  }
}
