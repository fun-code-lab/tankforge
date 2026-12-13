import type { Direction } from '../core/geometry';

/** The parts of a Gamepad this module reads. */
export interface GamepadLike {
  index: number;
  connected: boolean;
  mapping: string;
  axes: readonly number[];
  buttons: readonly { pressed: boolean }[];
}

export type GamepadGetter = () => readonly (GamepadLike | null)[];

export const DEAD_ZONE = 0.4;
export const AXIS_HYSTERESIS = 0.15;

const BUTTON_A = 0;
const BUTTON_B = 1;
const TRIGGER_RIGHT = 7;
const BUTTON_START = 9;
const DPAD: readonly (readonly [number, Direction])[] = [
  [12, 'up'],
  [13, 'down'],
  [14, 'left'],
  [15, 'right'],
];

export interface GamepadSnapshot {
  move: Direction | null;
  /** Bottom face button or right trigger. */
  fire: boolean;
  /** Right face button: fires while playing, goes back in menus. */
  secondary: boolean;
  start: boolean;
}

type Axis = 'x' | 'y';

/** Per-pad reader; keeps the axis hysteresis state. */
export class GamepadReader {
  private axis: Axis | null = null;

  read(pad: GamepadLike): GamepadSnapshot {
    const standard = pad.mapping === 'standard';
    const pressed = (i: number): boolean => pad.buttons[i]?.pressed ?? false;
    let move: Direction | null = null;
    if (standard) {
      for (const [i, dir] of DPAD) if (pressed(i)) move = dir;
    }
    const stick = this.stick(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
    if (move !== null) this.axis = null;
    else move = stick;
    if (!standard) {
      return { move, fire: pressed(BUTTON_A), secondary: false, start: false };
    }
    return {
      move,
      fire: pressed(BUTTON_A) || pressed(TRIGGER_RIGHT),
      secondary: pressed(BUTTON_B),
      start: pressed(BUTTON_START),
    };
  }

  private stick(x: number, y: number): Direction | null {
    const ax = Math.abs(x);
    const ay = Math.abs(y);
    const mag = { x: ax, y: ay };
    const active = (a: Axis): boolean => mag[a] >= DEAD_ZONE;
    if (!active('x') && !active('y')) {
      this.axis = null;
      return null;
    }
    const strongest: Axis = ax >= ay ? 'x' : 'y';
    if (this.axis === null || !active(this.axis)) {
      this.axis = strongest;
    } else if (
      strongest !== this.axis &&
      mag[strongest] > mag[this.axis] + AXIS_HYSTERESIS
    ) {
      this.axis = strongest;
    }
    if (this.axis === 'x') return x < 0 ? 'left' : 'right';
    return y < 0 ? 'up' : 'down';
  }
}
