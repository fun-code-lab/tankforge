import { describe, expect, it } from 'vitest';
import { GamepadReader } from './gamepad';
import type { GamepadLike } from './gamepad';

function pad(
  axes: number[],
  pressed: number[] = [],
  mapping = 'standard',
): GamepadLike {
  return {
    index: 0,
    connected: true,
    mapping,
    axes,
    buttons: Array.from({ length: 17 }, (_, i) => ({
      pressed: pressed.includes(i),
    })),
  };
}

describe('gamepad', () => {
  it('applies dead zone and axis hysteresis', () => {
    const r = new GamepadReader();
    expect(r.read(pad([0.39, 0])).move).toBeNull();
    expect(r.read(pad([0.5, 0])).move).toBe('right');
    // y exceeds x but not by 0.15: stays on x.
    expect(r.read(pad([0.5, -0.6])).move).toBe('right');
    expect(r.read(pad([0.5, -0.66])).move).toBe('up');
    expect(r.read(pad([0.5, -0.6])).move).toBe('up');
    expect(r.read(pad([0, 0])).move).toBeNull();
  });

  it('reads d-pad, stick and fire buttons', () => {
    const r = new GamepadReader();
    expect(r.read(pad([0, 0], [14])).move).toBe('left');
    expect(r.read(pad([0, 0.9], [])).move).toBe('down');
    expect(r.read(pad([0, 0.9], [12])).move).toBe('up');
    expect(r.read(pad([0, 0], [0])).fire).toBe(true);
    expect(r.read(pad([0, 0], [7])).fire).toBe(true);
    const b = r.read(pad([0, 0], [1, 9]));
    expect(b).toMatchObject({ fire: false, secondary: true, start: true });
  });

  it('falls back on a non-standard mapping', () => {
    const r = new GamepadReader();
    const s = r.read(pad([-0.9, 0], [0, 12], 'other'));
    expect(s).toMatchObject({ move: 'left', fire: true, secondary: false });
  });
});
