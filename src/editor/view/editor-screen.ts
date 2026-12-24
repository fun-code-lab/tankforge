import { FIELD_HEIGHT, FIELD_WIDTH } from '../../core/level/types';
import type { Cell } from '../../core/geometry';
import type { en } from '../../i18n/en';
import { t } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { isEditableTarget } from '../../input/keyboard';
import type { EditorFieldView } from '../../render/editor-renderer';
import type { TextureKey } from '../../render/texture-keys';
import { canPlay, enemyCounts } from '../model/document';
import type { EditorDocument } from '../model/document';
import { EDITOR_TOOLS, EditorSession } from '../model/tools';
import type { Brush, EditorTool } from '../model/tools';
import { LevelPanel } from './level-panel';
import { pointerToCell } from './pointer';
import { LiveValidation, checkDocument, sameEntry } from './problems';
import type { Checks, ProblemEntry } from './problems';
import { TOOL_KEY_LABELS, commandForKey } from './shortcuts';

/** The part of the field the editor needs. `FieldHandle` provides it. */
export interface EditorField {
  showEditor(view: EditorFieldView | null): void;
  /** The element the field is drawn on; the pointer is read from it. */
  readonly canvas: HTMLElement;
}

export interface EditorScreenDeps {
  doc: Document;
  field: EditorField;
  /** The level to start from. */
  document: EditorDocument;
  /** Leave the editor. Called only after the author agreed to lose any changes. */
  exit: () => void;
  /** Forget keys and presses that the game's input read while the editor was open. */
  resetInput?: () => void;
  /** Play the level being edited (P3.S5). Called only when it can be played. */
  play?: (document: EditorDocument, players: 1 | 2) => void;
  /**
   * Save the level being edited in the library (any draft can be saved). It
   * says whether it worked and what to tell the author; the editor counts the
   * document as saved only when it did.
   */
  save?: (document: EditorDocument) => SaveReport;
  /**
   * Make the link to the level being edited and copy it. Called only when the
   * level can be played. When the browser refused to copy, the report carries
   * the link, which the editor shows in a selected field to copy by hand.
   */
  share?: (document: EditorDocument) => Promise<ShareReport>;
}

/** The outcome of a save, as the editor shows it. */
export interface SaveReport {
  ok: boolean;
  message: string;
}

/** The outcome of sharing: what to tell the author, and a link to copy by hand. */
export interface ShareReport extends SaveReport {
  link?: string;
}

/** What the E2E hook can read about the editor. */
export interface EditorSnapshot {
  tool: EditorTool;
  brush: Brush;
  canUndo: boolean;
  canRedo: boolean;
  dirty: boolean;
  /** The "leave without saving?" question is showing. */
  confirming: boolean;
  /** The help screen is open. */
  helping: boolean;
  name: string;
  terrain: string[];
  base: Cell | null;
  playerSpawns: (Cell | null)[];
  enemySpawns: Cell[];
  enemies: Record<
    'raider' | 'hunter' | 'sniper' | 'runner' | 'rival' | 'butcher',
    number
  >;
  maxAlive: number;
  spawnIntervalSteps: number;
  /** The settings panel is open. */
  panelOpen: boolean;
  /** What the last save said, until the next change. */
  saveNote: string;
  /** The link shown to copy by hand, or an empty string. */
  shareLink: string;
  /** The last validation: what is still to do, wrong or only worth a warning. */
  checks: ProblemEntry[];
  /** A change is waiting for its validation. */
  checking: boolean;
  /** Playing and sharing are enabled. */
  canPlay: boolean;
  /** The entry picked in the list, or null. */
  selected: ProblemEntry | null;
}

/** The editor's texts that take no parameters. */
type PlainKey = {
  [
    K in Extract<MessageKey, `editor.${string}`>
  ]: (typeof en)[K] extends `${string}{${string}` ? never : K;
}[Extract<MessageKey, `editor.${string}`>];

/** The help screen: the keys, then what they do. */
const HELP_ROWS: readonly (readonly [PlainKey, PlainKey])[] = [
  ['editor.helpKeys.paint', 'editor.helpText.paint'],
  ['editor.helpKeys.erase', 'editor.helpText.erase'],
  ['editor.helpKeys.terrain', 'editor.helpText.terrain'],
  ['editor.helpKeys.base', 'editor.helpText.base'],
  ['editor.helpKeys.player', 'editor.helpText.player'],
  ['editor.helpKeys.enemy', 'editor.helpText.enemy'],
  ['editor.helpKeys.brush', 'editor.helpText.brush'],
  ['editor.helpKeys.play', 'editor.helpText.play'],
  ['editor.helpKeys.undo', 'editor.helpText.undo'],
  ['editor.helpKeys.redo', 'editor.helpText.redo'],
  ['editor.helpKeys.save', 'editor.helpText.save'],
  ['editor.helpKeys.help', 'editor.helpText.help'],
  ['editor.helpKeys.exit', 'editor.helpText.exit'],
];

interface ToolInfo {
  name: PlainKey;
  hint?: PlainKey;
  /** What the pointer preview shows; null is an outline only. */
  texture: TextureKey | null;
  /** Colour of the small swatch on the button. */
  swatch: string;
  /** Size of the preview in cells: the brush, or 2 for a placement. */
  placement: boolean;
}

const TOOLS: Readonly<Record<EditorTool, ToolInfo>> = {
  brick: {
    name: 'editor.tool.brick',
    texture: 'terrain.brick',
    swatch: '#b4532a',
    placement: false,
  },
  steel: {
    name: 'editor.tool.steel',
    texture: 'terrain.steel',
    swatch: '#9aa5ad',
    placement: false,
  },
  water: {
    name: 'editor.tool.water',
    texture: 'terrain.water',
    swatch: '#3a78c8',
    placement: false,
  },
  forest: {
    name: 'editor.tool.forest',
    texture: 'terrain.forest',
    swatch: '#2f7d3a',
    placement: false,
  },
  erase: {
    name: 'editor.tool.erase',
    texture: null,
    swatch: 'transparent',
    placement: false,
  },
  base: {
    name: 'editor.tool.base',
    hint: 'editor.tool.baseHint',
    texture: 'base.hp3',
    swatch: '#e8c14a',
    placement: true,
  },
  player1: {
    name: 'editor.tool.player1',
    hint: 'editor.tool.player1Hint',
    texture: 'tank.player1',
    swatch: '#4fae5a',
    placement: true,
  },
  player2: {
    name: 'editor.tool.player2',
    hint: 'editor.tool.player2Hint',
    texture: 'tank.player2',
    swatch: '#a4d0ff',
    placement: true,
  },
  enemy: {
    name: 'editor.tool.enemy',
    hint: 'editor.tool.enemyHint',
    texture: 'marker.spawn',
    swatch: '#d24a3c',
    placement: true,
  },
};

const TERRAIN_TOOLS: readonly EditorTool[] = EDITOR_TOOLS.slice(0, 5);
const PLACE_TOOLS: readonly EditorTool[] = EDITOR_TOOLS.slice(5);
const BRUSHES: readonly Brush[] = [1, 2];
const PLACEMENT_SIZE = 2;

function element<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className: string,
): HTMLElementTagNameMap[K] {
  const created = doc.createElement(tag);
  created.className = className;
  return created;
}

function clampOrigin(cell: Cell, size: number): Cell {
  return {
    x: Math.min(Math.max(cell.x, 0), FIELD_WIDTH - size),
    y: Math.min(Math.max(cell.y, 0), FIELD_HEIGHT - size),
  };
}

/**
 * The level editor over the field: a tool palette in the bar above it, the
 * pointer on the field itself, keyboard shortcuts, and the question before
 * unsaved changes are lost. The document and the undo history live in the
 * `EditorSession`; this class only turns input into calls on it and draws.
 */
export class EditorScreen {
  readonly element: HTMLElement;
  readonly session: EditorSession;
  private baseline: EditorDocument;
  private readonly abort = new AbortController();
  private readonly toolButtons = new Map<EditorTool, HTMLButtonElement>();
  private readonly brushButtons = new Map<Brush, HTMLButtonElement>();
  private readonly undoButton: HTMLButtonElement;
  private readonly redoButton: HTMLButtonElement;
  private readonly exitButton: HTMLButtonElement;
  private readonly saveButton: HTMLButtonElement;
  private readonly saveNote: HTMLElement;
  private readonly linkRow: HTMLElement;
  private readonly linkField: HTMLInputElement;
  private readonly status: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly panel: LevelPanel;
  private readonly validation: LiveValidation;
  private checks: Checks;
  private selected: ProblemEntry | null = null;
  private scheduledFor: EditorDocument;
  private readonly dialog: HTMLElement;
  private readonly helpDialog: HTMLElement;
  private readonly helpButton: HTMLButtonElement;
  private readonly helpClose: HTMLButtonElement;
  private helping = false;
  private readonly keepButton: HTMLButtonElement;
  private readonly discardButton: HTMLButtonElement;
  private hover: Cell | null = null;
  private activePointer: number | null = null;
  private toolBeforeErase: EditorTool | null = null;
  private confirming = false;
  private disposed = false;
  /** A playtest is running: the editor is hidden and ignores input. */
  private suspended = false;
  /** One or two players, as last picked for a playtest (the `T` key repeats it). */
  private playPlayers: 1 | 2 = 1;

  constructor(private readonly deps: EditorScreenDeps) {
    const { doc } = deps;
    this.baseline = deps.document;
    this.session = new EditorSession(deps.document);

    this.element = element(doc, 'section', 'editor');
    this.element.dataset.screen = 'editor';
    this.element.setAttribute('role', 'region');
    this.element.setAttribute('aria-label', t('editor.label'));
    this.element.setAttribute('aria-describedby', 'editor-help');

    this.bar = element(doc, 'div', 'editor-bar');
    this.bar.setAttribute('role', 'toolbar');
    this.bar.setAttribute('aria-label', t('editor.toolbar'));

    const terrain = this.group('editor.group.terrain');
    for (const tool of TERRAIN_TOOLS) terrain.append(this.toolButton(tool));
    const place = this.group('editor.group.place');
    for (const tool of PLACE_TOOLS) place.append(this.toolButton(tool));
    const brush = this.group('editor.group.brush');
    for (const size of BRUSHES) brush.append(this.brushButton(size));
    const edit = this.group('editor.group.edit');
    this.undoButton = this.actionButton('editor.undo', () => {
      this.undo();
    });
    this.redoButton = this.actionButton('editor.redo', () => {
      this.redo();
    });
    edit.append(
      this.undoButton,
      this.redoButton,
      this.actionButton('editor.clear', () => {
        this.session.clear();
        this.say(t('editor.announce.clear'));
        this.refresh();
      }),
    );
    this.saveButton = this.actionButton('editor.save', () => {
      this.save();
    });
    this.saveButton.setAttribute('aria-keyshortcuts', 'Control+S');
    this.saveButton.hidden = deps.save === undefined;
    edit.append(this.saveButton);
    this.helpButton = this.actionButton('editor.helpButton', () => {
      this.toggleHelp();
    });
    this.helpButton.setAttribute('aria-keyshortcuts', 'F1');
    edit.append(this.helpButton);
    this.exitButton = this.actionButton('editor.exit', () => {
      this.requestExit();
    });
    this.exitButton.classList.add('editor-exit');

    this.panel = new LevelPanel(doc, {
      change: (change) => {
        this.session.apply(change);
        this.refresh();
      },
      choose: (entry) => {
        this.choose(entry);
      },
      play: (players) => {
        this.playtest(players);
      },
      share: () => {
        this.share();
      },
    });
    this.checks = checkDocument(deps.document);
    this.scheduledFor = deps.document;
    this.validation = new LiveValidation(() => {
      this.validate();
    });
    this.bar.append(
      terrain,
      place,
      brush,
      edit,
      this.panel.toggle,
      this.exitButton,
    );

    const help = element(doc, 'p', 'editor-hidden');
    help.id = 'editor-help';
    help.textContent = t('editor.help');
    this.status = element(doc, 'div', 'editor-hidden');
    this.status.setAttribute('role', 'status');
    this.status.setAttribute('aria-live', 'polite');

    this.saveNote = element(doc, 'p', 'editor-save-note');
    this.saveNote.setAttribute('role', 'status');
    this.saveNote.hidden = true;

    this.linkRow = element(doc, 'label', 'editor-link');
    this.linkRow.hidden = true;
    this.linkRow.append(t('editor.share.field'));
    this.linkField = element(doc, 'input', 'editor-input editor-link-field');
    this.linkField.type = 'text';
    this.linkField.readOnly = true;
    this.linkField.autocomplete = 'off';
    this.linkRow.append(this.linkField);

    this.dialog = element(doc, 'div', 'editor-dialog');
    this.dialog.hidden = true;
    this.dialog.setAttribute('role', 'dialog');
    this.dialog.setAttribute('aria-modal', 'true');
    this.dialog.setAttribute('aria-labelledby', 'editor-leave-heading');
    this.dialog.setAttribute('aria-describedby', 'editor-leave-detail');
    const heading = element(doc, 'h1', 'editor-dialog-heading');
    heading.id = 'editor-leave-heading';
    heading.textContent = t('editor.leave.heading');
    const detail = element(doc, 'p', 'editor-dialog-detail');
    detail.id = 'editor-leave-detail';
    detail.textContent = t('editor.leave.detail');
    this.keepButton = this.plainButton('editor.leave.keep', () => {
      this.closeDialog();
    });
    this.discardButton = this.plainButton('editor.leave.discard', () => {
      this.leave();
    });
    const answers = element(doc, 'div', 'editor-dialog-buttons');
    answers.append(this.keepButton, this.discardButton);
    this.dialog.append(heading, detail, answers);

    this.helpDialog = element(doc, 'div', 'editor-dialog editor-help-screen');
    this.helpDialog.hidden = true;
    this.helpDialog.setAttribute('role', 'dialog');
    this.helpDialog.setAttribute('aria-modal', 'true');
    this.helpDialog.setAttribute('aria-labelledby', 'editor-help-heading');
    const helpHeading = element(doc, 'h1', 'editor-dialog-heading');
    helpHeading.id = 'editor-help-heading';
    helpHeading.textContent = t('editor.helpScreen.heading');
    const helpList = element(doc, 'dl', 'editor-help-list');
    for (const [keys, text] of HELP_ROWS) {
      const term = element(doc, 'dt', 'editor-help-keys');
      term.textContent = t(keys);
      const description = element(doc, 'dd', 'editor-help-text');
      description.textContent = t(text);
      helpList.append(term, description);
    }
    this.helpClose = this.plainButton('editor.helpScreen.close', () => {
      this.toggleHelp();
    });
    this.helpDialog.append(helpHeading, helpList, this.helpClose);

    this.element.append(
      this.bar,
      this.panel.element,
      help,
      this.status,
      this.saveNote,
      this.linkRow,
      this.dialog,
      this.helpDialog,
    );

    this.listen();
    deps.resetInput?.();
    this.panel.sync(deps.document);
    this.validate();
  }

  /** True while the document differs from the one opened or last saved. */
  get dirty(): boolean {
    return this.session.document !== this.baseline;
  }

  /** The current document counts as saved: leaving no longer asks. */
  markSaved(): void {
    this.baseline = this.session.document;
    this.refresh();
  }

  snapshot(): EditorSnapshot {
    const { document } = this.session;
    return {
      tool: this.session.tool,
      brush: this.session.brush,
      canUndo: this.session.canUndo,
      canRedo: this.session.canRedo,
      dirty: this.dirty,
      confirming: this.confirming,
      helping: this.helping,
      name: document.name,
      terrain: [...document.terrain],
      base: document.base && { ...document.base },
      playerSpawns: document.playerSpawns.map((cell) => cell && { ...cell }),
      enemySpawns: document.enemySpawns.map((cell) => ({ ...cell })),
      enemies: { ...enemyCounts(document) },
      maxAlive: document.maxAlive,
      spawnIntervalSteps: document.spawnIntervalSteps,
      panelOpen: this.panel.open,
      saveNote: this.saveNote.hidden ? '' : this.saveNote.textContent,
      shareLink: this.linkRow.hidden ? '' : this.linkField.value,
      checks: this.checks.entries.map((entry) => ({
        ...entry,
        ...(entry.cell ? { cell: { ...entry.cell } } : {}),
      })),
      checking: this.validation.pending,
      canPlay: this.canStart(),
      selected: this.selected && { ...this.selected },
    };
  }

  /** Leaves at once when nothing would be lost, otherwise asks first. */
  requestExit(): void {
    if (this.confirming) return;
    this.session.endStroke();
    if (!this.dirty) {
      this.leave();
      return;
    }
    this.confirming = true;
    this.dialog.hidden = false;
    this.bar.setAttribute('inert', '');
    this.panel.element.setAttribute('inert', '');
    this.keepButton.focus();
    this.refresh();
  }

  /** Puts the keyboard focus on the first tool, so a keyboard user can start. */
  focus(): void {
    this.toolButtons.get(this.session.tool)?.focus();
  }

  /** True while a playtest has the field. */
  get isSuspended(): boolean {
    return this.suspended;
  }

  /**
   * Hides the editor for a playtest. The document and the undo history stay
   * as they are, and no listener is added or removed, so going back and forth
   * does not accumulate anything.
   */
  suspend(): void {
    if (this.suspended || this.disposed) return;
    this.session.endStroke();
    this.activePointer = null;
    this.toolBeforeErase = null;
    this.hover = null;
    this.suspended = true;
    this.element.hidden = true;
    this.deps.field.showEditor(null);
    this.deps.resetInput?.();
  }

  /** Shows the editor again, exactly as it was left. */
  resume(): void {
    if (!this.suspended || this.disposed) return;
    this.suspended = false;
    this.element.hidden = false;
    this.deps.resetInput?.();
    this.refresh();
    this.focus();
  }

  /** Stops listening and takes the editor off the field. Safe to call twice. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.abort.abort();
    this.validation.cancel();
    this.element.remove();
    this.deps.field.showEditor(null);
    this.deps.resetInput?.();
  }

  // ------------------------------------------------------------- building

  private group(label: PlainKey): HTMLElement {
    const group = element(this.deps.doc, 'div', 'editor-group');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', t(label));
    return group;
  }

  private plainButton(label: PlainKey, action: () => void): HTMLButtonElement {
    const button = element(this.deps.doc, 'button', 'editor-button');
    button.type = 'button';
    button.textContent = t(label);
    button.addEventListener('click', action);
    return button;
  }

  private actionButton(label: PlainKey, action: () => void): HTMLButtonElement {
    return this.plainButton(label, action);
  }

  private toolButton(tool: EditorTool): HTMLButtonElement {
    const info = TOOLS[tool];
    const { doc } = this.deps;
    const button = element(doc, 'button', 'editor-button editor-tool');
    button.type = 'button';
    button.dataset.tool = tool;
    const swatch = element(doc, 'span', 'editor-swatch');
    swatch.setAttribute('aria-hidden', 'true');
    swatch.style.backgroundColor = info.swatch;
    const label = element(doc, 'span', 'editor-label');
    label.textContent = t(info.name);
    const key = element(doc, 'span', 'editor-key');
    key.setAttribute('aria-hidden', 'true');
    key.textContent = TOOL_KEY_LABELS[tool];
    button.append(swatch, label, key);
    const title = `${t(info.hint ?? info.name)} (${TOOL_KEY_LABELS[tool]})`;
    button.title = title;
    if (tool !== 'player2') {
      button.setAttribute('aria-keyshortcuts', TOOL_KEY_LABELS[tool]);
    }
    button.addEventListener('click', () => {
      this.pickTool(tool);
    });
    this.toolButtons.set(tool, button);
    return button;
  }

  private brushButton(size: Brush): HTMLButtonElement {
    const button = this.plainButton(
      size === 1 ? 'editor.brush1' : 'editor.brush2',
      () => {
        this.pickBrush(size);
      },
    );
    button.dataset.brush = String(size);
    button.setAttribute('aria-keyshortcuts', size === 1 ? '[' : ']');
    this.brushButtons.set(size, button);
    return button;
  }

  // -------------------------------------------------------------- input

  private listen(): void {
    const { doc, field } = this.deps;
    const { signal } = this.abort;
    const canvas = field.canvas;
    doc.addEventListener('keydown', this.onKeyDown, { signal });
    doc.defaultView?.addEventListener('beforeunload', this.onBeforeUnload, {
      signal,
    });
    this.dialog.addEventListener('keydown', this.onDialogKey, { signal });
    this.helpDialog.addEventListener(
      'keydown',
      (event) => {
        // The close button is the only stop, so Tab stays on it.
        if (event.key === 'Tab') event.preventDefault();
      },
      { signal },
    );
    canvas.addEventListener('pointerdown', this.onPointerDown, { signal });
    canvas.addEventListener('pointermove', this.onPointerMove, { signal });
    canvas.addEventListener('pointerup', this.onPointerEnd, { signal });
    canvas.addEventListener('pointercancel', this.onPointerEnd, { signal });
    canvas.addEventListener('lostpointercapture', this.onPointerEnd, {
      signal,
    });
    canvas.addEventListener(
      'pointerleave',
      () => {
        if (this.activePointer === null) {
          this.hover = null;
          this.refresh();
        }
      },
      { signal },
    );
    canvas.addEventListener(
      'contextmenu',
      (event) => {
        event.preventDefault();
      },
      { signal },
    );
  }

  private readonly onBeforeUnload = (event: BeforeUnloadEvent): void => {
    if (!this.dirty) return;
    // Cancelling the event makes the browser ask before the page goes away.
    event.preventDefault();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (this.suspended) return;
    // Typing a name (or anything else) must never act as a shortcut.
    if (isEditableTarget(event.target)) return;
    if (this.helping) {
      if (event.key === 'Escape' || event.key === 'F1' || event.key === '?') {
        event.preventDefault();
        this.toggleHelp();
      }
      return;
    }
    if (this.confirming) {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.closeDialog();
      }
      return;
    }
    const command = commandForKey(event);
    if (command === null) return;
    // Holding a key repeats only undo and redo; the rest would be noise.
    if (event.repeat && command.type !== 'undo' && command.type !== 'redo') {
      return;
    }
    event.preventDefault();
    switch (command.type) {
      case 'tool':
        this.pickTool(command.tool);
        break;
      case 'player':
        this.pickTool(this.session.tool === 'player1' ? 'player2' : 'player1');
        break;
      case 'brush':
        this.pickBrush(command.brush);
        break;
      case 'undo':
        this.undo();
        break;
      case 'redo':
        this.redo();
        break;
      case 'play':
        this.playtest(this.playPlayers);
        break;
      case 'save':
        this.save();
        break;
      case 'help':
        this.toggleHelp();
        break;
      case 'exit':
        this.requestExit();
        break;
    }
  };

  /** Tab stays inside the question. */
  private readonly onDialogKey = (event: KeyboardEvent): void => {
    if (event.key === 'Tab') {
      const first = this.keepButton;
      const last = this.discardButton;
      const active = this.deps.doc.activeElement;
      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  private cellOf(event: PointerEvent): Cell | null {
    return pointerToCell(
      event.clientX,
      event.clientY,
      this.deps.field.canvas.getBoundingClientRect(),
    );
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (
      this.suspended ||
      this.confirming ||
      this.helping ||
      this.activePointer !== null
    )
      return;
    // Left paints, right erases; any other button is left to the browser.
    if (event.button !== 0 && event.button !== 2) return;
    const cell = this.cellOf(event);
    if (cell === null) return;
    event.preventDefault();
    try {
      this.deps.field.canvas.setPointerCapture(event.pointerId);
    } catch {
      // The browser refuses a pointer that is no longer active: the stroke
      // then simply ends with the next event, which is what we want.
    }
    this.activePointer = event.pointerId;
    if (event.button === 2) {
      this.toolBeforeErase = this.session.tool;
      this.session.setTool('erase');
    }
    this.hover = cell;
    this.session.pointerDown(cell);
    this.refresh();
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (this.suspended) return;
    const cell = this.cellOf(event);
    this.hover = cell;
    if (
      cell !== null &&
      this.activePointer === event.pointerId &&
      !this.confirming
    ) {
      this.session.pointerMove(cell);
    }
    this.refresh();
  };

  private readonly onPointerEnd = (event: PointerEvent): void => {
    if (this.activePointer !== event.pointerId) return;
    this.activePointer = null;
    this.session.endStroke();
    if (this.toolBeforeErase !== null) {
      this.session.setTool(this.toolBeforeErase);
      this.toolBeforeErase = null;
    }
    this.refresh();
  };

  // ------------------------------------------------------------ commands

  private pickTool(tool: EditorTool): void {
    this.session.setTool(tool);
    this.say(t('editor.announce.tool', { name: t(TOOLS[tool].name) }));
    this.refresh();
  }

  private pickBrush(size: Brush): void {
    this.session.setBrush(size);
    this.say(
      t('editor.announce.brush', {
        name: t(size === 1 ? 'editor.brush1' : 'editor.brush2'),
      }),
    );
    this.refresh();
  }

  private undo(): void {
    if (!this.session.canUndo) return;
    this.session.undo();
    this.say(t('editor.announce.undo'));
    this.refresh();
  }

  private redo(): void {
    if (!this.session.canRedo) return;
    this.session.redo();
    this.say(t('editor.announce.redo'));
    this.refresh();
  }

  /** Shows or hides the list of tools and shortcuts. */
  private toggleHelp(): void {
    if (this.confirming || this.suspended || this.disposed) return;
    this.session.endStroke();
    this.helping = !this.helping;
    this.helpDialog.hidden = !this.helping;
    this.bar.toggleAttribute('inert', this.helping);
    this.panel.element.toggleAttribute('inert', this.helping);
    if (this.helping) this.helpClose.focus();
    else this.helpButton.focus();
    this.refresh();
  }

  private closeDialog(): void {
    if (!this.confirming) return;
    this.confirming = false;
    this.dialog.hidden = true;
    this.bar.removeAttribute('inert');
    this.panel.element.removeAttribute('inert');
    this.exitButton.focus();
    this.refresh();
  }

  private leave(): void {
    this.deps.exit();
  }

  /** Playing and sharing need a validation that is current and clean. */
  private canStart(): boolean {
    return (
      !this.validation.pending &&
      this.checks.document === this.session.document &&
      this.checks.ok
    );
  }

  /** Plays the draft when it can be played; `players` is remembered for `T`. */
  private playtest(players: 1 | 2): void {
    if (this.confirming || this.suspended) return;
    this.session.endStroke();
    this.validation.flush();
    if (!this.canStart() || !canPlay(this.session.document)) return;
    this.playPlayers = players;
    this.deps.play?.(this.session.document, players);
  }

  /** Saves the draft, whatever its state, and says how it went. */
  private save(): void {
    if (this.confirming || this.suspended || !this.deps.save) return;
    this.session.endStroke();
    const report = this.deps.save(this.session.document);
    if (report.ok) this.markSaved();
    this.saveNote.textContent = report.message;
    this.saveNote.hidden = false;
    this.saveNote.classList.toggle('editor-save-failed', !report.ok);
  }

  /** Makes the link to the draft and says whether it was copied. */
  private share(): void {
    const share = this.deps.share;
    if (!share || this.confirming || this.suspended) return;
    this.session.endStroke();
    this.validation.flush();
    // The panel's button is only a view of `canPlay`: ask again here.
    if (!this.canStart() || !canPlay(this.session.document)) return;
    const shared = this.session.document;
    void share(shared).then((report) => {
      // The author may have gone on editing while the link was being made.
      if (this.disposed || this.session.document !== shared) return;
      this.saveNote.textContent = report.message;
      this.saveNote.hidden = false;
      this.saveNote.classList.toggle('editor-save-failed', !report.ok);
      this.linkRow.hidden = report.link === undefined;
      if (report.link !== undefined) {
        this.linkField.value = report.link;
        // Selected, so one Ctrl+C copies it.
        this.linkField.focus();
        this.linkField.select();
      }
    });
  }

  private validate(): void {
    this.validation.cancel();
    const { document } = this.session;
    this.scheduledFor = document;
    this.checks = checkDocument(document);
    const previous = this.selected;
    this.selected = previous
      ? (this.checks.entries.find((entry) => sameEntry(entry, previous)) ??
        null)
      : null;
    this.panel.showChecks(this.checks, this.selected);
    this.refresh();
  }

  /** Picks an entry of the list: mark it on the field, or pick the tool that fixes it. */
  private choose(entry: ProblemEntry): void {
    const current = this.selected;
    this.selected = current && sameEntry(current, entry) ? null : entry;
    this.panel.select(this.selected);
    if (this.selected && entry.kind === 'todo') {
      this.pickTool(
        entry.code === 'player2'
          ? 'player2'
          : entry.code === 'player1'
            ? 'player1'
            : 'base',
      );
      return;
    }
    this.refresh();
  }

  private say(text: string): void {
    this.status.textContent = text;
  }

  // ------------------------------------------------------------- drawing

  private cursorView(): EditorFieldView['cursor'] {
    if (this.hover === null || this.confirming) return null;
    const info = TOOLS[this.session.tool];
    const size = info.placement ? PLACEMENT_SIZE : this.session.brush;
    return {
      cell: info.placement ? clampOrigin(this.hover, size) : this.hover,
      size,
      texture: info.texture,
    };
  }

  private refresh(): void {
    if (this.disposed || this.suspended) return;
    const { document } = this.session;
    if (document !== this.scheduledFor) {
      this.scheduledFor = document;
      this.saveNote.hidden = true;
      this.linkRow.hidden = true;
      this.panel.sync(document);
      this.panel.showPending();
      this.validation.schedule();
    }
    const marked = this.selected?.cell;
    this.deps.field.showEditor({
      terrain: document.terrain,
      base: document.base,
      playerSpawns: document.playerSpawns,
      enemySpawns: document.enemySpawns,
      cursor: this.cursorView(),
      marks: marked ? [marked] : [],
    });
    for (const [tool, button] of this.toolButtons) {
      button.setAttribute('aria-pressed', String(tool === this.session.tool));
    }
    for (const [size, button] of this.brushButtons) {
      button.setAttribute('aria-pressed', String(size === this.session.brush));
    }
    this.undoButton.disabled = !this.session.canUndo;
    this.redoButton.disabled = !this.session.canRedo;
  }
}
