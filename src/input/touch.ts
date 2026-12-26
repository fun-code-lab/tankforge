import type { Direction } from '../core/geometry';
import type { PlayerInput } from '../core/sim/world';
import { MENU_DIRECTIONS } from './types';
import type { MenuAction } from './types';

/**
 * The on-screen controls of a touch device. Each finger is followed by its
 * pointer id, so that moving and firing at the same time work, and so that a
 * finger still down after `releaseAll` does nothing until it is lifted.
 */
export class TouchInput {
  /** Direction of each finger on the pad, oldest first; the last one wins. */
  private readonly pad = new Map<number, Direction | null>();
  private readonly fire = new Set<number>();
  /** Pressed since the last read, even if already released. */
  private tapMove: Direction | null = null;
  private tapFire = false;
  private presses: MenuAction[] = [];

  /** A finger lands on the direction pad. */
  padDown(id: number, direction: Direction | null): void {
    this.pad.delete(id);
    this.pad.set(id, null);
    this.steer(id, direction);
  }

  /** A finger on the pad slides; ignored for a finger that did not land there. */
  steer(id: number, direction: Direction | null): void {
    if (!this.pad.has(id) || this.pad.get(id) === direction) return;
    this.pad.set(id, direction);
    if (direction === null) return;
    this.tapMove = direction;
    this.presses.push(MENU_DIRECTIONS[direction]);
  }

  fireDown(id: number): void {
    this.fire.add(id);
    this.tapFire = true;
    this.presses.push('confirm');
  }

  /** A finger is lifted, or the browser takes it away. */
  release(id: number): void {
    this.pad.delete(id);
    this.fire.delete(id);
  }

  pause(): void {
    this.presses.push('pause');
  }

  /** The direction held now, for the pad to show it. */
  get direction(): Direction | null {
    return [...this.pad.values()].findLast((value) => value !== null) ?? null;
  }

  /** A tap is reported once even if it was already released. */
  read(): PlayerInput {
    const move = this.direction ?? this.tapMove;
    const fire = this.fire.size > 0 || this.tapFire;
    this.tapMove = null;
    this.tapFire = false;
    return { move, fire };
  }

  /** Menu presses since the last call. */
  drainPresses(): MenuAction[] {
    const out = this.presses;
    this.presses = [];
    return out;
  }

  releaseAll(): void {
    this.pad.clear();
    this.fire.clear();
    this.tapMove = null;
    this.tapFire = false;
    this.presses = [];
  }
}
