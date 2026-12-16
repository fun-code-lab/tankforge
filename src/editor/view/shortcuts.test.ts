import { describe, expect, it } from 'vitest';
import { commandForKey } from './shortcuts';
import type { KeyLike } from './shortcuts';

function key(name: string, modifiers: Partial<KeyLike> = {}): KeyLike {
  return {
    key: name,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    ...modifiers,
  };
}

describe('editor shortcuts', () => {
  it('saves with Ctrl+S or Cmd+S, and a bare S does nothing', () => {
    expect(commandForKey(key('s', { ctrlKey: true }))).toEqual({
      type: 'save',
    });
    expect(commandForKey(key('S', { metaKey: true }))).toEqual({
      type: 'save',
    });
    expect(commandForKey(key('s'))).toBeNull();
  });

  it('opens the help with F1 or ?', () => {
    expect(commandForKey(key('F1'))).toEqual({ type: 'help' });
    expect(commandForKey(key('?', { shiftKey: true }))).toEqual({
      type: 'help',
    });
    expect(commandForKey(key('?', { ctrlKey: true }))).toEqual({
      type: 'help',
    });
  });

  it('picks the five terrains with 1 to 5', () => {
    expect(
      ['1', '2', '3', '4', '5'].map((name) => commandForKey(key(name))),
    ).toEqual([
      { type: 'tool', tool: 'brick' },
      { type: 'tool', tool: 'steel' },
      { type: 'tool', tool: 'water' },
      { type: 'tool', tool: 'forest' },
      { type: 'tool', tool: 'erase' },
    ]);
  });

  it('picks the placements with B, P and E, in either case', () => {
    expect(commandForKey(key('b'))).toEqual({ type: 'tool', tool: 'base' });
    expect(commandForKey(key('B', { shiftKey: true }))).toEqual({
      type: 'tool',
      tool: 'base',
    });
    expect(commandForKey(key('p'))).toEqual({ type: 'player' });
    expect(commandForKey(key('e'))).toEqual({ type: 'tool', tool: 'enemy' });
  });

  it('plays the level with T', () => {
    expect(commandForKey(key('t'))).toEqual({ type: 'play' });
    expect(commandForKey(key('T', { shiftKey: true }))).toEqual({
      type: 'play',
    });
    expect(commandForKey(key('t', { ctrlKey: true }))).toBeNull();
  });

  it('sets the brush with [ and ], also with AltGr', () => {
    expect(commandForKey(key('['))).toEqual({ type: 'brush', brush: 1 });
    expect(commandForKey(key(']'))).toEqual({ type: 'brush', brush: 2 });
    const altGr = { ctrlKey: true, altKey: true };
    expect(commandForKey(key('[', altGr))).toEqual({ type: 'brush', brush: 1 });
    expect(commandForKey(key('[', { ctrlKey: true }))).toBeNull();
    expect(commandForKey(key(']', { metaKey: true }))).toBeNull();
  });

  it('undoes with Ctrl+Z and redoes with Ctrl+Y or Ctrl+Shift+Z', () => {
    expect(commandForKey(key('z', { ctrlKey: true }))).toEqual({
      type: 'undo',
    });
    expect(commandForKey(key('y', { ctrlKey: true }))).toEqual({
      type: 'redo',
    });
    expect(commandForKey(key('Z', { ctrlKey: true, shiftKey: true }))).toEqual({
      type: 'redo',
    });
    // Command on a Mac.
    expect(commandForKey(key('z', { metaKey: true }))).toEqual({
      type: 'undo',
    });
  });

  it('leaves other combinations to the browser', () => {
    expect(commandForKey(key('1', { ctrlKey: true }))).toBeNull();
    expect(commandForKey(key('b', { altKey: true }))).toBeNull();
    expect(commandForKey(key('r', { ctrlKey: true }))).toBeNull();
    expect(commandForKey(key('x'))).toBeNull();
    expect(commandForKey(key('Tab'))).toBeNull();
    expect(commandForKey(key('Escape'))).toEqual({ type: 'exit' });
  });
});
