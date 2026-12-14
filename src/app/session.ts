import { FixedStepLoop } from '../core/fixed-step';
import { killPoints } from '../core/run/score';
import { step } from '../core/sim/step';
import { createWorld } from '../core/sim/world';
import type { PlayerInput, World, WorldConfig } from '../core/sim/world';
import type { SimEvent } from '../core/sim/events';
import type { PlayerBinding } from '../input/devices';
import { gamepadOf, reassign } from '../input/players';
import type { DevicePress, MenuAction, MovePress } from '../input/types';

export type SessionState = 'running' | 'paused' | 'ended';

/** What the session draws with. The field handle and the HUD fit behind it. */
export interface SessionView {
  show(world: World, alpha: number): void;
}

export interface SessionDevices {
  poll(): MenuAction[];
  readPlayer(binding: PlayerBinding): PlayerInput;
  /** Fire and back presses of each device seen by the last poll. */
  presses?(): readonly DevicePress[];
  /** Fresh direction presses of each device seen by the last poll. */
  movePresses?(): readonly MovePress[];
  /** Indices of the gamepads seen by the last poll. */
  connectedGamepads?(): readonly number[];
}

/** Calls back once per display frame with the milliseconds since the last. */
export interface FrameSource {
  subscribe(onFrame: (elapsedMs: number) => void): () => void;
}

/** Tells when the player can no longer see or use the game. */
export interface FocusSource {
  onLost(callback: () => void): () => void;
}

export interface SessionDeps {
  view: SessionView;
  devices: SessionDevices;
  frames: FrameSource;
  focus: FocusSource;
}

export interface SessionOptions extends WorldConfig {
  /** Which devices drive each player, by player index. */
  bindings: readonly PlayerBinding[];
  /** False for scripted runs: frames poll menus but only `advance` steps. */
  realTime?: boolean;
  /** Holds the simulation this long before the first step; fire skips it. */
  introMs?: number;
}

export type EventListener = (events: readonly SimEvent[], world: World) => void;
export type StateListener = (state: SessionState, world: World) => void;
export type MenuListener = (actions: readonly MenuAction[]) => void;
/** The player the game waits for, or null when nobody is missing. */
export type WaitingListener = (player: number | null) => void;
/** `confirmed`: a fire press ended it, and that press must not also shoot. */
export type IntroListener = (confirmed: boolean) => void;

/**
 * Owns one world. It reads the devices, steps the simulation at a fixed rate
 * and hands every event to every listener. It never draws anything itself.
 */
export class GameSession {
  readonly world: World;
  private current: SessionState = 'running';
  private readonly loop = new FixedStepLoop();
  private readonly eventListeners = new Set<EventListener>();
  private readonly stateListeners = new Set<StateListener>();
  private readonly menuListeners = new Set<MenuListener>();
  private readonly waitingListeners = new Set<WaitingListener>();
  private readonly introListeners = new Set<IntroListener>();
  private introLeftMs: number;
  private introHeld: boolean;
  private killScore = 0;
  private bindings: readonly PlayerBinding[];
  private missing: number | null = null;
  private pausedByLoss = false;
  private readonly unsubscribe: (() => void)[] = [];
  private skipNextFrame = false;
  private disposed = false;

  constructor(
    private readonly deps: SessionDeps,
    private readonly options: SessionOptions,
  ) {
    this.world = createWorld(options);
    this.bindings = options.bindings;
    this.introLeftMs = Math.max(0, options.introMs ?? 0);
    this.introHeld = this.introLeftMs > 0;
    this.unsubscribe.push(
      deps.frames.subscribe((elapsedMs) => {
        this.frame(elapsedMs);
      }),
      deps.focus.onLost(() => {
        this.pause();
      }),
    );
    deps.view.show(this.world, 1);
  }

  get state(): SessionState {
    return this.current;
  }

  private isRunning(): boolean {
    return this.current === 'running';
  }

  onEvents(listener: EventListener): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  onState(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  /** Menu presses seen while the game is not running. */
  onMenu(listener: MenuListener): () => void {
    this.menuListeners.add(listener);
    return () => this.menuListeners.delete(listener);
  }

  /** The player whose gamepad is gone, while the game waits for a device. */
  get waitingFor(): number | null {
    return this.missing;
  }

  onWaiting(listener: WaitingListener): () => void {
    this.waitingListeners.add(listener);
    return () => this.waitingListeners.delete(listener);
  }

  /** True while the level intro holds the simulation. */
  get introActive(): boolean {
    return this.introHeld;
  }

  /** Points from the enemies destroyed in this session's level. */
  get points(): number {
    return this.killScore;
  }

  /** Called once, when the intro ends by time, by any control press or by `advance`. */
  onIntroEnd(listener: IntroListener): () => void {
    this.introListeners.add(listener);
    return () => this.introListeners.delete(listener);
  }

  pause(): void {
    if (this.current !== 'running' || this.disposed) return;
    this.setState('paused');
  }

  resume(): void {
    if (this.current !== 'paused' || this.disposed) return;
    // The time spent paused is not simulated.
    this.skipNextFrame = true;
    this.setState('running');
  }

  /** Runs whole steps with the given inputs (idle by default) and draws. */
  advance(steps: number, inputs?: readonly PlayerInput[]): void {
    this.endIntro();
    for (let index = 0; index < steps && this.isRunning(); index++) {
      this.runStep(inputs ?? this.readInputs());
    }
    this.deps.view.show(this.world, 1);
  }

  dispose(): void {
    this.disposed = true;
    for (const stop of this.unsubscribe.splice(0)) stop();
    this.eventListeners.clear();
    this.stateListeners.clear();
    this.menuListeners.clear();
    this.waitingListeners.clear();
    this.introListeners.clear();
  }

  private endIntro(confirmed = false): void {
    if (!this.introHeld) return;
    this.introHeld = false;
    this.introLeftMs = 0;
    for (const listener of [...this.introListeners]) listener(confirmed);
  }

  private frame(elapsedMs: number): void {
    if (this.disposed) return;
    const actions = this.deps.devices.poll();
    if (this.current !== 'ended' && this.watchGamepads()) return;
    if (this.current !== 'running') {
      if (actions.length > 0) {
        for (const listener of [...this.menuListeners]) listener(actions);
      }
      return;
    }
    if (actions.includes('pause')) {
      this.pause();
      return;
    }
    if (this.options.realTime === false) return;
    if (this.introHeld) {
      this.introLeftMs -= this.skipNextFrame ? 0 : elapsedMs;
      this.skipNextFrame = false;
      // Fire or any direction means the player is ready.
      const ready = actions.some(
        (action) => action !== 'back' && action !== 'pause',
      );
      if (ready || this.introLeftMs <= 0) {
        this.endIntro(actions.includes('confirm'));
      }
      return;
    }
    const elapsed = this.skipNextFrame ? 0 : elapsedMs;
    this.skipNextFrame = false;
    const { steps, alpha } = this.loop.advance(elapsed);
    for (let index = 0; index < steps && this.isRunning(); index++) {
      this.runStep(this.readInputs());
    }
    this.deps.view.show(this.world, this.isRunning() ? alpha : 1);
  }

  /**
   * Pauses when a player's own gamepad disappears, and waits for fire on that
   * gamepad or on any device no other player uses. True while it waits, so
   * the frame is not used for anything else.
   */
  private watchGamepads(): boolean {
    const connected = this.deps.devices.connectedGamepads?.();
    if (connected === undefined) return false;
    if (this.missing === null) {
      const lost = this.firstLost(connected);
      if (lost < 0) return false;
      this.missing = lost;
      this.pausedByLoss = this.current === 'running';
      this.pause();
      this.notifyWaiting(lost);
      return true;
    }
    for (const press of this.deps.devices.presses?.() ?? []) {
      if (press.action !== 'fire' || press.device === null) continue;
      if (
        press.device.kind === 'gamepad' &&
        !connected.includes(press.device.index)
      ) {
        continue;
      }
      const next = reassign(this.bindings, this.missing, press.device);
      if (next === null) continue;
      this.bindings = next;
      this.recover(connected);
      break;
    }
    return true;
  }

  /** The first player who only plays on a gamepad that is not connected. */
  private firstLost(connected: readonly number[]): number {
    return this.bindings.findIndex((binding) => {
      const pad = gamepadOf(binding);
      return (
        pad !== null &&
        binding.keyboards.length === 0 &&
        !connected.includes(pad)
      );
    });
  }

  private recover(connected: readonly number[]): void {
    const lost = this.firstLost(connected);
    if (lost >= 0) {
      // Another player's gamepad is gone too: keep waiting, for that one.
      this.missing = lost;
      this.notifyWaiting(lost);
      return;
    }
    this.missing = null;
    if (this.pausedByLoss) {
      this.pausedByLoss = false;
      this.resume();
    }
    this.notifyWaiting(null);
  }

  private notifyWaiting(player: number | null): void {
    for (const listener of [...this.waitingListeners]) listener(player);
  }

  private readInputs(): PlayerInput[] {
    return this.bindings.map((binding) =>
      this.deps.devices.readPlayer(binding),
    );
  }

  private runStep(inputs: readonly PlayerInput[]): void {
    const before = [...this.world.tanks];
    const events = step(this.world, inputs);
    if (events.length > 0) {
      this.killScore += killPoints(events, before);
      for (const listener of [...this.eventListeners]) {
        listener(events, this.world);
      }
    }
    if (this.world.status !== 'playing') this.setState('ended');
  }

  private setState(state: SessionState): void {
    if (this.current === state || this.current === 'ended') return;
    this.current = state;
    for (const listener of [...this.stateListeners])
      listener(state, this.world);
  }
}
