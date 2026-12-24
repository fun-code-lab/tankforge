// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EditorFieldView } from '../../render/editor-renderer';
import { setLanguage } from '../../i18n';
import { emptyDocument } from '../model/document';
import type { EditorDocument } from '../model/document';
import { EditorScreen } from './editor-screen';

const open: EditorScreen[] = [];
const RECT = { left: 0, top: 0, width: 1152, height: 640 };

function setup(
  extra: { play?: (doc: EditorDocument, players: 1 | 2) => void } = {},
) {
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
    ...extra,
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

  it('lists every shortcut in a help screen that blocks the editor', () => {
    const { screen, pointer, press, button } = setup();
    button('Help').click();
    expect(screen.snapshot().helping).toBe(true);
    const help = screen.element.querySelector('.editor-help-screen');
    expect(help?.hasAttribute('hidden')).toBe(false);
    expect(document.activeElement?.textContent).toBe('Close');
    const text = help?.textContent ?? '';
    for (const keys of [
      '1 2 3 4 5',
      'B',
      'P',
      'E',
      '[ ]',
      'T',
      'Ctrl+Z',
      'Ctrl+Y',
      'Ctrl+S',
      'F1',
      'Escape',
    ]) {
      expect(text).toContain(keys);
    }
    // Nothing changes underneath while it is open.
    pointer('pointerdown', 2, 2);
    pointer('pointerup', 2, 2);
    press('3');
    expect(screen.dirty).toBe(false);
    expect(screen.snapshot().tool).toBe('brick');
    press('Escape');
    expect(screen.snapshot().helping).toBe(false);
    expect(help?.hasAttribute('hidden')).toBe(true);
    press('F1');
    expect(screen.snapshot().helping).toBe(true);
    press('?');
    expect(screen.snapshot().helping).toBe(false);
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

  it('enables play only once the level is complete and checked', () => {
    vi.useFakeTimers();
    const play = vi.fn();
    const { screen, pointer, press } = setup({ play });
    const playButton = [...screen.element.querySelectorAll('button')].find(
      (candidate) => candidate.textContent === 'Play',
    );
    if (!playButton) throw new Error('no Play button');
    expect(playButton.disabled).toBe(true);
    expect(screen.snapshot().checks.map(({ code }) => code)).toEqual([
      'base',
      'player1',
      'player2',
    ]);

    press('b');
    pointer('pointerdown', 17, 17);
    pointer('pointerup', 17, 17);
    press('p');
    pointer('pointerdown', 12, 17);
    pointer('pointerup', 12, 17);
    press('p');
    pointer('pointerdown', 22, 17);
    pointer('pointerup', 22, 17);
    // Not validated yet: nothing may be played on a stale answer.
    expect(screen.snapshot().checking).toBe(true);
    expect(screen.snapshot().canPlay).toBe(false);
    expect(playButton.disabled).toBe(true);

    vi.advanceTimersByTime(250);
    expect(screen.snapshot().checks.map(({ kind }) => kind)).not.toContain(
      'todo',
    );
    expect(screen.snapshot().canPlay).toBe(true);
    expect(playButton.disabled).toBe(false);
    playButton.click();
    expect(play).toHaveBeenCalledTimes(1);

    // Erasing the name makes it unplayable again, and says why.
    const name = screen.element.querySelector<HTMLInputElement>('#editor-name');
    if (!name) throw new Error('no name field');
    name.value = '';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    vi.advanceTimersByTime(250);
    expect(playButton.disabled).toBe(true);
    expect(screen.snapshot().checks[0]).toMatchObject({
      code: 'name',
      kind: 'todo',
    });
    expect(screen.element.querySelector('#editor-why')?.textContent).not.toBe(
      '',
    );
    vi.useRealTimers();
  });

  it('edits the settings from the panel as undoable steps', () => {
    const { screen, button } = setup();
    button('Level').click();
    expect(screen.snapshot().panelOpen).toBe(true);
    const count = screen.element.querySelector<HTMLInputElement>(
      '#editor-count-hunter',
    );
    const alive =
      screen.element.querySelector<HTMLInputElement>('#editor-max-alive');
    const pace =
      screen.element.querySelector<HTMLSelectElement>('#editor-pace');
    if (!count || !alive || !pace) throw new Error('no fields');
    count.value = '4';
    count.dispatchEvent(new Event('input', { bubbles: true }));
    alive.value = '9';
    alive.dispatchEvent(new Event('input', { bubbles: true }));
    pace.value = 'fast';
    pace.dispatchEvent(new Event('change', { bubbles: true }));
    const state = screen.snapshot();
    expect(state.enemies).toEqual({
      raider: 6,
      hunter: 4,
      sniper: 0,
      runner: 0,
      rival: 0,
      butcher: 0,
    });
    expect(state.maxAlive).toBe(8);
    expect(state.spawnIntervalSteps).toBe(75);
    // A value that was clamped is shown as it was kept once the field is left.
    alive.dispatchEvent(new Event('change', { bubbles: true }));
    expect(alive.value).toBe('8');
    screen.session.undo();
    expect(screen.snapshot().spawnIntervalSteps).toBe(150);
  });

  it('marks the cell of a problem and clears the mark when it is fixed', () => {
    vi.useFakeTimers();
    const { screen, last, press, pointer, button } = setup();
    // An enemy spawn walled in by steel, with every part placed.
    press('b');
    pointer('pointerdown', 17, 17);
    pointer('pointerup', 17, 17);
    press('p');
    pointer('pointerdown', 12, 17);
    pointer('pointerup', 12, 17);
    press('p');
    pointer('pointerdown', 22, 17);
    pointer('pointerup', 22, 17);
    press('2');
    pointer('pointerdown', 0, 5);
    pointer('pointermove', 35, 5);
    pointer('pointerup', 35, 5);
    vi.advanceTimersByTime(250);
    const entry = screen
      .snapshot()
      .checks.find(({ code }) => code === 'unreachableBase');
    expect(entry?.cell).toEqual({ x: 0, y: 0 });
    button('no way to reach the base').click();
    expect(last().marks).toEqual([{ x: 0, y: 0 }]);
    expect(screen.snapshot().selected?.code).toBe('unreachableBase');
    press('z', { ctrlKey: true });
    vi.advanceTimersByTime(250);
    expect(last().marks).toEqual([]);
    expect(screen.snapshot().selected).toBeNull();
    vi.useRealTimers();
  });
});

describe('editor screen playtest', () => {
  function complete(ctx: ReturnType<typeof setup>): void {
    const { pointer, press } = ctx;
    press('b');
    pointer('pointerdown', 17, 17);
    pointer('pointerup', 17, 17);
    press('p');
    pointer('pointerdown', 12, 17);
    pointer('pointerup', 12, 17);
    press('p');
    pointer('pointerdown', 22, 17);
    pointer('pointerup', 22, 17);
  }

  it('plays with T and repeats the last number of players', () => {
    const play = vi.fn();
    const ctx = setup({ play });
    complete(ctx);
    ctx.press('t');
    expect(play).toHaveBeenLastCalledWith(expect.anything(), 1);
    ctx.button('Play with two players').click();
    expect(play).toHaveBeenLastCalledWith(expect.anything(), 2);
    ctx.press('t');
    expect(play).toHaveBeenLastCalledWith(expect.anything(), 2);
    expect(play).toHaveBeenCalledTimes(3);
  });

  it('does not play an unfinished level', () => {
    const play = vi.fn();
    const ctx = setup({ play });
    ctx.press('t');
    expect(play).not.toHaveBeenCalled();
  });

  it('ignores the keyboard and the pointer while suspended, and resumes intact', () => {
    const ctx = setup();
    const { screen, pointer, press, views } = ctx;
    pointer('pointerdown', 3, 3);
    pointer('pointerup', 3, 3);
    const before = screen.snapshot();
    screen.suspend();
    expect(screen.element.hidden).toBe(true);
    expect(views.at(-1)).toBeNull();
    press('z', { ctrlKey: true });
    press('2');
    pointer('pointerdown', 5, 5);
    pointer('pointerup', 5, 5);
    expect(screen.snapshot()).toEqual(before);
    screen.resume();
    expect(screen.element.hidden).toBe(false);
    expect(views.at(-1)).not.toBeNull();
    expect(screen.snapshot()).toEqual(before);
    expect(screen.snapshot().canUndo).toBe(true);
  });
});
