// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { aWorld, anEnemy } from '../../tests/support/world-builder';
import { aLevel } from '../../tests/support/level-builder';
import { setLanguage } from '../i18n';
import { Hud, hudState } from './hud';

function item(hud: Hud, name: string): HTMLElement {
  const found = hud.element.querySelector<HTMLElement>(`[data-hud="${name}"]`);
  if (!found) throw new Error(`No HUD item ${name}`);
  return found;
}

function label(hud: Hud, name: string): string | null {
  return (
    item(hud, name).querySelector('[role="img"]')?.getAttribute('aria-label') ??
    null
  );
}

function value(hud: Hud, name: string): string | null {
  return item(hud, name).querySelector('.hud-value')?.textContent ?? null;
}

describe('Hud', () => {
  beforeEach(() => {
    setLanguage('en');
  });

  it('shows base, reserve and enemies left', () => {
    const world = aWorld({
      level: aLevel({ roster: ['raider', 'raider', 'hunter'] }),
    });
    const hud = new Hud(document);
    hud.update(world);

    expect(value(hud, 'base')).toBe('3');
    expect(
      item(hud, 'base').querySelectorAll('[data-lit="true"]'),
    ).toHaveLength(3);
    expect(label(hud, 'base')).toBe('Base: 3 of 3 hit points left');
    expect(value(hud, 'reserve')).toBe('2');
    expect(
      item(hud, 'reserve').querySelectorAll('.hud-icon-tank'),
    ).toHaveLength(2);
    expect(label(hud, 'reserve')).toBe('Reserve: 2 spare tanks');
    expect(value(hud, 'enemies')).toBe('3');
    expect(label(hud, 'enemies')).toBe('Enemies left: 3');
    expect(value(hud, 'score')).toBe('0');

    // One enemy is on the field and two wait in the roster: still three left.
    world.rosterLeft = 2;
    world.tanks.push(anEnemy(9, 100, 100));
    world.base.hp = 1;
    world.reserve = 1;
    hud.update(world);
    expect(value(hud, 'enemies')).toBe('3');
    expect(value(hud, 'base')).toBe('1');
    expect(
      item(hud, 'base').querySelectorAll('[data-lit="true"]'),
    ).toHaveLength(1);
    expect(
      item(hud, 'reserve').querySelectorAll('.hud-icon-tank'),
    ).toHaveLength(1);
    expect(label(hud, 'base')).toBe('Base: 1 of 3 hit points left');
  });

  it('writes only the values that changed', () => {
    const world = aWorld();
    const hud = new Hud(document);
    hud.update(world);

    const observer = new MutationObserver(() => undefined);
    observer.observe(hud.element, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });

    hud.update(world);
    expect(observer.takeRecords()).toHaveLength(0);

    world.reserve = 1;
    hud.update(world);
    const changed = observer.takeRecords().map((record) => {
      const node = record.target;
      const element = node instanceof Element ? node : node.parentElement;
      return element?.closest('[data-hud]')?.getAttribute('data-hud');
    });
    expect(changed.length).toBeGreaterThan(0);
    expect(new Set(changed)).toEqual(new Set(['reserve']));
    observer.disconnect();
  });

  it('counts the roster and living enemies, never below zero', () => {
    const world = aWorld();
    world.base.hp = -1;
    expect(hudState(world).baseHp).toBe(0);
    expect(hudState(world).enemiesLeft).toBe(world.rosterLeft);
  });

  it('writes its texts in the chosen language', () => {
    setLanguage('es');
    const hud = new Hud(document);
    hud.update(aWorld());
    expect(label(hud, 'base')).toBe('Base: quedan 3 de 3 puntos de vida');
  });

  it('shows no player badges in a one-player game', () => {
    const hud = new Hud(document);
    hud.update(aWorld());
    expect(item(hud, 'players').hidden).toBe(true);
    expect(hudState(aWorld()).players).toEqual([]);
  });

  it('tells the two players apart by name, colour class and stripes', () => {
    const world = aWorld({ players: [{ upgrades: [] }, { upgrades: [] }] });
    const hud = new Hud(document);
    hud.update(world);
    const badges = [
      ...item(hud, 'players').querySelectorAll<HTMLElement>('.hud-badge'),
    ];
    expect(badges.map((badge) => badge.textContent)).toEqual(['P1', 'P2']);
    expect(
      badges.map((badge) => badge.classList.contains('hud-badge-2')),
    ).toEqual([false, true]);
    expect(
      badges.map((badge) => badge.querySelectorAll('.hud-stripe').length),
    ).toEqual([1, 2]);
    expect(item(hud, 'players').hidden).toBe(false);
    expect(badges[1].getAttribute('aria-label')).toBe('Player 2: in play');
  });

  it('shows a player who is out, coming back, or in play', () => {
    const world = aWorld({
      players: [{ upgrades: [] }, { upgrades: [] }],
      reserve: 0,
    });
    const hud = new Hud(document);
    hud.update(world);
    world.tanks = world.tanks.filter(
      (tank) => tank.kind !== 'player' || tank.playerIndex !== 1,
    );
    expect(hudState(world).players).toEqual(['in', 'out']);
    world.pendingRespawns.push({ playerIndex: 1, upgrades: [], readyAt: 99 });
    expect(hudState(world).players).toEqual(['in', 'respawning']);
    hud.update(world);
    const second = item(hud, 'players').querySelectorAll('.hud-badge')[1];
    expect(second.getAttribute('data-state')).toBe('respawning');
    expect(second.getAttribute('aria-label')).toBe('Player 2: coming back');
  });
});
