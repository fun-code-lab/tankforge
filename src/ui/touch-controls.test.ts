// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { setLanguage } from '../i18n';
import { TouchInput } from '../input/touch';
import { buildTouchControls, directionAt } from './touch-controls';

function send(
  target: Element,
  type: string,
  pointerId: number,
  clientX = 0,
  clientY = 0,
): void {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX,
    clientY,
  });
  Object.defineProperty(event, 'pointerId', { value: pointerId });
  target.dispatchEvent(event);
}

/** Controls with a pad of 100 px whose middle is at (50, 50). */
function setup() {
  setLanguage('en');
  const touch = new TouchInput();
  const controls = buildTouchControls(document, touch);
  const part = (selector: string): HTMLElement => {
    const found = controls.element.querySelector<HTMLElement>(selector);
    if (!found) throw new Error(`No ${selector}`);
    return found;
  };
  const pad = part('.touch-pad');
  pad.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100);
  return { touch, controls, part, pad, zone: part('.touch-zone') };
}

describe('touch controls', () => {
  it('points along the axis the finger is furthest on', () => {
    expect(directionAt(0, -30, 50)).toBe('up');
    expect(directionAt(5, 40, 50)).toBe('down');
    expect(directionAt(-20, 10, 50)).toBe('left');
    expect(directionAt(60, -59, 50)).toBe('right');
    expect(directionAt(3, -3, 50)).toBeNull();
  });

  it('moves, slides, fires and pauses', () => {
    const { touch, part, pad, zone } = setup();
    send(zone, 'pointerdown', 1, 50, 5);
    expect(pad.dataset.direction).toBe('up');
    send(zone, 'pointermove', 1, 95, 50);
    expect(pad.dataset.direction).toBe('right');
    send(part('.touch-fire'), 'pointerdown', 2);
    expect(touch.read()).toEqual({ move: 'right', fire: true });
    send(zone, 'pointerup', 1);
    send(part('.touch-fire'), 'pointercancel', 2);
    expect(pad.dataset.direction).toBe('');
    expect(touch.read()).toEqual({ move: null, fire: false });
    touch.drainPresses();
    send(part('.touch-pause'), 'pointerdown', 3);
    expect(touch.drainPresses()).toEqual(['pause']);
  });

  it('lets go of everything when it is hidden', () => {
    const { touch, controls, zone } = setup();
    expect(controls.element.hidden).toBe(true);
    controls.setActive(true);
    send(zone, 'pointerdown', 1, 50, 95);
    controls.setActive(false);
    expect(controls.element.hidden).toBe(true);
    expect(touch.read()).toEqual({ move: null, fire: false });
  });

  it('names its controls in the current language', () => {
    const { controls, part } = setup();
    expect(part('.touch-fire').getAttribute('aria-label')).toBe('Fire');
    setLanguage('es');
    controls.update();
    expect(part('.touch-fire').getAttribute('aria-label')).toBe('Disparar');
    setLanguage('en');
  });
});
