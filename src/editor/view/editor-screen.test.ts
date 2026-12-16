// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EditorFieldView } from '../../render/editor-renderer';
import { setLanguage } from '../../i18n';
import { emptyDocument } from '../model/document';
import { EditorScreen } from './editor-screen';

const open: EditorScreen[] = [];
const RECT = { left: 0, top: 0, width: 1152, height: 640 };

function setup() {
  setLanguage('en');
  document.body.replaceChildren();
  const canvas = document.createElement('canvas');
  canvas.getBoundingClientRect = () => ({ ...RECT }) as DOMRect;
  canvas.setPointerCapture = vi.fn();
  document.body.append(canvas);
  const views: (EditorFieldView | null)[] = [];
  const exit = vi.fn();
  const resetInput = vi.fn();
  const screen = new EditorScreen({
    doc: document,
    field: {
      canvas,
      showEditor: (view) => {
        views.push(view);
      },
    },
    document: emptyDocument('Test'),
    exit,
    resetInput,
  });
  open.push(screen);
  document.body.append(screen.element);
  const pointer = (
    type: string,
    cx: number,
    cy: number,
    button = 0,
    id = 1,
  ): void => {
    canvas.dispatchEvent(
      new PointerEvent(type, {
        clientX: cx * 32 + 16,
        clientY: cy * 32 + 16,
        button,
        pointerId: id,
        bubbles: true,
        cancelable: true,
      }),
    );
  };
  const press = (
    name: string,
    init: KeyboardEventInit = {},
    target: EventTarget = document.body,
  ): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', {
      key: name,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    target.dispatchEvent(event);
    return event;
  };
  const last = (): EditorFieldView => {
    const view = views.at(-1);
    if (!view) throw new Error('nothing drawn');
    return view;
  };
  const button = (name: string): HTMLButtonElement => {
    const found = [...screen.element.querySelectorAll('button')].find(
      (candidate) => candidate.textContent.includes(name),
    );
    if (!found) throw new Error(`no button ${name}`);
    return found;
  };
  return {
    screen,
    canvas,
    views,
    exit,
    resetInput,
    pointer,
    press,
    last,
    button,
  };
}

afterEach(() => {
  for (const screen of open.splice(0)) screen.dispose();
  document.body.replaceChildren();
});

describe('editor screen', () => {
  it('paints with the left button and erases with the right one', () => {
    const { screen, pointer, last } = setup();
    pointer('pointerdown', 3, 3);
    pointer('pointermove', 8, 3);
    pointer('pointerup', 8, 3);
    expect(screen.snapshot().terrain[3].slice(2, 10)).toBe('.BBBBBB.');
    expect(last().terrain[3]).toBe(screen.snapshot().terrain[3]);
    expect(screen.snapshot().canUndo).toBe(true);

    pointer('pointerdown', 4, 3, 2);
    pointer('pointermove', 5, 3, 2);
    pointer('pointerup', 5, 3, 2);
    expect(screen.snapshot().terrain[3].slice(2, 10)).toBe('.B..BBB.');
    // The tool is back to what it was before the right button.
    expect(screen.snapshot().tool).toBe('brick');

    screen.session.undo();
    expect(screen.snapshot().terrain[3].slice(2, 10)).toBe('.BBBBBB.');
  });

  it('ignores other buttons and a second pointer during a stroke', () => {
    const { screen, pointer } = setup();
    pointer('pointerdown', 3, 3, 1);
    expect(screen.snapshot().canUndo).toBe(false);
    pointer('pointerdown', 3, 3, 0, 1);
    pointer('pointerdown', 10, 10, 0, 2);
    pointer('pointermove', 12, 3, 0, 2);
    pointer('pointerup', 12, 3, 0, 2);
    pointer('pointerup', 3, 3, 0, 1);
    const rows = screen.snapshot().terrain;
    expect(rows[3][3]).toBe('B');
    expect(rows[10][10]).toBe('.');
    expect(rows[3][12]).toBe('.');
  });

  it('shows a preview under the pointer that follows the brush', () => {
    const { pointer, press, last } = setup();
    pointer('pointermove', 5, 6);
    expect(last().cursor).toEqual({
      cell: { x: 5, y: 6 },
      size: 1,
      texture: 'terrain.brick',
    });
    press(']');
    expect(last().cursor?.size).toBe(2);
    press('b');
    pointer('pointermove', 35, 19);
    // A placement is shown where it would land: clamped inside the field.
    expect(last().cursor).toEqual({
      cell: { x: 34, y: 18 },
      size: 2,
      texture: 'base.hp3',
    });
    pointer('pointerleave', 0, 0);
    expect(last().cursor).toBeNull();
  });

  it('picks tools and the brush with the keyboard', () => {
    const { screen, press, button } = setup();
    press('2');
    expect(screen.snapshot().tool).toBe('steel');
    expect(button('Steel').getAttribute('aria-pressed')).toBe('true');
    press('B');
    expect(screen.snapshot().tool).toBe('base');
    press('p');
    expect(screen.snapshot().tool).toBe('player1');
    press('p');
    expect(screen.snapshot().tool).toBe('player2');
    press('p');
    expect(screen.snapshot().tool).toBe('player1');
    press('e');
    expect(screen.snapshot().tool).toBe('enemy');
    press(']');
    expect(screen.snapshot().brush).toBe(2);
    press('[');
    expect(screen.snapshot().brush).toBe(1);
  });

  it('does not act on shortcuts while a name is being typed', () => {
    const { screen, press } = setup();
    const input = document.createElement('input');
    document.body.append(input);
    const typed = press('3', {}, input);
    expect(typed.defaultPrevented).toBe(false);
    press('b', {}, input);
    press('z', { ctrlKey: true }, input);
    press('Escape', {}, input);
    expect(screen.snapshot().tool).toBe('brick');
    expect(screen.snapshot().confirming).toBe(false);
    const outside = press('3');
    expect(outside.defaultPrevented).toBe(true);
    expect(screen.snapshot().tool).toBe('water');
  });

  it('undoes and redoes with Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z', () => {
    const { screen, pointer, press, button } = setup();
    pointer('pointerdown', 5, 5);
    pointer('pointerup', 5, 5);
    expect(button('Undo').disabled).toBe(false);
    expect(button('Redo').disabled).toBe(true);
    press('z', { ctrlKey: true });
    expect(screen.snapshot().terrain[5][5]).toBe('.');
    expect(button('Redo').disabled).toBe(false);
    press('y', { ctrlKey: true });
    expect(screen.snapshot().terrain[5][5]).toBe('B');
    press('Z', { ctrlKey: true, shiftKey: true });
    // Nothing left to undo is not an error, and redo again does nothing.
    expect(screen.snapshot().terrain[5][5]).toBe('B');
    press('z', { ctrlKey: true });
    press('Z', { ctrlKey: true, shiftKey: true });
    expect(screen.snapshot().terrain[5][5]).toBe('B');
  });

  it('places the base and a spawn with their tools', () => {
    const { screen, pointer, press } = setup();
    press('b');
    pointer('pointerdown', 10, 10);
    pointer('pointerup', 10, 10);
    press('p');
    pointer('pointerdown', 14, 18);
    pointer('pointerup', 14, 18);
    press('e');
    pointer('pointerdown', 20, 2);
    pointer('pointerup', 20, 2);
    const state = screen.snapshot();
    expect(state.base).toEqual({ x: 10, y: 10 });
    expect(state.playerSpawns[0]).toEqual({ x: 14, y: 18 });
    expect(state.enemySpawns).toContainEqual({ x: 20, y: 2 });
  });

  it('leaves at once when there is nothing to lose', () => {
    const { screen, exit, press } = setup();
    expect(screen.dirty).toBe(false);
    press('Escape');
    expect(exit).toHaveBeenCalledTimes(1);
    expect(screen.snapshot().confirming).toBe(false);
  });

  it('asks before leaving with changes and keeps them if told to', () => {
    const { screen, exit, pointer, press, button } = setup();
    pointer('pointerdown', 2, 2);
    pointer('pointerup', 2, 2);
    expect(screen.dirty).toBe(true);
    button('Exit').click();
    expect(exit).not.toHaveBeenCalled();
    expect(screen.snapshot().confirming).toBe(true);
    const dialog = screen.element.querySelector('[role="dialog"]');
    expect(dialog?.hasAttribute('hidden')).toBe(false);
    expect(document.activeElement?.textContent).toBe('Keep editing');
    // Painting and shortcuts wait for the answer.
    pointer('pointerdown', 6, 6);
    pointer('pointerup', 6, 6);
    press('3');
    expect(screen.snapshot().tool).toBe('brick');
    expect(screen.snapshot().terrain[6][6]).toBe('.');

    press('Escape');
    expect(screen.snapshot().confirming).toBe(false);
    expect(dialog?.hasAttribute('hidden')).toBe(true);
    expect(exit).not.toHaveBeenCalled();

    press('Escape');
    button('Leave and lose').click();
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it('does not ask again once the changes are undone or saved', () => {
    const { screen, exit, pointer, press } = setup();
    pointer('pointerdown', 2, 2);
    pointer('pointerup', 2, 2);
    press('z', { ctrlKey: true });
    expect(screen.dirty).toBe(false);
    pointer('pointerdown', 2, 2);
    pointer('pointerup', 2, 2);
    expect(screen.dirty).toBe(true);
    screen.markSaved();
    expect(screen.dirty).toBe(false);
    screen.requestExit();
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it('asks the browser before the page goes away while there are changes', () => {
    const { screen, pointer } = setup();
    const quiet = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(quiet);
    expect(quiet.defaultPrevented).toBe(false);
    pointer('pointerdown', 2, 2);
    pointer('pointerup', 2, 2);
    const loud = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(loud);
    expect(loud.defaultPrevented).toBe(true);
    screen.dispose();
    const after = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });

  it('clears the terrain and announces changes politely', () => {
    const { screen, pointer, press, button } = setup();
    pointer('pointerdown', 2, 2);
    pointer('pointerup', 2, 2);
    button('Clear terrain').click();
    expect(screen.snapshot().terrain.every((row) => !/[^.]/.test(row))).toBe(
      true,
    );
    const status = screen.element.querySelector('[role="status"]');
    expect(status?.getAttribute('aria-live')).toBe('polite');
    expect(status?.textContent).toBe('Terrain cleared');
    press('4');
    expect(status?.textContent).toBe('Tool: Forest');
  });

  it('stops drawing and listening when it is closed', () => {
    const { screen, views, canvas, resetInput, pointer } = setup();
    screen.dispose();
    screen.dispose();
    expect(views.at(-1)).toBeNull();
    expect(screen.element.isConnected).toBe(false);
    expect(resetInput).toHaveBeenCalled();
    pointer('pointerdown', 2, 2);
    expect(canvas.isConnected).toBe(true);
    expect(screen.snapshot().canUndo).toBe(false);
  });
});
