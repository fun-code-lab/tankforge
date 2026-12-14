import { RESERVE_ONE_PLAYER, RESERVE_TWO_PLAYERS } from '../core/balance';
import type { Level } from '../core/level/types';
import type { SimEvent } from '../core/sim/events';
import type { PlayerInput, World } from '../core/sim/world';
import { setLanguage, t } from '../i18n';
import type { PlayerBinding } from '../input/devices';
import { PlayerSlots } from '../input/players';
import type { Settings } from '../platform/settings';
import type { FieldHandle } from '../render/field-scene';
import { Hud } from '../ui/hud';
import { ScreenManager } from '../ui/screen-manager';
import { buildCreditsScreen } from '../ui/screens/credits';
import { buildDeviceLostScreen, buildJoinScreen } from '../ui/screens/join';
import type { JoinScreen } from '../ui/screens/join';
import { buildPauseScreen } from '../ui/screens/pause';
import { buildResultScreen } from '../ui/screens/result';
import { buildSettingsScreen } from '../ui/screens/settings';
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

/** Full screen for the whole app element. Absent when the browser has none. */
export interface FullscreenControl {
  active(): boolean;
  /** False when the browser refuses, for example after a gamepad press. */
  request(): Promise<boolean>;
  exit(): Promise<void>;
  /** The browser entered or left full screen, possibly by its own key. */
  onChange(callback: () => void): () => void;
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
  /** The saved settings. The app owns them from here on. */
  settings: Settings;
  /** Called after every change: save, set the volume. The language is applied here. */
  onSettingsChange?: (settings: Settings) => void;
  fullscreen?: FullscreenControl | null;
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
  /** Which devices drive each player. Omitted: the usual ones for the count. */
  bindings?: readonly PlayerBinding[];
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
  private settings: Settings;
  /** Where "back" leads from the settings screen while it is shown. */
  private settingsBack: (() => void) | null = null;
  /** One or two players, as picked on the title screen. */
  private titlePlayers: 1 | 2 = 1;

  constructor(private readonly deps: AppDeps) {
    this.settings = deps.settings;
    setLanguage(this.settings.language);
    deps.doc.documentElement.lang = this.settings.language;
    this.hud = new Hud(deps.doc);
    const layer = deps.doc.createElement('div');
    layer.className = 'screens';
    // A confirming press must not also act in the game it starts or resumes.
    this.screens = new ScreenManager(layer, {
      afterConfirm: () => {
        deps.resetInput();
      },
    });
    deps.ui.append(this.hud.element, layer);
    deps.fullscreen?.onChange(() => {
      const active = deps.fullscreen?.active() ?? false;
      if (active === this.settings.fullscreen) return;
      this.update({ fullscreen: active });
      this.refreshSettings();
    });
  }

  get currentSettings(): Settings {
    return this.settings;
  }

  /**
   * Enters full screen again if it was on at the last visit. Browsers only
   * allow it from a key press or a click, so the page calls this on the first.
   */
  restoreFullscreen(): void {
    const control = this.deps.fullscreen;
    if (!control || !this.settings.fullscreen || control.active()) return;
    void control.request().then((ok) => {
      if (!ok) {
        this.update({ fullscreen: false });
        this.refreshSettings();
      }
    });
  }

  /** True while the simulation runs: game keys are then claimed from the browser. */
  isPlaying(): boolean {
    return this.session?.state === 'running';
  }

  showTitle(): void {
    this.endSession();
    this.renderTitle();
    this.stopTitleLoop = this.deps.frames.subscribe(() => {
      this.screens.handle(this.deps.devices.poll());
    });
  }

  private renderTitle(index?: number): void {
    this.settingsBack = null;
    this.screens.show(
      buildTitleScreen(this.deps.doc, {
        start: () => {
          if (this.titlePlayers === 2) this.showJoin();
          else this.start({ level: this.deps.firstLevel });
        },
        players: {
          count: this.titlePlayers,
          change: (count) => {
            this.titlePlayers = count;
            this.renderTitle(0);
          },
        },
        settings: () => {
          this.openSettings(() => {
            this.renderTitle(1);
          });
        },
        credits: () => {
          this.screens.show(
            buildCreditsScreen(this.deps.doc, {
              back: () => {
                this.renderTitle(2);
              },
            }),
          );
        },
      }),
      index,
    );
  }

  /** The join screen: each player presses fire on the device they want. */
  private showJoin(): void {
    this.endSession();
    const slots = new PlayerSlots();
    const join: JoinScreen = buildJoinScreen(this.deps.doc, {
      back: () => {
        this.showTitle();
      },
    });
    this.screens.show(join.screen);
    this.stopTitleLoop = this.deps.frames.subscribe(() => {
      this.deps.devices.poll();
      for (const press of this.deps.devices.presses?.() ?? []) {
        const result = slots.press(press);
        if (result.type === 'leave') {
          this.showTitle();
          return;
        }
        join.update(slots.devices);
        if (slots.complete) {
          // The fire button that joined must not also shoot in the game.
          this.start({
            level: this.deps.firstLevel,
            players: 2,
            bindings: slots.bindings(),
          });
          return;
        }
      }
    });
  }

  private renderLost(player: number): void {
    this.settingsBack = null;
    this.screens.show(
      buildDeviceLostScreen(this.deps.doc, player, {
        quit: () => {
          this.showTitle();
        },
      }),
    );
  }

  private renderPause(index?: number): void {
    this.settingsBack = null;
    this.screens.show(
      buildPauseScreen(this.deps.doc, {
        resume: () => {
          this.session?.resume();
        },
        settings: () => {
          this.openSettings(() => {
            this.renderPause(1);
          });
        },
        quit: () => {
          this.showTitle();
        },
      }),
      index,
    );
  }

  private openSettings(
    back: () => void,
    notice?: string,
    index?: number,
  ): void {
    this.settingsBack = back;
    this.screens.show(
      buildSettingsScreen(
        this.deps.doc,
        {
          settings: this.settings,
          fullscreenAvailable: this.deps.fullscreen != null,
          notice,
        },
        {
          change: (patch) => {
            this.change(patch, back);
          },
          back,
        },
      ),
      index,
    );
  }

  /** Shows the settings screen again after a change, with the focus where it was. */
  private refreshSettings(notice?: string): void {
    const back = this.settingsBack;
    if (back === null) return;
    if (this.screens.active?.element.dataset.screen !== 'settings') return;
    this.openSettings(back, notice, this.screens.focusIndex);
  }

  private update(patch: Partial<Settings>): void {
    this.settings = { ...this.settings, ...patch };
    if (patch.language !== undefined) {
      setLanguage(this.settings.language);
      this.deps.doc.documentElement.lang = this.settings.language;
    }
    this.deps.onSettingsChange?.(this.settings);
  }

  private change(patch: Partial<Settings>, back: () => void): void {
    const control = this.deps.fullscreen;
    const { fullscreen, ...rest } = patch;
    if (Object.keys(rest).length > 0) this.update(rest);
    if (fullscreen !== undefined && control) {
      // The request must start inside this press, before any await.
      const done = fullscreen
        ? control.request()
        : control.exit().then(() => true);
      void done.then((ok) => {
        this.update({ fullscreen: fullscreen && ok });
        this.settingsBack = back;
        this.refreshSettings(
          fullscreen && !ok ? t('settings.fullscreenDenied') : undefined,
        );
      });
      return;
    }
    this.settingsBack = back;
    this.refreshSettings();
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
        bindings:
          options.bindings ?? (players === 1 ? SINGLE_PLAYER : TWO_PLAYERS),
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
    session.onWaiting((player) => {
      // A device came back: its fire press must not also act in the game.
      if (player === null) this.deps.resetInput();
      if (session.state === 'paused') this.renderPaused(session);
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
      if (this.session) this.renderPaused(this.session);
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

  private renderPaused(session: GameSession): void {
    const missing = session.waitingFor;
    if (missing === null) this.renderPause();
    else this.renderLost(missing);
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
