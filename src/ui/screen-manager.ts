import type { MenuAction } from '../input/types';
import { FocusRing } from './focus';

export interface MenuItem {
  label: string;
  action: () => void;
  /** Left (-1) or right (1) on this item changes its value instead of moving. */
  adjust?: (delta: -1 | 1) => void;
}

export interface Screen {
  /** Root element, added to the screen layer while the screen is shown. */
  element: HTMLElement;
  items: readonly HTMLButtonElement[];
  /** Index of the item that gets the focus first (0 when omitted). */
  initial?: number;
  /** Left or right on an item. True when the item took it. */
  adjust?: (item: HTMLElement, delta: -1 | 1) => boolean;
  /** Escape or the gamepad's back button. */
  onBack?: () => void;
  /** Start on a gamepad, or Escape. */
  onPause?: () => void;
}

export interface ScreenManagerOptions {
  /**
   * Runs after a confirming press has been handled, so that the press (and the
   * button still held on a gamepad) is not also read by the game that may have
   * started or resumed because of it.
   */
  afterConfirm?: () => void;
}

/**
 * Shows one screen at a time over the field and routes menu presses to it.
 * Focus is tracked by index, so a press always reaches the screen even if a
 * click moved the browser focus elsewhere.
 */
export class ScreenManager {
  private current: Screen | null = null;
  private ring: FocusRing | null = null;

  constructor(
    private readonly layer: HTMLElement,
    private readonly options: ScreenManagerOptions = {},
  ) {
    // Enter and Space are handled as menu presses; stop the browser from also
    // "clicking" the focused button, which would run an action twice.
    for (const type of ['keydown', 'keyup'] as const) {
      layer.addEventListener(type, (event) => {
        if (event.code === 'Enter' || event.code === 'Space')
          event.preventDefault();
      });
    }
    layer.addEventListener('focusin', (event) => {
      this.ring?.follow(event.target);
    });
  }

  get active(): Screen | null {
    return this.current;
  }

  /** Index of the focused item of the current screen. */
  get focusIndex(): number {
    return this.ring?.index ?? 0;
  }

  /** Shows a screen. The focus starts on `index`, else on the screen's own. */
  show(screen: Screen, index?: number): void {
    this.hide();
    this.current = screen;
    this.ring = new FocusRing(screen.items, index ?? screen.initial ?? 0);
    this.layer.append(screen.element);
    this.ring.focus();
  }

  hide(): void {
    this.current?.element.remove();
    this.current = null;
    this.ring = null;
  }

  handle(actions: readonly MenuAction[]): void {
    // Escape is both "back" and "pause". If back opened another screen, the
    // pause half must not act on that new screen.
    let skipPause = false;
    for (const action of actions) {
      const screen = this.current;
      const ring = this.ring;
      if (screen === null || ring === null) return;
      const swallowed = skipPause && action === 'pause';
      skipPause = false;
      if (swallowed) continue;
      switch (action) {
        case 'up':
          ring.move(-1);
          break;
        case 'down':
          ring.move(1);
          break;
        case 'left':
        case 'right': {
          const delta = action === 'left' ? -1 : 1;
          const item = ring.current();
          if (item === null || screen.adjust?.(item, delta) !== true) {
            ring.move(delta);
          }
          break;
        }
        case 'confirm':
          ring.current()?.click();
          this.options.afterConfirm?.();
          break;
        case 'back':
          screen.onBack?.();
          skipPause = this.current !== screen && this.current !== null;
          break;
        case 'pause':
          screen.onPause?.();
          break;
      }
    }
  }
}
