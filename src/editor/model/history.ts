/** How many steps can be undone (FR-21). */
export const HISTORY_LIMIT = 100;

/**
 * Undo and redo over immutable states. Pushing a state forgets everything that
 * could be redone, and the oldest steps are dropped beyond `limit`.
 */
export class History<T> {
  private readonly past: T[] = [];
  private future: T[] = [];
  private present: T;

  constructor(
    initial: T,
    private readonly limit: number = HISTORY_LIMIT,
  ) {
    this.present = initial;
  }

  get current(): T {
    return this.present;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  /** Records `state` as one new step. */
  push(state: T): void {
    this.past.push(this.present);
    if (this.past.length > this.limit) this.past.shift();
    this.present = state;
    this.future = [];
  }

  undo(): T {
    const previous = this.past.pop();
    if (previous !== undefined) {
      this.future.push(this.present);
      this.present = previous;
    }
    return this.present;
  }

  redo(): T {
    const next = this.future.pop();
    if (next !== undefined) {
      this.past.push(this.present);
      this.present = next;
    }
    return this.present;
  }
}
