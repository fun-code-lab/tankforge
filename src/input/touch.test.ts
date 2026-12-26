import { describe, expect, it } from 'vitest';
import { TouchInput } from './touch';

describe('touch input', () => {
  it('moves and fires at once, with one finger on each control', () => {
    const touch = new TouchInput();
    touch.padDown(1, 'up');
    touch.fireDown(2);
    expect(touch.read()).toEqual({ move: 'up', fire: true });
    expect(touch.read()).toEqual({ move: 'up', fire: true });
    touch.release(1);
    expect(touch.read()).toEqual({ move: null, fire: true });
    touch.release(2);
    expect(touch.read()).toEqual({ move: null, fire: false });
  });

  it('follows a finger that slides from one direction to another', () => {
    const touch = new TouchInput();
    touch.padDown(1, null);
    touch.steer(1, 'left');
    touch.steer(1, 'left');
    touch.steer(1, 'down');
    expect(touch.direction).toBe('down');
    expect(touch.drainPresses()).toEqual(['left', 'down']);
    // A finger that did not land on the pad does not steer.
    touch.steer(9, 'up');
    expect(touch.direction).toBe('down');
  });

  it('keeps a tap shorter than a frame until it is read', () => {
    const touch = new TouchInput();
    touch.padDown(1, 'right');
    touch.release(1);
    touch.fireDown(2);
    touch.release(2);
    expect(touch.read()).toEqual({ move: 'right', fire: true });
    expect(touch.read()).toEqual({ move: null, fire: false });
  });

  it('reports fire and pause as menu presses, once', () => {
    const touch = new TouchInput();
    touch.fireDown(1);
    touch.pause();
    expect(touch.drainPresses()).toEqual(['confirm', 'pause']);
    expect(touch.drainPresses()).toEqual([]);
  });

  it('ignores a finger still down after releaseAll until it lands again', () => {
    const touch = new TouchInput();
    touch.padDown(1, 'up');
    touch.fireDown(2);
    touch.releaseAll();
    touch.steer(1, 'left');
    expect(touch.read()).toEqual({ move: null, fire: false });
    expect(touch.drainPresses()).toEqual([]);
    touch.padDown(1, 'left');
    expect(touch.read()).toEqual({ move: 'left', fire: false });
  });
});
