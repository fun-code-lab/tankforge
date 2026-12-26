import {
  EDITOR_PACE_STEPS,
  CAMPAIGN_LEVELS,
  LEVEL_INTRO_MS,
  LIBRARY_MAX_LEVELS,
  UPGRADE_LOCK_MS,
  RESERVE_ONE_PLAYER,
  RESERVE_TWO_PLAYERS,
} from '../core/balance';
import type { SoundId } from '../audio/sounds';
import type { Level } from '../core/level/types';
import { emptyDocument, fromLevel, toLevel } from '../editor/model/document';
import type { EditorDocument } from '../editor/model/document';
import { EditorScreen } from '../editor/view/editor-screen';
import type {
  EditorSnapshot,
  SaveReport,
  ShareReport,
} from '../editor/view/editor-screen';
import { buildEditorStartScreen } from '../editor/view/start-screen';
import { newEnemyKinds } from '../core/run/intro';
import { decodeLevel, encodeLevel } from '../core/share/codec';
import type { DecodeResult } from '../core/share/codec';
import {
  chooseUpgrade,
  completeLevel,
  failLevel,
  retryLevel,
  startRun,
  upgradeOffers,
  worldConfigFor,
} from '../core/run/run';
import type { RunState } from '../core/run/run';
import type { SimEvent } from '../core/sim/events';
import type { PlayerInput, PlayerSetup, World } from '../core/sim/world';
import type { UpgradeId } from '../core/upgrades/catalog';
import { setLanguage, t } from '../i18n';
import type { PlayerBinding } from '../input/devices';
import type { MenuAction } from '../input/types';
import { levelName } from '../levels';
import { PlayerSlots } from '../input/players';
import { memoryLibrary } from '../platform/level-store';
import type {
  LevelLibrary,
  LibraryEntry,
  LibraryFailure,
} from '../platform/level-store';
import { memoryRunStorage } from '../platform/run-store';
import type { RunStorage } from '../platform/run-store';
import type { Settings } from '../platform/settings';
import type { FieldHandle } from '../render/field-scene';
import { Hud } from '../ui/hud';
import { Intro } from '../ui/intro';
import type { IntroInfo } from '../ui/intro';
import { ScreenManager } from '../ui/screen-manager';
import {
  buildReplaceRunScreen,
  buildRetryScreen,
  buildVictoryScreen,
} from '../ui/screens/campaign';
import { buildCreditsScreen } from '../ui/screens/credits';
import { buildDeviceLostScreen, buildJoinScreen } from '../ui/screens/join';
import type { JoinScreen } from '../ui/screens/join';
import {
  buildDeleteScreen,
  buildLevelScreen,
  buildLibraryScreen,
  buildRenameScreen,
  displayName,
} from '../ui/screens/library';
import { buildPauseScreen } from '../ui/screens/pause';
import { buildResultScreen } from '../ui/screens/result';
import {
  buildLinkScreen,
  buildSharedErrorScreen,
  buildSharedLeaveScreen,
  buildSharedLevelScreen,
} from '../ui/screens/shared-level';
import { buildSettingsScreen } from '../ui/screens/settings';
import { buildTitleScreen } from '../ui/screens/title';
import { buildUpgradeScreen } from '../ui/screens/upgrade';
import type { UpgradeScreen } from '../ui/screens/upgrade';
import { GameSession } from './session';
import { buildShareUrl, mapFromHash } from './shared-link';
import type { LinkHost } from './shared-link';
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
  /** A sound for a screen or a choice, not for a simulation event. */
  cue?(id: SoundId): void;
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
  /** The level that stands in for the whole campaign when `campaign` is absent. */
  firstLevel: Level;
  /** The campaign levels in play order. Omitted: `firstLevel` for every level. */
  campaign?: readonly Level[];
  /** Where the run and the best score are kept. Omitted: in memory only. */
  runs?: RunStorage;
  /** Where the saved levels are kept. Omitted: in memory only. */
  library?: LevelLibrary;
  /** The page's address and clipboard, for sharing levels by link. */
  links?: LinkHost;
  /** A fresh seed for a game that does not set one. */
  nextSeed: () => number;
  /**
   * A phone or a tablet: one player with the on-screen controls, and no level
   * editor, which needs a mouse.
   */
  touch?: boolean;
}

export interface StartOptions {
  level: Level;
  /** Omitted: a new random seed on every start and restart. */
  seed?: number;
  players?: 1 | 2;
  /** Upgrades each player starts with (scripted runs). Omitted: none. */
  upgrades?: readonly (readonly UpgradeId[])[];
  /** Which devices drive each player. Omitted: the usual ones for the count. */
  bindings?: readonly PlayerBinding[];
  /** False: only `advance` steps the simulation (scripted runs). */
  realTime?: boolean;
}

export interface PlayerSnapshot {
  upgrades: UpgradeId[];
  maxHp: number;
  speed: number;
  cooldown: number;
  liveVolleys: number;
  ricochets: number;
  pierces: number;
  blastRadius: number;
  triple: boolean;
  shieldRechargeSteps: number;
}

interface LaunchOptions {
  level: Level;
  players: readonly PlayerSetup[];
  seed: number;
  reserve: number;
  bindings: readonly PlayerBinding[];
  realTime?: boolean;
  /** Campaign levels: the introduction, which holds the game for `introMs`. */
  intro?: IntroInfo;
  introMs?: number;
}

export interface AppSnapshot {
  screen: string;
  session: SessionState | null;
  /** The campaign run in progress, or null outside the campaign. */
  run: Pick<
    RunState,
    | 'level'
    | 'attempt'
    | 'phase'
    | 'score'
    | 'reserve'
    | 'upgrades'
    | 'playerCount'
  > | null;
  /** The level editor, or null when it is not open. */
  editor: EditorSnapshot | null;
  /** The level intro is showing and the simulation is held. */
  intro: boolean;
  /** The upgrade screen: whether it takes presses yet, each cursor and each pick. */
  upgrade: {
    ready: boolean;
    cursors: number[];
    chosen: (UpgradeId | null)[];
  } | null;
  players: PlayerSnapshot[];
  status: World['status'] | null;
  stepCount: number;
  baseHp: number;
  reserve: number;
  rosterLeft: number;
  tanks: { id: number; kind: string; x: number; y: number; hp: number }[];
}

const SINGLE_PLAYER: readonly PlayerBinding[] = [
  { keyboards: ['left', 'right'], gamepads: 'all', touch: true },
];
const TWO_PLAYERS: readonly PlayerBinding[] = [
  { keyboards: ['left'], gamepads: [0] },
  { keyboards: ['right'], gamepads: [1] },
];

/** How a single-level game (a playtest) ends differently from a plain one. */
interface SingleLevel {
  quitLabel: string;
  pauseQuitLabel: string;
  quit: () => void;
}

/** Wires the title, the session, the HUD and the screens together. */
export class App {
  private readonly hud: Hud;
  private readonly screens: ScreenManager;
  private session: GameSession | null = null;
  private last: StartOptions | null = null;
  private single: SingleLevel | null = null;
  private stopTitleLoop: (() => void) | null = null;
  private settings: Settings;
  /** Where "back" leads from the settings screen while it is shown. */
  private settingsBack: (() => void) | null = null;
  /** One or two players, as picked on the title screen. */
  private titlePlayers: 1 | 2 = 1;
  private readonly intro: Intro;
  private readonly runs: RunStorage;
  private readonly library: LevelLibrary;
  private readonly campaign: readonly Level[];
  /** The campaign run being played, or null outside the campaign. */
  private run: RunState | null = null;
  private runBindings: readonly PlayerBinding[] = SINGLE_PLAYER;
  private saveFailed = false;
  private upgrade: UpgradeScreen | null = null;
  private stopUpgradeTick: (() => void) | null = null;
  private editor: EditorScreen | null = null;
  /** A playtest has the field; the editor is kept, hidden, to come back to. */
  private playtesting = false;
  /** Who plays the playtest, remembered while the editor stays open. */
  private playtestBindings: readonly PlayerBinding[] | null = null;
  /** Counts the links read, so that a slow decode of an old one is dropped. */
  private linkToken = 0;
  private stopHashWatch: (() => void) | null = null;

  constructor(private readonly deps: AppDeps) {
    this.runs = deps.runs ?? memoryRunStorage();
    this.library = deps.library ?? memoryLibrary();
    this.campaign =
      deps.campaign && deps.campaign.length > 0
        ? deps.campaign
        : Array.from({ length: CAMPAIGN_LEVELS }, () => deps.firstLevel);
    this.settings = deps.settings;
    setLanguage(this.settings.language);
    deps.doc.documentElement.lang = this.settings.language;
    this.hud = new Hud(deps.doc);
    this.intro = new Intro(deps.doc);
    const layer = deps.doc.createElement('div');
    layer.className = 'screens';
    // A confirming press must not also act in the game it starts or resumes.
    this.screens = new ScreenManager(layer, {
      afterConfirm: () => {
        deps.resetInput();
      },
    });
    deps.ui.append(this.hud.element, this.intro.element, layer);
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

  /** True while a level is on screen, running, paused or just ended. */
  get inGame(): boolean {
    return this.session !== null;
  }

  /** Pauses a running level, for example when the device is turned upright. */
  pause(): void {
    this.session?.pause();
  }

  /** True while the simulation runs: game keys are then claimed from the browser. */
  isPlaying(): boolean {
    return this.session?.state === 'running';
  }

  /** The world of the running or finished level. Only the E2E hook reads it. */
  get world(): World | null {
    return this.session?.world ?? null;
  }

  showTitle(): void {
    this.playtesting = false;
    this.endSession();
    this.run = null;
    this.renderTitle();
    this.stopTitleLoop = this.deps.frames.subscribe(() => {
      this.screens.handle(this.deps.devices.poll());
    });
  }

  /** `index` counts Start, Settings, Credits; a "Continue" entry shifts them by one. */
  private renderTitle(index?: number): void {
    this.settingsBack = null;
    const saved = this.runs.load();
    const offset = saved === null ? 0 : 1;
    this.screens.show(
      buildTitleScreen(this.deps.doc, {
        start: () => {
          this.requestNewRun();
        },
        resume:
          saved === null
            ? undefined
            : {
                level: saved.level + 1,
                total: CAMPAIGN_LEVELS,
                action: () => {
                  this.continueRun(saved);
                },
              },
        best: this.runs.best(),
        touch: this.deps.touch,
        players: this.deps.touch
          ? undefined
          : {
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
        editor: this.deps.touch
          ? undefined
          : () => {
              this.showEditorStart();
            },
      }),
      index === undefined ? undefined : index + offset,
    );
  }

  /** The editor's first screen: an empty field, or a copy of a campaign level. */
  private showEditorStart(): void {
    this.screens.show(
      buildEditorStartScreen(
        this.deps.doc,
        this.campaign.map((level) => levelName(level)),
        {
          empty: () => {
            this.openEditor(emptyDocument(''));
          },
          copy: (index) => {
            // `fromLevel` copies, so the campaign level is never touched.
            this.openEditor(fromLevel(this.campaign[index]));
          },
          library: {
            count: this.library.list().entries.length,
            open: () => {
              this.showLibrary();
            },
          },
          back: () => {
            this.renderTitle(3);
          },
        },
      ),
    );
  }

  /** Opens the level editor on `document`, in place of the screens. */
  private openEditor(document: EditorDocument, savedAs?: string): void {
    // The library level this document is saved as, once it is.
    const saved = { id: savedAs };
    this.playtesting = false;
    this.playtestBindings = null;
    this.endSession();
    this.screens.hide();
    const editor = new EditorScreen({
      doc: this.deps.doc,
      field: this.deps.field,
      document,
      exit: () => {
        this.showTitle();
      },
      resetInput: this.deps.resetInput,
      play: (draft, players) => {
        this.playtest(draft, players);
      },
      save: (draft) => this.saveFromEditor(draft, saved),
      share: (draft) => this.shareFromEditor(draft),
    });
    this.editor = editor;
    this.deps.ui.append(editor.element);
    editor.focus();
  }

  /**
   * Plays the level being edited, with no run, upgrades or score kept. Two
   * players pick their devices the first time; the pick is remembered while
   * the editor stays open.
   */
  private playtest(draft: EditorDocument, players: 1 | 2): void {
    const checked = toLevel(draft);
    if (!checked.ok || this.editor === null) return;
    const { level } = checked;
    this.run = null;
    this.playtesting = true;
    this.editor.suspend();
    const go = (bindings: readonly PlayerBinding[]): void => {
      this.startSingle(
        { level, players, bindings },
        {
          quitLabel: t('result.edit'),
          pauseQuitLabel: t('pause.edit'),
          quit: () => {
            this.backToEditor();
          },
        },
      );
    };
    if (players === 1) {
      go(SINGLE_PLAYER);
    } else if (this.playtestBindings !== null) {
      go(this.playtestBindings);
    } else {
      this.showJoin(
        (bindings) => {
          this.playtestBindings = bindings;
          go(bindings);
        },
        () => {
          this.backToEditor();
        },
      );
    }
  }

  private saveFromEditor(
    draft: EditorDocument,
    saved: { id: string | undefined },
  ): SaveReport {
    const result = this.library.save(draft, saved.id);
    if (!result.ok)
      return { ok: false, message: this.failureText(result.reason) };
    saved.id = result.entry.id;
    return {
      ok: true,
      message: t(result.entry.draft ? 'editor.savedDraft' : 'editor.saved'),
    };
  }

  // ------------------------------------------------------- sharing by link

  /** The link to `level` on this page, and whether it reached the clipboard. */
  private async makeLink(
    level: Level,
  ): Promise<{ url: string; copied: boolean } | null> {
    const links = this.deps.links;
    if (!links) return null;
    let value: string;
    try {
      value = await encodeLevel(level);
    } catch {
      return null;
    }
    const url = buildShareUrl(links.href(), value);
    return { url, copied: await links.copy(url) };
  }

  private async shareFromEditor(draft: EditorDocument): Promise<ShareReport> {
    const checked = toLevel(draft);
    const made = checked.ok ? await this.makeLink(checked.level) : null;
    if (made === null) return { ok: false, message: t('editor.share.failed') };
    return made.copied
      ? { ok: true, message: t('editor.share.copied') }
      : { ok: true, message: t('editor.share.manual'), link: made.url };
  }

  /** "Copy link" on a saved level: copies, or shows the link to copy by hand. */
  private async copyLinkOf(entry: LibraryEntry): Promise<void> {
    const checked = toLevel(entry.document);
    const made = checked.ok ? await this.makeLink(checked.level) : null;
    // The screen may have changed while the link was being made.
    if (this.screens.active?.element.dataset.screen !== 'library-level') return;
    if (made === null) {
      this.showLevel(entry.id, t('editor.share.failed'));
    } else if (made.copied) {
      this.showLevel(entry.id, t('library.link.copied'));
    } else {
      const screen = buildLinkScreen(
        this.deps.doc,
        { url: made.url, copied: false },
        {
          back: () => {
            this.showLevel(entry.id);
          },
        },
      );
      this.screens.show(screen);
      screen.focusField();
    }
  }

  /**
   * Opens the level in the page's address, if it has one, and from now on any
   * that arrives while the page stays open. Call it once the title is up.
   */
  watchLinks(): void {
    const links = this.deps.links;
    if (!links) return;
    this.stopHashWatch?.();
    this.stopHashWatch = links.onHashChange(() => {
      void this.openLinkFromAddress();
    });
    void this.openLinkFromAddress();
  }

  /**
   * Reads `#map=` from the address and takes it out, so that reloading does
   * not bring the preview back. A link is untrusted until `decodeLevel` says so.
   */
  private async openLinkFromAddress(): Promise<void> {
    const links = this.deps.links;
    if (!links) return;
    const value = mapFromHash(links.hash());
    if (value === null) return;
    links.clearHash();
    this.linkToken += 1;
    const token = this.linkToken;
    const result = await decodeLevel(value);
    // A newer link arrived while this one was being read.
    if (token !== this.linkToken) return;
    this.receiveLink(result);
  }

  /** A game running or unsaved changes would be lost by opening another level. */
  private inProgress(): boolean {
    if (this.session !== null && this.session.state !== 'ended') return true;
    return this.editor?.dirty === true;
  }

  private receiveLink(result: DecodeResult): void {
    const open = (): void => {
      if (result.ok) this.showShared(result.level, result.warnings.length);
      else this.showSharedError(result.error);
    };
    if (!this.inProgress()) {
      open();
      return;
    }
    // Pause what is going on and ask. Keeping it puts everything back.
    const session = this.session;
    const editor = this.editor;
    let keep: () => void;
    if (session !== null && session.state !== 'ended') {
      session.pause();
      keep = () => {
        this.renderPaused(session);
      };
    } else if (editor !== null) {
      editor.suspend();
      keep = () => {
        this.screens.hide();
        editor.resume();
      };
    } else {
      open();
      return;
    }
    this.screens.show(buildSharedLeaveScreen(this.deps.doc, { keep, open }));
  }

  /** Drops whatever is on screen: the editor, a game, a run's screens. */
  private leaveForShared(): void {
    this.playtesting = false;
    this.playtestBindings = null;
    this.single = null;
    this.last = null;
    this.run = null;
    this.settingsBack = null;
    this.endSession();
    this.menuLoop();
  }

  /** The preview: nothing starts and nothing is saved until a button is pressed. */
  private showShared(level: Level, warnings: number): void {
    this.leaveForShared();
    const back = (): void => {
      this.showShared(level, warnings);
    };
    const play = (players: 1 | 2): void => {
      this.pickDevicesThen(
        (bindings) => {
          this.startSingle(
            { level, players, bindings },
            {
              quitLabel: t('result.shared'),
              pauseQuitLabel: t('pause.shared'),
              quit: back,
            },
          );
        },
        players,
        back,
      );
    };
    const touch = this.deps.touch === true;
    this.screens.show(
      buildSharedLevelScreen(this.deps.doc, level, warnings, {
        play: () => {
          play(1);
        },
        playTwo: touch
          ? undefined
          : () => {
              play(2);
            },
        edit: touch
          ? undefined
          : () => {
              // `fromLevel` copies: the link's level is never changed.
              this.openEditor(fromLevel(level));
            },
        cancel: () => {
          this.showTitle();
        },
      }),
    );
  }

  private showSharedError(
    error: Parameters<typeof buildSharedErrorScreen>[1],
  ): void {
    this.leaveForShared();
    this.screens.show(
      buildSharedErrorScreen(this.deps.doc, error, {
        title: () => {
          this.showTitle();
        },
      }),
    );
  }

  private failureText(reason: LibraryFailure): string {
    switch (reason) {
      case 'limit':
        return t('library.error.limit', { max: LIBRARY_MAX_LEVELS });
      case 'full':
        return t('library.error.full');
      case 'missing':
        return t('library.error.missing');
      case 'invalid':
        return t('library.error.invalid');
      case 'unavailable':
        return t('library.error.unavailable');
    }
  }

  /** Menus read the devices on every frame while no game or editor runs. */
  private menuLoop(): void {
    this.stopTitleLoop?.();
    this.stopTitleLoop = this.deps.frames.subscribe(() => {
      this.screens.handle(this.deps.devices.poll());
    });
  }

  /** "My levels": the saved levels, with a thumbnail each. */
  private showLibrary(notice?: string, index?: number): void {
    this.menuLoop();
    const { entries, unreadable } = this.library.list();
    this.screens.show(
      buildLibraryScreen(
        this.deps.doc,
        { entries, unreadable, notice },
        {
          open: (id) => {
            this.showLevel(id);
          },
          back: () => {
            this.showEditorStart();
          },
        },
      ),
      index,
    );
  }

  /** What can be done with one saved level. */
  private showLevel(id: string, notice?: string): void {
    this.menuLoop();
    const entry = this.library.get(id);
    if (!entry) {
      this.showLibrary(t('library.error.missing'));
      return;
    }
    const again = (): void => {
      this.showLevel(id);
    };
    this.screens.show(
      buildLevelScreen(
        this.deps.doc,
        entry,
        {
          edit: () => {
            this.openEditor(entry.document, entry.id);
          },
          play: () => {
            this.playSaved(entry, 1);
          },
          playTwo: () => {
            this.playSaved(entry, 2);
          },
          copyLink: () => {
            void this.copyLinkOf(entry);
          },
          rename: () => {
            this.showRename(entry);
          },
          duplicate: () => {
            const copy = this.library.duplicate(
              id,
              t('library.copyName', { name: displayName(entry) }),
            );
            this.showLibrary(
              copy.ok
                ? t('library.done.duplicated')
                : this.failureText(copy.reason),
            );
          },
          remove: () => {
            this.screens.show(
              buildDeleteScreen(this.deps.doc, entry, {
                keep: again,
                remove: () => {
                  const done = this.library.remove(id);
                  this.showLibrary(
                    done.ok
                      ? t('library.done.deleted')
                      : this.failureText(done.reason),
                  );
                },
              }),
            );
          },
          back: () => {
            this.showLibrary();
          },
        },
        notice,
      ),
    );
  }

  private showRename(entry: LibraryEntry): void {
    const screen = buildRenameScreen(this.deps.doc, entry.document.name, {
      save: (name) => {
        const done = this.library.rename(entry.id, name);
        this.showLevel(
          entry.id,
          done.ok ? t('library.done.renamed') : this.failureText(done.reason),
        );
      },
      cancel: () => {
        this.showLevel(entry.id);
      },
    });
    this.screens.show(screen);
    screen.focusInput();
  }

  /** Plays a saved level on its own; ending returns to its page in the library. */
  private playSaved(entry: LibraryEntry, players: 1 | 2): void {
    const checked = toLevel(entry.document);
    if (!checked.ok) return;
    const { level } = checked;
    const back = (): void => {
      this.single = null;
      this.last = null;
      this.endSession();
      this.showLevel(entry.id);
    };
    this.pickDevicesThen(
      (bindings) => {
        this.startSingle(
          { level, players, bindings },
          {
            quitLabel: t('result.library'),
            pauseQuitLabel: t('pause.library'),
            quit: back,
          },
        );
      },
      players,
      back,
    );
  }

  /** Ends the playtest and shows the editor as it was left. */
  private backToEditor(): void {
    const editor = this.editor;
    this.single = null;
    this.last = null;
    this.screens.hide();
    this.endSession();
    this.playtesting = false;
    editor?.resume();
  }

  /** Start: asks first when a saved run would be replaced. */
  private requestNewRun(): void {
    const saved = this.runs.load();
    if (saved === null) {
      this.pickDevicesThen((bindings) => {
        this.startNewRun(bindings);
      });
      return;
    }
    this.screens.show(
      buildReplaceRunScreen(
        this.deps.doc,
        { level: saved.level + 1, total: CAMPAIGN_LEVELS },
        {
          keep: () => {
            this.renderTitle(0);
          },
          replace: () => {
            this.pickDevicesThen((bindings) => {
              this.startNewRun(bindings);
            });
          },
        },
      ),
    );
  }

  /** One player starts at once; two go through the join screen. */
  private pickDevicesThen(
    go: (bindings: readonly PlayerBinding[]) => void,
    players: 1 | 2 = this.titlePlayers,
    back?: () => void,
  ): void {
    if (players === 2) this.showJoin(go, back);
    else go(SINGLE_PLAYER);
  }

  private startNewRun(bindings: readonly PlayerBinding[]): void {
    this.runs.clear();
    this.run = startRun(this.deps.nextSeed(), bindings.length === 2 ? 2 : 1);
    this.runBindings = bindings;
    this.beginLevel();
  }

  private continueRun(saved: RunState): void {
    this.pickDevicesThen(
      (bindings) => {
        this.run = saved;
        this.runBindings = bindings;
        this.beginLevel();
      },
      saved.playerCount === 2 ? 2 : 1,
    );
  }

  /** The join screen: each player presses fire on the device they want. */
  private showJoin(
    onJoined: (bindings: readonly PlayerBinding[]) => void,
    back: () => void = () => {
      this.showTitle();
    },
  ): void {
    this.endSession();
    const slots = new PlayerSlots();
    const join: JoinScreen = buildJoinScreen(this.deps.doc, {
      back,
    });
    this.screens.show(join.screen);
    this.stopTitleLoop = this.deps.frames.subscribe(() => {
      this.deps.devices.poll();
      for (const press of this.deps.devices.presses?.() ?? []) {
        const result = slots.press(press);
        if (result.type === 'leave') {
          back();
          return;
        }
        join.update(slots.devices);
        if (slots.complete) {
          // The fire button that joined must not also shoot in the game.
          onJoined(slots.bindings());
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
          this.leaveGame();
        },
      }),
    );
  }

  private renderPause(index?: number): void {
    this.settingsBack = null;
    this.screens.show(
      buildPauseScreen(
        this.deps.doc,
        {
          resume: () => {
            this.session?.resume();
          },
          settings: () => {
            this.openSettings(() => {
              this.renderPause(1);
            });
          },
          quit: () => {
            this.leaveGame();
          },
        },
        this.single?.pauseQuitLabel,
      ),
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
          touch: this.deps.touch,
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

  /** A campaign level with the player's enemy settings; applies from its start. */
  private withCampaignSettings(level: Level): Level {
    const { campaignMaxAlive, campaignPace } = this.settings;
    return {
      ...level,
      maxAlive: campaignMaxAlive || level.maxAlive,
      spawnIntervalSteps:
        campaignPace === 'level'
          ? level.spawnIntervalSteps
          : EDITOR_PACE_STEPS[campaignPace],
    };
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

  /** Plays one level on its own: no campaign, no saving (prototype, tests, playtests). */
  start(options: StartOptions): GameSession {
    this.playtesting = false;
    return this.startSingle(options);
  }

  /** The generic single-level mode: `start`, and the playtest of the editor. */
  private startSingle(
    options: StartOptions,
    single: SingleLevel | null = null,
  ): GameSession {
    this.endSession();
    this.run = null;
    this.single = single;
    this.last = options;
    const players = options.players ?? 1;
    return this.launch({
      level: options.level,
      players: Array.from({ length: players }, (_, index) => ({
        upgrades: [...(options.upgrades?.[index] ?? [])],
      })),
      seed: options.seed ?? this.deps.nextSeed(),
      reserve: players === 1 ? RESERVE_ONE_PLAYER : RESERVE_TWO_PLAYERS,
      bindings:
        options.bindings ?? (players === 1 ? SINGLE_PLAYER : TWO_PLAYERS),
      realTime: options.realTime,
    });
  }

  /** Starts the level the campaign run is at, saving the run first (FR-13). */
  private beginLevel(): void {
    const run = this.run;
    if (run === null) return;
    this.saveFailed = this.runs.save(run) !== 'saved';
    const index = Math.min(run.level, this.campaign.length - 1);
    const level = this.withCampaignSettings(this.campaign[index]);
    const config = worldConfigFor(run, level);
    this.launch({
      level,
      players: config.players,
      seed: config.seed,
      reserve: config.reserve,
      bindings: this.runBindings,
      introMs: LEVEL_INTRO_MS,
      intro: {
        index: run.level,
        total: CAMPAIGN_LEVELS,
        name: levelName(level),
        newKinds: newEnemyKinds(this.campaign, index),
        saveFailed: this.saveFailed,
      },
    });
  }

  private launch(options: LaunchOptions): GameSession {
    this.endSession();
    const session = new GameSession(
      {
        view: {
          show: (world, alpha) => {
            this.deps.field.show(world, alpha);
            this.hud.update(world, this.score());
          },
        },
        devices: this.deps.devices,
        frames: this.deps.frames,
        focus: this.deps.focus,
      },
      {
        level: options.level,
        players: options.players,
        seed: options.seed,
        reserve: options.reserve,
        bindings: options.bindings,
        realTime: options.realTime,
        introMs: options.intro ? options.introMs : undefined,
      },
    );
    this.session = session;
    this.screens.hide();
    this.hud.show();
    this.deps.resetInput();
    this.deps.sfx?.reset?.();
    if (options.intro) {
      this.deps.sfx?.cue?.('levelStart');
      this.intro.show(options.intro);
      session.onIntroEnd((confirmed) => {
        this.intro.hide();
        // The press that skipped the intro must not also fire in the game.
        if (confirmed) this.deps.resetInput();
      });
    }
    session.onEvents((events, world) => {
      this.deps.field.handle(events, world);
      this.deps.sfx?.handle(events, world);
    });
    session.onMenu((actions) => {
      this.menu(actions);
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

  /** The score the HUD shows: the run so far plus the level being played. */
  private score(): number {
    return (this.run?.score ?? 0) + (this.session?.points ?? 0);
  }

  /** Menu presses while the game is not running. */
  private menu(actions: readonly MenuAction[]): void {
    const upgrade = this.upgrade;
    if (upgrade !== null && this.screens.active === upgrade.screen) {
      // Each player has their own device: read the presses by device.
      for (const press of this.deps.devices.presses?.() ?? []) {
        upgrade.press(press);
        if (this.upgrade !== upgrade) return;
      }
      for (const move of this.deps.devices.movePresses?.() ?? []) {
        upgrade.move(move);
      }
      return;
    }
    this.screens.handle(actions);
  }

  restart(): void {
    if (this.last) this.startSingle(this.last, this.single);
  }

  /** Runs steps of the current session with the given inputs. */
  advance(steps: number, inputs?: readonly PlayerInput[]): void {
    if (!this.session) throw new Error('No level started');
    this.session.advance(steps, inputs);
  }

  snapshot(): AppSnapshot {
    const session = this.session;
    const world = session?.world;
    const run = this.run;
    const upgrade = this.upgrade;
    return {
      // A suspended editor (a playtest, a question) leaves the screen to others.
      screen:
        this.editor !== null && !this.editor.isSuspended
          ? 'editor'
          : (this.screens.active?.element.dataset.screen ??
            (session ? 'game' : 'none')),
      editor: this.editor?.snapshot() ?? null,
      session: session?.state ?? null,
      run:
        run === null
          ? null
          : {
              level: run.level,
              attempt: run.attempt,
              phase: run.phase,
              score: run.score,
              reserve: run.reserve,
              upgrades: run.upgrades.map((owned) => [...owned]),
              playerCount: run.playerCount,
            },
      intro: session?.introActive ?? false,
      upgrade:
        upgrade === null
          ? null
          : {
              ready: upgrade.ready,
              cursors: upgrade.cursors,
              chosen: upgrade.picks,
            },
      players: (world?.tanks ?? [])
        .filter((tank) => tank.kind === 'player')
        .sort((a, b) => a.playerIndex - b.playerIndex)
        .map((tank) => ({
          upgrades: [...tank.upgrades],
          maxHp: tank.maxHp,
          speed: tank.speed,
          cooldown: tank.cooldown,
          liveVolleys: tank.liveVolleys,
          ricochets: tank.ricochets,
          pierces: tank.pierces,
          blastRadius: tank.blastRadius,
          triple: tank.triple,
          shieldRechargeSteps: tank.shieldRechargeSteps,
        })),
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
    } else if (this.run !== null) {
      this.levelEnded(this.run, world);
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
              this.leaveGame();
            },
          },
          this.single?.quitLabel,
        ),
      );
    }
  }

  /** A campaign level is over: choose upgrades, retry, or finish the run. */
  private levelEnded(run: RunState, world: World): void {
    if (world.status !== 'won') {
      const failed = failLevel(run, world.stepCount);
      if (!failed.ok) return;
      this.run = failed.run;
      this.screens.show(
        buildRetryScreen(this.deps.doc, {
          retry: () => {
            this.retry();
          },
          quit: () => {
            this.showTitle();
          },
        }),
      );
      return;
    }
    const done = completeLevel(run, {
      killPoints: this.session?.points ?? 0,
      baseHp: world.base.hp,
      reserve: world.reserve,
      steps: world.stepCount,
    });
    if (!done.ok) return;
    this.run = done.run;
    if (done.run.phase === 'victory') this.showVictory(done.run);
    else if (done.run.phase === 'choosing') this.showUpgrade(done.run);
    else this.beginLevel();
  }

  private retry(): void {
    if (this.run === null) return;
    const next = retryLevel(this.run);
    if (!next.ok) return;
    this.run = next.run;
    this.beginLevel();
  }

  private showVictory(run: RunState): void {
    this.runs.clear();
    const previous = this.runs.best();
    this.runs.saveBest(run.score);
    this.screens.show(
      buildVictoryScreen(
        this.deps.doc,
        {
          score: run.score,
          best: Math.max(previous, run.score),
          newBest: run.score > previous,
          steps: run.steps,
          upgrades: run.upgrades,
        },
        {
          again: () => {
            this.startNewRun(this.runBindings);
          },
          quit: () => {
            this.showTitle();
          },
        },
      ),
    );
  }

  private showUpgrade(run: RunState): void {
    const screen = buildUpgradeScreen(this.deps.doc, {
      level: run.level,
      score: run.score,
      offers: run.upgrades.map((_, player) => upgradeOffers(run, player)),
      owned: run.upgrades,
      bindings: this.runBindings,
      lockMs: UPGRADE_LOCK_MS,
      touch: this.deps.touch,
      onChoose: (player, id) => {
        this.choose(player, id);
      },
    });
    this.upgrade = screen;
    this.stopUpgradeTick = this.deps.frames.subscribe((elapsedMs) => {
      screen.tick(elapsedMs);
    });
    this.screens.show(screen.screen);
    screen.focus();
  }

  /** A player confirmed a card. The next level starts when everyone has. */
  private choose(player: number, id: UpgradeId): void {
    if (this.run === null) return;
    const next = chooseUpgrade(this.run, player, id);
    if (!next.ok) return;
    this.run = next.run;
    this.deps.sfx?.cue?.('upgradePick');
    if (next.run.phase === 'playing') this.beginLevel();
  }

  /** Quit from a game: back to the editor in a playtest, else to the title. */
  private leaveGame(): void {
    if (this.single) this.single.quit();
    else this.showTitle();
  }

  private renderPaused(session: GameSession): void {
    const missing = session.waitingFor;
    if (missing === null) this.renderPause();
    else this.renderLost(missing);
  }

  private endSession(): void {
    if (!this.playtesting) {
      this.editor?.dispose();
      this.editor = null;
    }
    this.stopTitleLoop?.();
    this.stopTitleLoop = null;
    this.stopUpgradeTick?.();
    this.stopUpgradeTick = null;
    this.upgrade = null;
    this.intro.hide();
    if (this.session) {
      this.session.dispose();
      this.session = null;
      this.deps.field.clear();
      this.hud.hide();
    }
  }
}
