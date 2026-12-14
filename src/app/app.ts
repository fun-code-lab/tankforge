import { RESERVE_ONE_PLAYER, RESERVE_TWO_PLAYERS } from '../core/balance';
import type { Level } from '../core/level/types';
import type { SimEvent } from '../core/sim/events';
import type { PlayerInput, World } from '../core/sim/world';
import type { PlayerBinding } from '../input/devices';
import type { FieldHandle } from '../render/field-scene';
import { Hud } from '../ui/hud';
import { ScreenManager } from '../ui/screen-manager';
import { buildPauseScreen } from '../ui/screens/pause';
import { buildResultScreen } from '../ui/screens/result';
import { buildTitleScreen } from '../ui/screens/title';
import { GameSession } from './session';
import type {
  FocusSource,
  FrameSource,
  SessionDevices,
  SessionState,
} from './session';

/** Anything that reacts to simulation events without changing the world. */
export interface EventSink {
  handle(events: readonly SimEvent[], world: World): void;
  /** Called when a new session starts, to forget the previous one. */
  reset?(): void;
}

export interface AppDeps {
  doc: Document;
  /** Element that holds the HUD and the screens. */
  ui: HTMLElement;
  field: FieldHandle;
  devices: SessionDevices;
  frames: FrameSource;
  focus: FocusSource;
  /** Sound for the events of the running session (P1.S10). */
  sfx?: EventSink;
  /** Clears held keys and latched taps, so a menu press is not read as a shot. */
  resetInput: () => void;
  /** The level the title screen starts. */
  firstLevel: Level;
  /** A fresh seed for a game that does not set one. */
  nextSeed: () => number;
}

export interface StartOptions {
  level: Level;
  /** Omitted: a new random seed on every start and restart. */
  seed?: number;
  players?: 1 | 2;
  /** False: only `advance` steps the simulation (scripted runs). */
  realTime?: boolean;
}

export interface AppSnapshot {
  screen: string;
  session: SessionState | null;
  status: World['status'] | null;
  stepCount: number;
  baseHp: number;
  reserve: number;
  rosterLeft: number;
  tanks: { id: number; kind: string; x: number; y: number; hp: number }[];
}

const SINGLE_PLAYER: readonly PlayerBinding[] = [
  { keyboards: ['left', 'right'], gamepads: 'all' },
];
const TWO_PLAYERS: readonly PlayerBinding[] = [
  { keyboards: ['left'], gamepads: [0] },
  { keyboards: ['right'], gamepads: [1] },
];

/** Wires the title, the session, the HUD and the screens together. */
export class App {
  private readonly hud: Hud;
  private readonly screens: ScreenManager;
  private session: GameSession | null = null;
  private last: StartOptions | null = null;
  private stopTitleLoop: (() => void) | null = null;

  constructor(private readonly deps: AppDeps) {
    this.hud = new Hud(deps.doc);
    const layer = deps.doc.createElement('div');
    layer.className = 'screens';
    this.screens = new ScreenManager(layer);
    deps.ui.append(this.hud.element, layer);
  }

  /** True while the simulation runs: game keys are then claimed from the browser. */
  isPlaying(): boolean {
    return this.session?.state === 'running';
  }

  showTitle(): void {
    this.endSession();
    this.screens.show(
      buildTitleScreen(this.deps.doc, {
        start: () => {
          this.start({ level: this.deps.firstLevel });
        },
      }),
    );
    this.stopTitleLoop = this.deps.frames.subscribe(() => {
      this.screens.handle(this.deps.devices.poll());
    });
  }

  start(options: StartOptions): GameSession {
    this.endSession();
    this.last = options;
    const players = options.players ?? 1;
    const session = new GameSession(
      {
        view: {
          show: (world, alpha) => {
            this.deps.field.show(world, alpha);
            this.hud.update(world);
          },
        },
        devices: this.deps.devices,
        frames: this.deps.frames,
        focus: this.deps.focus,
      },
      {
        level: options.level,
        players: Array.from({ length: players }, () => ({ upgrades: [] })),
        seed: options.seed ?? this.deps.nextSeed(),
        reserve: players === 1 ? RESERVE_ONE_PLAYER : RESERVE_TWO_PLAYERS,
        bindings: players === 1 ? SINGLE_PLAYER : TWO_PLAYERS,
        realTime: options.realTime,
      },
    );
    this.session = session;
    this.screens.hide();
    this.hud.show();
    this.deps.resetInput();
    this.deps.sfx?.reset?.();
    session.onEvents((events, world) => {
      this.deps.field.handle(events, world);
      this.deps.sfx?.handle(events, world);
    });
    session.onMenu((actions) => {
      this.screens.handle(actions);
    });
    session.onState((state, world) => {
      this.onSessionState(state, world);
    });
    return session;
  }

  restart(): void {
    if (this.last) this.start(this.last);
  }

  /** Runs steps of the current session with the given inputs. */
  advance(steps: number, inputs?: readonly PlayerInput[]): void {
    if (!this.session) throw new Error('No level started');
    this.session.advance(steps, inputs);
  }

  snapshot(): AppSnapshot {
    const session = this.session;
    const world = session?.world;
    return {
      screen:
        this.screens.active?.element.dataset.screen ??
        (session ? 'game' : 'none'),
      session: session?.state ?? null,
      status: world?.status ?? null,
      stepCount: world?.stepCount ?? 0,
      baseHp: world?.base.hp ?? 0,
      reserve: world?.reserve ?? 0,
      rosterLeft: world?.rosterLeft ?? 0,
      tanks: (world?.tanks ?? []).map(({ id, kind, x, y, hp }) => ({
        id,
        kind,
        x,
        y,
        hp,
      })),
    };
  }

  private onSessionState(state: SessionState, world: World): void {
    if (state === 'paused') {
      this.screens.show(
        buildPauseScreen(this.deps.doc, {
          resume: () => {
            this.session?.resume();
          },
          quit: () => {
            this.showTitle();
          },
        }),
      );
    } else if (state === 'running') {
      this.screens.hide();
    } else {
      this.screens.show(
        buildResultScreen(
          this.deps.doc,
          world.status === 'won' ? 'won' : 'lost',
          {
            restart: () => {
              this.restart();
            },
            quit: () => {
              this.showTitle();
            },
          },
        ),
      );
    }
  }

  private endSession(): void {
    this.stopTitleLoop?.();
    this.stopTitleLoop = null;
    if (this.session) {
      this.session.dispose();
      this.session = null;
      this.deps.field.clear();
      this.hud.hide();
    }
  }
}
