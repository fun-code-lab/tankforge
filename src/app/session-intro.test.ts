import { describe, expect, it } from 'vitest';
import { aLevel } from '../../tests/support/level-builder';
import { KILL_POINTS } from '../core/balance';
import type { MenuAction } from '../input/types';
import { GameSession } from './session';
import type { SessionOptions } from './session';

function setup(options: Partial<SessionOptions> = {}, level = aLevel()) {
  const frames = new Set<(elapsedMs: number) => void>();
  let menu: MenuAction[] = [];
  const ended: number[] = [];
  const confirmed: boolean[] = [];
  const session = new GameSession(
    {
      view: { show: () => undefined },
      devices: {
        poll: () => {
          const actions = menu;
          menu = [];
          return actions;
        },
        readPlayer: () => ({ move: null, fire: false }),
      },
      frames: {
        subscribe: (callback) => {
          frames.add(callback);
          return () => frames.delete(callback);
        },
      },
      focus: { onLost: () => () => undefined },
    },
    {
      level,
      players: [{ upgrades: [] }],
      seed: 1,
      reserve: 2,
      bindings: [{ keyboards: ['left'], gamepads: [] }],
      ...options,
    },
  );
  session.onIntroEnd((byFire) => {
    ended.push(session.world.stepCount);
    confirmed.push(byFire);
  });
  return {
    session,
    ended,
    confirmed,
    frame: (ms: number) => {
      for (const callback of [...frames]) callback(ms);
    },
    press: (...actions: MenuAction[]) => {
      menu.push(...actions);
    },
  };
}

describe('level intro hold', () => {
  it('does not simulate until the time is up, then runs', () => {
    const { session, frame, ended } = setup({ introMs: 1000 });
    expect(session.introActive).toBe(true);
    frame(500);
    frame(499);
    expect(session.world.stepCount).toBe(0);
    expect(session.introActive).toBe(true);
    frame(1);
    expect(session.introActive).toBe(false);
    expect(ended).toEqual([0]);
    // The frame that ends the intro runs no step; the next one does.
    expect(session.world.stepCount).toBe(0);
    frame(100);
    expect(session.world.stepCount).toBeGreaterThan(0);
    expect(ended).toHaveLength(1);
  });

  it('ends at once with a confirming press', () => {
    const { session, frame, press, ended, confirmed } = setup({
      introMs: 5000,
    });
    frame(16);
    press('confirm');
    frame(16);
    expect(session.introActive).toBe(false);
    expect(ended).toHaveLength(1);
    expect(confirmed).toEqual([true]);
    expect(session.world.stepCount).toBe(0);
  });

  it('ends with a direction press too, which is not a fire press', () => {
    const { session, frame, press, confirmed } = setup({ introMs: 5000 });
    press('left');
    frame(16);
    expect(session.introActive).toBe(false);
    expect(confirmed).toEqual([false]);
  });

  it('does not end with back or pause, only with time', () => {
    const { session, frame, press, confirmed } = setup({ introMs: 100 });
    press('back');
    frame(16);
    expect(session.introActive).toBe(true);
    frame(200);
    expect(session.introActive).toBe(false);
    expect(confirmed).toEqual([false]);
  });

  it('does not count the time spent paused', () => {
    const { session, frame, press } = setup({ introMs: 1000 });
    frame(600);
    session.pause();
    frame(5000);
    expect(session.introActive).toBe(true);
    session.resume();
    press();
    frame(16);
    // The paused time was dropped, so 400 ms are still to wait.
    expect(session.introActive).toBe(true);
    frame(400);
    expect(session.introActive).toBe(false);
  });

  it('ends when a script advances the simulation', () => {
    const { session, ended } = setup({ introMs: 5000 });
    session.advance(3);
    expect(session.introActive).toBe(false);
    expect(session.world.stepCount).toBe(3);
    expect(ended).toEqual([0]);
  });

  it('is absent without introMs', () => {
    const { session, frame, ended } = setup();
    expect(session.introActive).toBe(false);
    frame(100);
    expect(session.world.stepCount).toBeGreaterThan(0);
    expect(ended).toEqual([]);
  });

  it('waits when the session is scripted', () => {
    const { session, frame } = setup({ introMs: 100, realTime: false });
    frame(1000);
    expect(session.world.stepCount).toBe(0);
  });
});

describe('level points', () => {
  it('adds the points of every enemy the players destroy', () => {
    const level = aLevel({
      terrain: aLevel().terrain,
      playerSpawns: [
        { x: 12, y: 10 },
        { x: 12, y: 14 },
      ],
      enemySpawns: [{ x: 12, y: 0 }],
      roster: ['raider'],
    });
    const { session } = setup({}, level);
    expect(session.points).toBe(0);
    session.advance(400, [{ move: null, fire: true }]);
    expect(session.world.status).toBe('won');
    expect(session.points).toBe(KILL_POINTS.raider);
  });
});
