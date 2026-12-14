/** True when an item can take focus: not disabled, hidden or inert. */
export function isAvailable(item: HTMLElement): boolean {
  if (item.closest('[hidden], [inert]') !== null) return false;
  if ('disabled' in item && item.disabled === true) return false;
  return item.style.display !== 'none';
}

/**
 * The focus position inside one screen. It moves real DOM focus, so Tab,
 * Enter and screen readers keep working, and it follows the browser focus
 * when a click or Tab moves it somewhere else.
 */
export class FocusRing {
  private position: number;

  constructor(
    private readonly items: readonly HTMLElement[],
    initial = 0,
  ) {
    this.position = this.firstAvailableFrom(initial);
  }

  get index(): number {
    return this.position;
  }

  current(): HTMLElement | null {
    return this.items.at(this.position) ?? null;
  }

  /** Moves to the next (1) or previous (-1) available item, wrapping around. */
  move(delta: 1 | -1): void {
    const count = this.items.length;
    for (let tried = 1; tried <= count; tried++) {
      const candidate = (this.position + delta * tried + count * tried) % count;
      const item = this.items[candidate];
      if (isAvailable(item)) {
        this.position = candidate;
        break;
      }
    }
    this.focus();
  }

  /** Puts the browser focus on the current item. */
  focus(): void {
    this.current()?.focus();
  }

  /** Follows the browser: an item of this screen got the focus. */
  follow(target: EventTarget | null): void {
    const found = this.items.findIndex((item) => item === target);
    if (found >= 0) this.position = found;
  }

  private firstAvailableFrom(start: number): number {
    const count = this.items.length;
    for (let tried = 0; tried < count; tried++) {
      const candidate = (Math.max(0, start) + tried) % count;
      if (isAvailable(this.items[candidate])) return candidate;
    }
    return 0;
  }
}
