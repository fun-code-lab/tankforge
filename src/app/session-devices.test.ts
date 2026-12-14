import { describe, expect, it } from 'vitest';
import { aLevel } from '../../tests/support/level-builder';
import { STEPS_PER_SECOND } from '../core/fixed-step';
import type { PlayerInput } from '../core/sim/world';
import { bindingFor } from '../input/players';
import type { DeviceId, DevicePress } from '../input/types';
import { GameSession } from './session';
import type { SessionState } from './session';

const STEP_MS = 1000 / STEPS_PER_SECOND;
const pad = (index: number): DeviceId => ({ kind: 'gamepad', index });
const left: DeviceId = { kind: 'keyboard', layout: 'left' };
const right: DeviceId = { kind: 'keyboard', layout: 'right' };

/** Two players on the given devices, with fakes for connection and presses. */
function setup(devices: [DeviceId, DeviceId], connected: number[]) {
  let frameCallback: ((elapsedMs: number) => void) | null = null;
  let presses: DevicePress[] = [];
  let pads = [...connected];
  const reads: number[] = [];
  const session = new GameSession(
    {
      view: { show: () => undefined },
      devices: {
        poll: () => [],
        presses: () => presses,
        connectedGamepads: () => pads,
        readPlayer: (binding): PlayerInput => {
          reads.push(
            binding.gamepads === 'all' ? -1 : (binding.gamepads[0] ?? -2),
          );
          return { move: null, fire: false };
        },
      },
      frames: {
        subscribe: (callback) => {
          frameCallback = callback;
          return () => undefined;
        },
      },
      focus: { onLost: () => () => undefined },
    },
    {
      level: aLevel(),
      players: [{ upgrades: [] }, { upgrades: [] }],
      seed: 1,
      reserve: 2,
      bindings: devices.map(bindingFor),
    },
  );
  const states: SessionState[] = [];
  const waiting: (number | null)[] = [];
  session.onState((state) => states.push(state));
  session.onWaiting((player) => waiting.push(player));
  return {
    session,
    states,
    waiting,
    reads,
    frame: (ms = STEP_MS) => frameCallback?.(ms),
    unplug: (index: number) => {
      pads = pads.filter((value) => value !== index);
    },
    plug: (index: number) => {
      pads = [...pads, index];
    },
    fire: (device: DeviceId) => {
      presses = [{ device, action: 'fire' }];
    },
    clear: () => {
      presses = [];
    },
  };
}

describe('losing a gamepad', () => {
  it('pauses and waits for fire on the same gamepad', () => {
    const t = setup([pad(0), pad(1)], [0, 1]);
    t.frame(STEP_MS * 3);
    expect(t.session.world.stepCount).toBe(3);

    t.unplug(1);
    t.frame();
    expect(t.session.state).toBe('paused');
    expect(t.session.waitingFor).toBe(1);
    expect(t.waiting).toEqual([1]);

    // Time does not pass while it waits, and a press on nothing does not end it.
    t.frame(STEP_MS * 30);
    expect(t.session.world.stepCount).toBe(3);

    // It comes back but the player has not said so yet.
    t.plug(1);
    t.frame();
    expect(t.session.state).toBe('paused');

    t.fire(pad(1));
    t.frame();
    expect(t.session.state).toBe('running');
    expect(t.session.waitingFor).toBeNull();
    expect(t.waiting).toEqual([1, null]);
    expect(t.states).toEqual(['paused', 'running']);
    // The paused time is not simulated afterwards.
    t.clear();
    t.frame(STEP_MS * 100);
    t.frame(STEP_MS);
    expect(t.session.world.stepCount).toBe(4);
  });

  it('accepts any free device but not the other player’s', () => {
    const t = setup([pad(0), pad(1)], [0, 1]);
    t.unplug(1);
    t.frame();
    expect(t.session.waitingFor).toBe(1);

    // Player 1's gamepad belongs to them: it cannot take the place.
    t.fire(pad(0));
    t.frame();
    expect(t.session.state).toBe('paused');
    // A gamepad that is not connected cannot either.
    t.fire(pad(7));
    t.frame();
    expect(t.session.state).toBe('paused');

    // A free keyboard half can.
    t.fire(left);
    t.frame();
    expect(t.session.state).toBe('running');
    t.clear();
    t.reads.length = 0;
    // The first frame after resuming skips the paused time.
    t.frame();
    t.frame();
    // Player 1 still reads gamepad 0; player 2 now reads no gamepad at all.
    expect(t.reads).toEqual([0, -2]);
  });

  it('does not wait for players who are on a keyboard', () => {
    const t = setup([left, right], [0]);
    t.unplug(0);
    t.frame(STEP_MS * 5);
    expect(t.session.state).toBe('running');
    expect(t.session.world.stepCount).toBe(5);
  });

  it('keeps waiting when the other gamepad is also gone', () => {
    const t = setup([pad(0), pad(1)], [0, 1]);
    t.unplug(0);
    t.frame();
    t.unplug(1);
    expect(t.session.waitingFor).toBe(0);
    t.fire(right);
    t.frame();
    // Player 1 is served by the keyboard, but player 2 is still missing.
    expect(t.session.state).toBe('paused');
    expect(t.session.waitingFor).toBe(1);
    t.fire(left);
    t.frame();
    expect(t.session.state).toBe('running');
    expect(t.waiting).toEqual([0, 1, null]);
  });

  it('returns to the pause screen when the player had paused themselves', () => {
    const t = setup([pad(0), pad(1)], [0, 1]);
    t.session.pause();
    t.unplug(0);
    t.frame();
    expect(t.session.waitingFor).toBe(0);
    t.plug(2);
    t.fire(pad(2));
    t.frame();
    expect(t.session.waitingFor).toBeNull();
    // Still paused: the player chose it, so nothing resumes by itself.
    expect(t.session.state).toBe('paused');
    expect(t.waiting).toEqual([0, null]);
  });
});
