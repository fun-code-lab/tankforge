import type { MenuAction } from '../input/types';

export interface MenuItem {
  label: string;
  action: () => void;
}

export interface Screen {
  /** Root element, added to the screen layer while the screen is shown. */
  element: HTMLElement;
  items: readonly HTMLButtonElement[];
  /** Escape or the gamepad's back button. */
  onBack?: () => void;
  /** Start on a gamepad, or Escape. */
  onPause?: () => void;
}

/**
 * Shows one screen at a time over the field and routes menu presses to it.
 * Focus is tracked by index, so a press always reaches the screen even if a
 * click moved the browser focus elsewhere.
 */
export class ScreenManager {
  private current: Screen | null = null;
  private index = 0;

  constructor(private readonly layer: HTMLElement) {
    // Enter and Space are handled as menu presses; stop the browser from also
    // "clicking" the focused button, which would run an action twice.
    for (const type of ['keydown', 'keyup'] as const) {
      layer.addEventListener(type, (event) => {
        if (event.code === 'Enter' || event.code === 'Space')
          event.preventDefault();
      });
    }
  }

  get active(): Screen | null {
    return this.current;
  }

  show(screen: Screen): void {
    this.hide();
    this.current = screen;
    this.index = 0;
    this.layer.append(screen.element);
    this.focusItem();
  }

  hide(): void {
    this.current?.element.remove();
    this.current = null;
  }

  handle(actions: readonly MenuAction[]): void {
    for (const action of actions) {
      const screen = this.current;
      if (screen === null) return;
      const count = screen.items.length;
      switch (action) {
        case 'up':
        case 'left':
          this.index = (this.index + count - 1) % Math.max(count, 1);
          this.focusItem();
          break;
        case 'down':
        case 'right':
          this.index = (this.index + 1) % Math.max(count, 1);
          this.focusItem();
          break;
        case 'confirm':
          screen.items.at(this.index)?.click();
          break;
        case 'back':
          screen.onBack?.();
          break;
        case 'pause':
          screen.onPause?.();
          break;
      }
    }
  }

  private focusItem(): void {
    this.current?.items.at(this.index)?.focus();
  }
}
