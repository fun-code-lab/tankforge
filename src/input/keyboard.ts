import type { Direction } from '../core/geometry';
import type { PlayerInput } from '../core/sim/world';
import { MENU_DIRECTIONS } from './types';
import type {
  DevicePress,
  KeyboardLayout,
  MenuAction,
  MovePress,
} from './types';

/** The parts of a DOM event target this module needs, so it can be faked. */
export interface KeyEventLike {
  code: string;
  repeat?: boolean;
  target?: unknown;
  preventDefault(): void;
}

export interface KeyTarget {
  addEventListener(
    type: 'keydown' | 'keyup',
    fn: (e: KeyEventLike) => void,
  ): void;
  removeEventListener(
    type: 'keydown' | 'keyup',
    fn: (e: KeyEventLike) => void,
  ): void;
}

export interface BlurTarget {
  addEventListener(type: 'blur', fn: () => void): void;
  removeEventListener(type: 'blur', fn: () => void): void;
}

interface LayoutKeys {
  moves: Readonly<Partial<Record<string, Direction>>>;
  fire: string;
}

export const LAYOUTS: Readonly<Record<KeyboardLayout, LayoutKeys>> = {
  left: {
    moves: { KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' },
    fire: 'Space',
  },
  right: {
    moves: {
      ArrowUp: 'up',
      ArrowDown: 'down',
      ArrowLeft: 'left',
      ArrowRight: 'right',
    },
    fire: 'Enter',
  },
};

const LAYOUT_NAMES: readonly KeyboardLayout[] = ['left', 'right'];

interface LayoutState {
  /** Held directions, oldest first; the last one wins. */
  held: Direction[];
  fireHeld: boolean;
  /** Pressed since the last read, even if already released. */
  tapMove: Direction | null;
  tapFire: boolean;
}

export interface KeyboardOptions {
  /** Game keys are only claimed with preventDefault while this is true. */
  isPlaying: () => boolean;
  blurTarget?: BlurTarget;
}

export function isEditableTarget(target: unknown): boolean {
  if (typeof target !== 'object' || target === null) return false;
  const t = target as { tagName?: unknown; isContentEditable?: unknown };
  if (t.isContentEditable === true) return true;
  if (typeof t.tagName !== 'string') return false;
  const tag = t.tagName.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export class KeyboardInput {
  private readonly states: Record<KeyboardLayout, LayoutState> = {
    left: freshState(),
    right: freshState(),
  };
  private presses: MenuAction[] = [];
  private devicePresses: DevicePress[] = [];
  private movePresses: MovePress[] = [];
  private readonly down = new Set<string>();

  private readonly onKeyDown = (e: KeyEventLike): void => {
    this.keyDown(e);
  };
  private readonly onKeyUp = (e: KeyEventLike): void => {
    this.keyUp(e);
  };
  private readonly onBlur = (): void => {
    this.releaseAll();
  };

  constructor(
    private readonly target: KeyTarget,
    private readonly options: KeyboardOptions,
  ) {
    target.addEventListener('keydown', this.onKeyDown);
    target.addEventListener('keyup', this.onKeyUp);
    options.blurTarget?.addEventListener('blur', this.onBlur);
  }

  dispose(): void {
    this.target.removeEventListener('keydown', this.onKeyDown);
    this.target.removeEventListener('keyup', this.onKeyUp);
    this.options.blurTarget?.removeEventListener('blur', this.onBlur);
    this.releaseAll();
  }

  /** Reads one layout. A tap is reported once even if it was already released. */
  read(layout: KeyboardLayout): PlayerInput {
    const s = this.states[layout];
    const move = s.held[s.held.length - 1] ?? s.tapMove;
    const fire = s.fireHeld || s.tapFire;
    s.tapMove = null;
    s.tapFire = false;
    return { move, fire };
  }

  /** Menu presses since the last call; a held key gives one press. */
  drainPresses(): MenuAction[] {
    const out = this.presses;
    this.presses = [];
    return out;
  }

  /** Presses of each half's fire key, and of Escape, since the last call. */
  drainDevicePresses(): DevicePress[] {
    const out = this.devicePresses;
    this.devicePresses = [];
    return out;
  }

  /** Fresh presses of each half's direction keys since the last call. */
  drainMovePresses(): MovePress[] {
    const out = this.movePresses;
    this.movePresses = [];
    return out;
  }

  releaseAll(): void {
    this.down.clear();
    for (const name of LAYOUT_NAMES) this.states[name] = freshState();
    this.presses = [];
    this.devicePresses = [];
    this.movePresses = [];
  }

  private isGameKey(code: string): boolean {
    return LAYOUT_NAMES.some(
      (n) => code in LAYOUTS[n].moves || code === LAYOUTS[n].fire,
    );
  }

  private keyDown(e: KeyEventLike): void {
    if (isEditableTarget(e.target)) return;
    const playing = this.options.isPlaying();
    if (playing && (this.isGameKey(e.code) || e.code === 'Escape')) {
      e.preventDefault();
    }
    if (e.repeat === true || this.down.has(e.code)) return;
    this.down.add(e.code);
    for (const name of LAYOUT_NAMES) {
      const keys = LAYOUTS[name];
      const s = this.states[name];
      const dir = keys.moves[e.code];
      if (dir !== undefined) {
        s.held = s.held.filter((d) => d !== dir);
        s.held.push(dir);
        s.tapMove = dir;
        this.movePresses.push({
          device: { kind: 'keyboard', layout: name },
          direction: dir,
        });
      } else if (e.code === keys.fire) {
        s.fireHeld = true;
        s.tapFire = true;
        this.devicePresses.push({
          device: { kind: 'keyboard', layout: name },
          action: 'fire',
        });
      }
    }
    if (e.code === 'Escape') {
      this.devicePresses.push({ device: null, action: 'back' });
    }
    this.presses.push(...this.menuAction(e.code));
  }

  private keyUp(e: KeyEventLike): void {
    this.down.delete(e.code);
    for (const name of LAYOUT_NAMES) {
      const keys = LAYOUTS[name];
      const s = this.states[name];
      const dir = keys.moves[e.code];
      if (dir !== undefined) s.held = s.held.filter((d) => d !== dir);
      else if (e.code === keys.fire) s.fireHeld = false;
    }
  }

  private menuAction(code: string): MenuAction[] {
    if (code === 'Escape') return ['back', 'pause'];
    if (code === 'Space' || code === 'Enter') return ['confirm'];
    for (const name of LAYOUT_NAMES) {
      const dir = LAYOUTS[name].moves[code];
      if (dir !== undefined) return [MENU_DIRECTIONS[dir]];
    }
    return [];
  }
}

function freshState(): LayoutState {
  return { held: [], fireHeld: false, tapMove: null, tapFire: false };
}
