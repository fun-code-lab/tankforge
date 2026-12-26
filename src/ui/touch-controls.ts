import type { Direction } from '../core/geometry';
import { t } from '../i18n';
import type { TouchInput } from '../input/touch';

/** A finger this close to the middle of the pad points nowhere. */
export const PAD_DEAD_ZONE = 0.15;

/**
 * The direction of a finger at (dx, dy) from the middle of a pad whose half
 * side is `half`: the axis it is furthest along.
 */
export function directionAt(
  dx: number,
  dy: number,
  half: number,
): Direction | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < half * PAD_DEAD_ZONE) return null;
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'left' : 'right';
  return dy < 0 ? 'up' : 'down';
}

export interface TouchControls {
  readonly element: HTMLElement;
  /** Shown while a game runs; hiding them lets go of everything. */
  setActive(active: boolean): void;
  /** Reads the labels again, after a language change. */
  update(): void;
}

/**
 * The direction pad on the left of the field, the fire and pause buttons on its
 * right. A finger counts anywhere in the left column, measured from the pad.
 */
export function buildTouchControls(
  doc: Document,
  touch: TouchInput,
): TouchControls {
  const make = (tag: string, className: string): HTMLElement => {
    const node = doc.createElement(tag);
    node.className = className;
    return node;
  };
  const element = make('div', 'touch-controls');
  element.hidden = true;
  const zone = make('div', 'touch-zone');
  zone.setAttribute('role', 'group');
  const pad = make('div', 'touch-pad');
  for (const direction of ['up', 'left', 'right', 'down'] as const) {
    pad.append(make('span', `touch-arrow touch-arrow-${direction}`));
  }
  zone.append(pad);
  const fire = make('button', 'touch-fire') as HTMLButtonElement;
  const pause = make('button', 'touch-pause') as HTMLButtonElement;
  fire.type = 'button';
  pause.type = 'button';
  element.append(zone, fire, pause);

  const show = (): void => {
    pad.dataset.direction = touch.direction ?? '';
  };
  const pointed = (event: PointerEvent): Direction | null => {
    const box = pad.getBoundingClientRect();
    return directionAt(
      event.clientX - (box.left + box.width / 2),
      event.clientY - (box.top + box.height / 2),
      box.width / 2,
    );
  };
  const press = (target: HTMLElement, down: (event: PointerEvent) => void) => {
    target.addEventListener('pointerdown', (event) => {
      // No focus, text selection or emulated mouse press from a control.
      event.preventDefault();
      // The finger stays with its control even if it slides off it. A test
      // page has no pointer capture.
      if (typeof target.setPointerCapture === 'function')
        target.setPointerCapture(event.pointerId);
      down(event);
      show();
    });
    for (const type of [
      'pointerup',
      'pointercancel',
      'lostpointercapture',
    ] as const) {
      target.addEventListener(type, (event) => {
        touch.release(event.pointerId);
        show();
      });
    }
  };
  press(zone, (event) => {
    touch.padDown(event.pointerId, pointed(event));
  });
  zone.addEventListener('pointermove', (event) => {
    touch.steer(event.pointerId, pointed(event));
    show();
  });
  press(fire, (event) => {
    touch.fireDown(event.pointerId);
  });
  press(pause, () => {
    touch.pause();
  });
  // A long press would otherwise open the browser's menu.
  element.addEventListener('contextmenu', (event) => {
    event.preventDefault();
  });

  const update = (): void => {
    zone.setAttribute('aria-label', t('touch.move'));
    fire.setAttribute('aria-label', t('touch.fire'));
    pause.setAttribute('aria-label', t('touch.pause'));
  };
  update();
  return {
    element,
    update,
    setActive: (active) => {
      if (element.hidden !== active) return;
      element.hidden = !active;
      if (!active) touch.releaseAll();
      show();
    },
  };
}
