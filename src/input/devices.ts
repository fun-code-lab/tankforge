import type { Direction } from '../core/geometry';
import type { PlayerInput } from '../core/sim/world';
import { GamepadReader } from './gamepad';
import type { GamepadGetter, GamepadSnapshot } from './gamepad';
import type { KeyboardInput } from './keyboard';
import type { TouchInput } from './touch';
import { MENU_DIRECTIONS } from './types';
import type {
  DevicePress,
  KeyboardLayout,
  MenuAction,
  MovePress,
} from './types';

/** Which devices drive one player. `'all'` accepts every gamepad. */
export interface PlayerBinding {
  keyboards: readonly KeyboardLayout[];
  gamepads: 'all' | readonly number[];
  /** True if the on-screen controls of a touch device drive this player. */
  touch?: boolean;
}

export interface DevicesOptions {
  keyboard: KeyboardInput;
  getGamepads: GamepadGetter;
  isPlaying: () => boolean;
  /** The on-screen controls, on a touch device. */
  touch?: TouchInput;
}

interface PadState {
  reader: GamepadReader;
  snapshot: GamepadSnapshot;
  previous: GamepadSnapshot;
  /** Buttons held when the menu consumed a press stay silent until released. */
  swallowing: boolean;
}

const IDLE: GamepadSnapshot = {
  move: null,
  fire: false,
  secondary: false,
  start: false,
};

const BUTTONS_UP = { fire: false, secondary: false, start: false } as const;

export class Devices {
  private readonly pads = new Map<number, PadState>();
  private devicePresses: DevicePress[] = [];
  private devicePushes: MovePress[] = [];

  constructor(private readonly options: DevicesOptions) {}

  /** Call once per frame, before reading players. Returns menu presses. */
  poll(): MenuAction[] {
    const actions = this.options.keyboard.drainPresses();
    this.devicePresses = this.options.keyboard.drainDevicePresses();
    this.devicePushes = this.options.keyboard.drainMovePresses();
    actions.push(...(this.options.touch?.drainPresses() ?? []));
    const seen = new Set<number>();
    for (const pad of this.options.getGamepads()) {
      if (pad === null || !pad.connected) continue;
      seen.add(pad.index);
      let state = this.pads.get(pad.index);
      if (state === undefined) {
        state = {
          reader: new GamepadReader(),
          snapshot: IDLE,
          previous: IDLE,
          swallowing: false,
        };
        this.pads.set(pad.index, state);
      }
      state.previous = state.snapshot;
      state.snapshot = state.reader.read(pad);
      if (state.swallowing) {
        const { fire, secondary, start } = state.snapshot;
        if (fire || secondary || start) {
          state.snapshot = { ...state.snapshot, ...BUTTONS_UP };
        } else {
          state.swallowing = false;
        }
      }
      actions.push(...padPresses(state.previous, state.snapshot));
      const device = { kind: 'gamepad', index: pad.index } as const;
      if (
        state.snapshot.move !== null &&
        state.snapshot.move !== state.previous.move
      ) {
        this.devicePushes.push({ device, direction: state.snapshot.move });
      }
      if (state.snapshot.fire && !state.previous.fire) {
        this.devicePresses.push({ device, action: 'fire' });
      }
      if (state.snapshot.secondary && !state.previous.secondary) {
        this.devicePresses.push({ device, action: 'back' });
      }
    }
    for (const index of [...this.pads.keys()]) {
      if (!seen.has(index)) this.pads.delete(index);
    }
    return actions;
  }

  /**
   * Forgets held and latched input: keys are released, and gamepad buttons that
   * are down stay silent until they are let go. Call it when a menu press has
   * been used, so the same press does not also act in the game.
   */
  releaseAll(): void {
    this.options.keyboard.releaseAll();
    this.options.touch?.releaseAll();
    for (const state of this.pads.values()) {
      state.swallowing = true;
      state.snapshot = { ...state.snapshot, ...BUTTONS_UP };
    }
  }

  /** Fire and back presses of each device seen by the last poll. */
  presses(): readonly DevicePress[] {
    return this.devicePresses;
  }

  /** Fresh direction presses of each device seen by the last poll. */
  movePresses(): readonly MovePress[] {
    return this.devicePushes;
  }

  /** Indices of the connected gamepads seen by the last poll. */
  connectedGamepads(): number[] {
    return [...this.pads.keys()];
  }

  readPlayer(binding: PlayerBinding): PlayerInput {
    let move: Direction | null = null;
    let fire = false;
    for (const layout of binding.keyboards) {
      const input = this.options.keyboard.read(layout);
      move ??= input.move;
      fire ||= input.fire;
    }
    const playing = this.options.isPlaying();
    for (const [index, state] of this.pads) {
      if (binding.gamepads !== 'all' && !binding.gamepads.includes(index)) {
        continue;
      }
      move ??= state.snapshot.move;
      fire ||= state.snapshot.fire || (playing && state.snapshot.secondary);
    }
    if (binding.touch === true && this.options.touch) {
      const input = this.options.touch.read();
      move ??= input.move;
      fire ||= input.fire;
    }
    return { move, fire };
  }
}

function padPresses(prev: GamepadSnapshot, now: GamepadSnapshot): MenuAction[] {
  const out: MenuAction[] = [];
  if (now.move !== null && now.move !== prev.move) {
    out.push(MENU_DIRECTIONS[now.move]);
  }
  if (now.fire && !prev.fire) out.push('confirm');
  if (now.secondary && !prev.secondary) out.push('back');
  if (now.start && !prev.start) out.push('pause');
  return out;
}
