import { describe, expect, it } from 'vitest';
import { KeyboardInput } from './keyboard';
import type { KeyEventLike } from './keyboard';

function setup(playing = true) {
  const handlers = new Map<string, (e: KeyEventLike) => void>();
  const blur: (() => void)[] = [];
  const kb = new KeyboardInput(
    {
      addEventListener: (t, f) => void handlers.set(t, f),
      removeEventListener: (t) => void handlers.delete(t),
    },
    {
      isPlaying: () => playing,
      blurTarget: {
        addEventListener: (_t, f) => void blur.push(f),
        removeEventListener: () => undefined,
      },
    },
  );
  const prevented: string[] = [];
  const ev = (code: string, target?: unknown): KeyEventLike => ({
    code,
    target,
    preventDefault: () => void prevented.push(code),
  });
  return {
    kb,
    prevented,
    down: (c: string, target?: unknown) => {
      handlers.get('keydown')?.(ev(c, target));
    },
    up: (c: string) => {
      handlers.get('keyup')?.(ev(c));
    },
    blur: () => {
      blur.forEach((f) => {
        f();
      });
    },
  };
}

describe('keyboard', () => {
  it('gives priority to the last pressed direction', () => {
    const t = setup();
    t.down('KeyW');
    t.down('KeyD');
    expect(t.kb.read('left').move).toBe('right');
  });

  it('returns to the previous direction on release', () => {
    const t = setup();
    t.down('KeyW');
    t.down('KeyD');
    t.up('KeyD');
    expect(t.kb.read('left').move).toBe('up');
    t.up('KeyW');
    expect(t.kb.read('left').move).toBeNull();
  });

  it('keeps a tap shorter than one step', () => {
    const t = setup();
    t.down('ArrowLeft');
    t.down('Enter');
    t.up('ArrowLeft');
    t.up('Enter');
    expect(t.kb.read('right')).toEqual({ move: 'left', fire: true });
    expect(t.kb.read('right')).toEqual({ move: null, fire: false });
  });

  it('releases everything on blur', () => {
    const t = setup();
    t.down('KeyS');
    t.down('Space');
    t.kb.read('left');
    t.blur();
    expect(t.kb.read('left')).toEqual({ move: null, fire: false });
  });

  it('reads both layouts at the same time', () => {
    const t = setup();
    t.down('KeyA');
    t.down('ArrowDown');
    t.down('Enter');
    expect(t.kb.read('left')).toEqual({ move: 'left', fire: false });
    expect(t.kb.read('right')).toEqual({ move: 'down', fire: true });
  });

  it('never intercepts typing in an input and only claims keys while playing', () => {
    const t = setup();
    t.down('KeyW', { tagName: 'INPUT' });
    t.down('Space', { isContentEditable: true });
    expect(t.prevented).toEqual([]);
    expect(t.kb.read('left').move).toBeNull();
    t.down('KeyW');
    t.down('KeyP');
    expect(t.prevented).toEqual(['KeyW']);
    const menu = setup(false);
    menu.down('Enter');
    expect(menu.prevented).toEqual([]);
  });
});
