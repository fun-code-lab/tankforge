// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UpgradeId } from '../../core/upgrades/catalog';
import { setLanguage } from '../../i18n';
import type { PlayerBinding } from '../../input/devices';
import type { DeviceId } from '../../input/types';
import { buildUpgradeScreen } from './upgrade';

const left: DeviceId = { kind: 'keyboard', layout: 'left' };
const right: DeviceId = { kind: 'keyboard', layout: 'right' };
const pad1: DeviceId = { kind: 'gamepad', index: 1 };

const TWO: readonly PlayerBinding[] = [
  { keyboards: ['left'], gamepads: [0] },
  { keyboards: ['right'], gamepads: [1] },
];
const ONE: readonly PlayerBinding[] = [
  { keyboards: ['left', 'right'], gamepads: 'all' },
];

const offers: UpgradeId[][] = [
  ['ricochet', 'armor', 'shield'],
  ['tripleShot', 'engine', 'explosive'],
];

function setup(
  options: {
    bindings?: readonly PlayerBinding[];
    offers?: UpgradeId[][];
    lockMs?: number;
  } = {},
) {
  setLanguage('en');
  const onChoose = vi.fn();
  const given = options.offers ?? offers;
  const view = buildUpgradeScreen(document, {
    level: 0,
    score: 900,
    offers: given,
    owned: given.map(() => ['armor']),
    bindings: options.bindings ?? TWO,
    lockMs: options.lockMs,
    onChoose,
  });
  document.body.replaceChildren(view.screen.element);
  return { view, onChoose };
}

afterEach(() => {
  setLanguage('en');
});

describe('upgrade screen', () => {
  it('each player chooses with their own device', () => {
    const { view, onChoose } = setup();

    // The left keyboard moves only the first player's selection.
    view.move({ device: left, direction: 'right' });
    expect(view.cursors).toEqual([1, 0]);
    // The right keyboard and the second gamepad move only the second's.
    view.move({ device: right, direction: 'right' });
    view.move({ device: pad1, direction: 'right' });
    expect(view.cursors).toEqual([1, 2]);
    // A gamepad nobody uses moves no one.
    view.move({ device: { kind: 'gamepad', index: 5 }, direction: 'left' });
    expect(view.cursors).toEqual([1, 2]);

    // Fire on the right keyboard confirms the second player's card only.
    view.press({ device: right, action: 'fire' });
    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(onChoose).toHaveBeenLastCalledWith(1, 'explosive');
    expect(view.picks).toEqual([null, 'explosive']);

    view.press({ device: left, action: 'fire' });
    expect(onChoose).toHaveBeenLastCalledWith(0, 'armor');
    expect(view.picks).toEqual(['armor', 'explosive']);

    // The selected card of each half is the one named by the listbox.
    const lists = document.querySelectorAll('[role="listbox"]');
    expect(lists).toHaveLength(2);
    for (const [player, list] of [...lists].entries()) {
      const active = list.getAttribute('aria-activedescendant');
      const card = document.getElementById(active ?? '');
      expect(card?.getAttribute('aria-selected')).toBe('true');
      expect(card?.dataset.upgrade).toBe(view.picks[player]);
    }
  });

  it('waits for both confirmations', () => {
    const { view, onChoose } = setup();
    expect(view.complete).toBe(false);

    view.press({ device: left, action: 'fire' });
    expect(onChoose).toHaveBeenCalledWith(0, 'ricochet');
    expect(view.complete).toBe(false);
    // Text says who the game waits for.
    const status = [...document.querySelectorAll('[role="status"]')].map(
      (element) => element.textContent,
    );
    expect(status[0]).toBe('Player 1 chose Ricochet. Waiting for player 2.');

    // The first player cannot change their mind or choose twice.
    view.move({ device: left, direction: 'right' });
    view.press({ device: left, action: 'fire' });
    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(view.cursors[0]).toBe(0);
    expect(view.complete).toBe(false);

    view.press({ device: right, action: 'fire' });
    expect(view.complete).toBe(true);
    expect(onChoose).toHaveBeenCalledTimes(2);
    expect(document.querySelectorAll('[data-chosen="true"]')).toHaveLength(2);
  });

  it('shows name, effect and the current stack on every card', () => {
    const { view } = setup();
    const card = document.querySelector('[data-upgrade="armor"]');
    expect(card?.textContent).toContain('Armor');
    expect(card?.textContent).toContain('One more hit point.');
    // The player already owns one armor, out of two.
    expect(card?.textContent).toContain('Stack: 1 of 2');
    expect(
      document.querySelector('[data-upgrade="ricochet"]')?.textContent,
    ).toContain('Stack: 0 of 2');
    expect(document.querySelectorAll('.upgrade-card')).toHaveLength(6);
    // The selection is also written as text, not only drawn.
    expect(
      document.querySelector('[data-selected="true"] .upgrade-mark')
        ?.textContent,
    ).toBe('Selected');
    view.press({ device: left, action: 'fire' });
    expect(
      document.querySelector('[data-chosen="true"] .upgrade-mark')?.textContent,
    ).toBe('Chosen');
  });

  it('lets one player use every device and wraps the selection', () => {
    const { view, onChoose } = setup({
      bindings: ONE,
      offers: [['ricochet', 'armor', 'shield']],
    });
    view.move({ device: left, direction: 'left' });
    expect(view.cursors).toEqual([2]);
    view.move({ device: pad1, direction: 'down' });
    expect(view.cursors).toEqual([0]);
    view.move({ device: right, direction: 'right' });
    view.press({ device: pad1, action: 'fire' });
    expect(onChoose).toHaveBeenCalledWith(0, 'armor');
    expect(view.complete).toBe(true);
    expect(document.querySelector('.upgrade-half h2')?.textContent).toBe(
      'Choose an upgrade',
    );
  });

  it('ignores fire presses while locked, back presses and unknown devices', () => {
    const { view, onChoose } = setup({ lockMs: 400 });
    view.press({ device: left, action: 'fire' });
    expect(onChoose).not.toHaveBeenCalled();
    view.tick(399);
    expect(view.ready).toBe(false);
    view.tick(1);
    expect(view.ready).toBe(true);
    view.press({ device: left, action: 'back' });
    view.press({ device: null, action: 'back' });
    view.press({ device: { kind: 'gamepad', index: 7 }, action: 'fire' });
    expect(onChoose).not.toHaveBeenCalled();
    view.press({ device: left, action: 'fire' });
    expect(onChoose).toHaveBeenCalledTimes(1);
  });

  it('accepts a mouse click on any card of either half', () => {
    const { view, onChoose } = setup();
    document.querySelector<HTMLElement>('[data-upgrade="engine"]')?.click();
    expect(onChoose).toHaveBeenCalledWith(1, 'engine');
    document.querySelector<HTMLElement>('[data-upgrade="shield"]')?.click();
    expect(onChoose).toHaveBeenCalledWith(0, 'shield');
    expect(view.complete).toBe(true);
  });

  it('does not wait for a player with nothing left to offer', () => {
    const { view, onChoose } = setup({
      offers: [['armor', 'engine', 'shield'], []],
    });
    expect(view.complete).toBe(false);
    view.move({ device: right, direction: 'right' });
    view.press({ device: right, action: 'fire' });
    expect(onChoose).not.toHaveBeenCalled();
    view.press({ device: left, action: 'fire' });
    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(view.complete).toBe(true);
    expect(
      document.querySelector('.upgrade-half-2 .upgrade-status')?.textContent,
    ).toBe('Nothing left to upgrade.');
  });

  it('writes its texts in Spanish when the language is Spanish', () => {
    setLanguage('es');
    const view = buildUpgradeScreen(document, {
      level: 2,
      score: 10,
      offers: [['ricochet', 'armor', 'shield']],
      owned: [[]],
      bindings: ONE,
      onChoose: () => undefined,
    });
    document.body.replaceChildren(view.screen.element);
    expect(document.querySelector('h1')?.textContent).toBe('Nivel 3 superado');
    expect(
      document.querySelector('[data-upgrade="ricochet"]')?.textContent,
    ).toContain('Rebote');
  });
});
