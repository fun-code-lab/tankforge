import { describe, expect, it } from 'vitest';
import { aLevel } from '../../tests/support/level-builder';
import { STEPS_PER_SECOND } from '../core/fixed-step';
import type { PlayerInput, World } from '../core/sim/world';
import type { SimEvent } from '../core/sim/events';
import type { MenuAction } from '../input/types';
import { GameSession } from './session';
import type { SessionOptions, SessionState } from './session';

const STEP_MS = 1000 / STEPS_PER_SECOND;
const IDLE: PlayerInput = { move: null, fire: false };

function setup(options: Partial<SessionOptions> = {}) {
  const frameCallbacks = new Set<(elapsedMs: number) => void>();
  const focusCallbacks = new Set<() => void>();
  const shown: { world: World; alpha: number }[] = [];
  let menuQueue: MenuAction[] = [];
  let input: PlayerInput = IDLE;
  const session = new GameSession(
    {
      view: { show: (world, alpha) => shown.push({ world, alpha }) },
      devices: {
        poll: () => {
          const actions = menuQueue;
          menuQueue = [];
          return actions;
        },
        readPlayer: () => input,
      },
      frames: {
        subscribe: (callback) => {
          frameCallbacks.add(callback);
          return () => frameCallbacks.delete(callback);
        },
      },
      focus: {
        onLost: (callback) => {
          focusCallbacks.add(callback);
          return () => focusCallbacks.delete(callback);
        },
      },
    },
    {
      level: aLevel(),
      players: [{ upgrades: [] }],
      seed: 1,
      reserve: 2,
      bindings: [{ keyboards: ['left'], gamepads: [] }],
      ...options,
    },
  );
  return {
    session,
    shown,
    frame: (ms: number) => {
      for (const callback of [...frameCallbacks]) callback(ms);
    },
    blur: () => {
      for (const callback of [...focusCallbacks]) callback();
    },
    press: (...actions: MenuAction[]) => {
      menuQueue.push(...actions);
    },
    hold: (next: PlayerInput) => {
      input = next;
    },
    subscribers: () => frameCallbacks.size + focusCallbacks.size,
  };
}

describe('GameSession', () => {
  it('pauses on blur and does not simulate the paused time', () => {
    const { session, frame, blur } = setup();
    const states: SessionState[] = [];
    session.onState((state) => states.push(state));

    frame(STEP_MS * 3);
    expect(session.world.stepCount).toBe(3);

    blur();
    expect(session.state).toBe('paused');
    frame(5000);
    frame(5000);
    expect(session.world.stepCount).toBe(3);

    // The first frame after a long hidden spell carries all the time away.
    session.resume();
    expect(session.state).toBe('running');
    frame(5000);
    expect(session.world.stepCount).toBe(3);
    frame(STEP_MS * 2);
    expect(session.world.stepCount).toBe(5);
    expect(states).toEqual(['paused', 'running']);
  });

  it('pauses when the pause key is pressed and forwards menu presses while paused', () => {
    const { session, frame, press } = setup();
    const menu: MenuAction[][] = [];
    session.onMenu((actions) => menu.push([...actions]));

    press('back', 'pause');
    frame(STEP_MS);
    expect(session.state).toBe('paused');
    expect(menu).toEqual([]);

    press('down');
    frame(STEP_MS);
    expect(menu).toEqual([['down']]);
    expect(session.world.stepCount).toBe(0);
  });

  it('delivers every event once to every listener', () => {
    const { session } = setup();
    const first: SimEvent[] = [];
    const second: SimEvent[] = [];
    session.onEvents((events) => first.push(...events));
    session.onEvents((events) => second.push(...events));

    // Hold fire: the player shoots at once, and later the spawn is announced.
    session.advance(200, [{ move: null, fire: true }]);

    const types = first.map((event) => event.type);
    expect(types).toContain('tankFired');
    expect(types).toContain('spawnAnnounced');
    expect(second).toEqual(first);
    expect(types.filter((type) => type === 'spawnAnnounced')).toHaveLength(1);
  });

  it('ends once and stops stepping', () => {
    const { session, frame, shown } = setup({
      level: aLevel({ base: { x: 30, y: 9 }, roster: ['raider'] }),
      reserve: 0,
    });
    const states: SessionState[] = [];
    const lost: SimEvent[] = [];
    session.onState((state) => states.push(state));
    session.onEvents((events) =>
      lost.push(...events.filter((event) => event.type === 'levelLost')),
    );

    // Knock the base out so the next step evaluates a loss.
    session.world.base.hp = 0;
    frame(STEP_MS);
    expect(session.state).toBe('ended');
    expect(session.world.status).toBe('lost');
    const stepsAtEnd = session.world.stepCount;

    frame(STEP_MS * 10);
    session.advance(10);
    session.pause();
    session.resume();
    expect(session.world.stepCount).toBe(stepsAtEnd);
    expect(states).toEqual(['ended']);
    expect(lost).toHaveLength(1);
    expect(shown.at(-1)?.alpha).toBe(1);
  });

  it('stops listening to frames and focus once disposed', () => {
    const { session, subscribers, frame, blur } = setup();
    expect(subscribers()).toBe(2);
    session.dispose();
    expect(subscribers()).toBe(0);
    frame(STEP_MS * 5);
    blur();
    expect(session.world.stepCount).toBe(0);
    expect(session.state).toBe('running');
  });

  it('does not step by itself when scripted, but still advances on request', () => {
    const { session, frame, hold } = setup({ realTime: false });
    hold({ move: 'right', fire: false });
    frame(STEP_MS * 10);
    expect(session.world.stepCount).toBe(0);
    session.advance(4);
    expect(session.world.stepCount).toBe(4);
  });
});
