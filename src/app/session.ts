import { FixedStepLoop } from '../core/fixed-step';
import { step } from '../core/sim/step';
import { createWorld } from '../core/sim/world';
import type { PlayerInput, World, WorldConfig } from '../core/sim/world';
import type { SimEvent } from '../core/sim/events';
import type { PlayerBinding } from '../input/devices';
import type { MenuAction } from '../input/types';

export type SessionState = 'running' | 'paused' | 'ended';

/** What the session draws with. The field handle and the HUD fit behind it. */
export interface SessionView {
  show(world: World, alpha: number): void;
}

export interface SessionDevices {
  poll(): MenuAction[];
  readPlayer(binding: PlayerBinding): PlayerInput;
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
}

export type EventListener = (events: readonly SimEvent[], world: World) => void;
export type StateListener = (state: SessionState, world: World) => void;
export type MenuListener = (actions: readonly MenuAction[]) => void;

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
  private readonly unsubscribe: (() => void)[] = [];
  private skipNextFrame = false;
  private disposed = false;

  constructor(
    private readonly deps: SessionDeps,
    private readonly options: SessionOptions,
  ) {
    this.world = createWorld(options);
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
  }

  private frame(elapsedMs: number): void {
    if (this.disposed) return;
    const actions = this.deps.devices.poll();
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
    const elapsed = this.skipNextFrame ? 0 : elapsedMs;
    this.skipNextFrame = false;
    const { steps, alpha } = this.loop.advance(elapsed);
    for (let index = 0; index < steps && this.isRunning(); index++) {
      this.runStep(this.readInputs());
    }
    this.deps.view.show(this.world, this.isRunning() ? alpha : 1);
  }

  private readInputs(): PlayerInput[] {
    return this.options.bindings.map((binding) =>
      this.deps.devices.readPlayer(binding),
    );
  }

  private runStep(inputs: readonly PlayerInput[]): void {
    const events = step(this.world, inputs);
    if (events.length > 0) {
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
