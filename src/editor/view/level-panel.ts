import { t } from '../../i18n';
import {
  ENEMY_KINDS,
  MAX_MAX_ALIVE,
  MAX_NAME_LENGTH,
  MAX_PER_KIND,
  MAX_ROSTER,
  MIN_MAX_ALIVE,
  enemyCounts,
  paceOf,
  setEnemyCount,
  setMaxAlive,
  setName,
  setPace,
} from '../model/document';
import type { EditorDocument, Pace } from '../model/document';
import { problemFixKey, problemTextKey } from './problems';
import type { Checks, ProblemEntry } from './problems';

const PACES: readonly Pace[] = ['slow', 'normal', 'fast'];

export interface PanelHost {
  /** Applies a settings change as one undo step. */
  change(change: (document: EditorDocument) => EditorDocument): void;
  /** The author picked an entry of the list (again to let go of it). */
  choose(entry: ProblemEntry): void;
  play(players: 1 | 2): void;
  share(): void;
}

function create<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const made = doc.createElement(tag);
  made.className = className;
  if (text !== undefined) made.textContent = text;
  return made;
}

/** The short word the toggle in the bar shows next to "Level". */
export function shortStatus(checks: Checks): string {
  const todo = checks.entries.filter(({ kind }) => kind !== 'warning').length;
  if (todo === 0) return t('editor.problems.short.ready');
  const firstIsTodo = checks.entries[0]?.kind === 'todo';
  return firstIsTodo
    ? t('editor.problems.short.todo', { n: todo })
    : t('editor.problems.short.errors', { n: todo });
}

/** The sentence that sums the checks up, also read out by the live region. */
export function summaryOf(checks: Checks): string {
  const blocking = checks.entries.filter(({ kind }) => kind !== 'warning');
  if (blocking.length === 0) {
    const warnings = checks.entries.length;
    return warnings === 0
      ? t('editor.problems.ready')
      : t('editor.problems.readyWarnings', { n: warnings });
  }
  return blocking[0].kind === 'todo'
    ? t('editor.problems.todo', { n: blocking.length })
    : t('editor.problems.errors', { n: blocking.length });
}

/**
 * The level's settings (name, enemies, pace) and the live checks. It draws
 * what it is given and reports what the author did; the document and the
 * validation are the editor screen's.
 */
export class LevelPanel {
  readonly element: HTMLElement;
  readonly toggle: HTMLButtonElement;
  readonly playButton: HTMLButtonElement;
  readonly playTwoButton: HTMLButtonElement;
  readonly shareButton: HTMLButtonElement;
  private readonly name: HTMLInputElement;
  private readonly counts = new Map<string, HTMLInputElement>();
  private readonly total: HTMLElement;
  private readonly maxAlive: HTMLInputElement;
  private readonly pace: HTMLSelectElement;
  private readonly customPace: HTMLOptionElement;
  private readonly summary: HTMLElement;
  private readonly list: HTMLElement;
  private readonly why: HTMLElement;
  private readonly toggleStatus: HTMLElement;
  private readonly itemButtons = new Map<ProblemEntry, HTMLButtonElement>();
  private lastSummary = '';
  private shown: EditorDocument | null = null;

  constructor(
    private readonly doc: Document,
    private readonly host: PanelHost,
  ) {
    this.element = create(doc, 'section', 'editor-panel');
    this.element.id = 'editor-panel';
    this.element.hidden = true;
    this.element.setAttribute('role', 'region');
    this.element.setAttribute('aria-label', t('editor.panel.label'));

    this.toggle = create(doc, 'button', 'editor-button editor-toggle');
    this.toggle.type = 'button';
    this.toggle.setAttribute('aria-expanded', 'false');
    this.toggle.setAttribute('aria-controls', 'editor-panel');
    this.toggle.append(create(doc, 'span', '', t('editor.panel.toggle')));
    this.toggleStatus = create(doc, 'span', 'editor-toggle-status');
    this.toggle.append(this.toggleStatus);
    this.toggle.addEventListener('click', () => {
      this.setOpen(!this.open);
    });

    // Name
    this.name = this.input('text', 'editor-name');
    this.name.maxLength = MAX_NAME_LENGTH;
    this.name.autocomplete = 'off';
    this.name.spellcheck = false;
    this.name.addEventListener('input', () => {
      host.change((document) => setName(document, this.name.value));
    });
    this.name.addEventListener('change', () => {
      this.resync();
    });

    // Enemies
    const enemies = create(doc, 'fieldset', 'editor-fieldset');
    enemies.append(
      create(doc, 'legend', 'editor-legend', t('editor.panel.enemies')),
    );
    for (const kind of ENEMY_KINDS) {
      const input = this.input('number', `editor-count-${kind}`);
      input.min = '0';
      input.max = String(MAX_PER_KIND);
      input.step = '1';
      input.dataset.kind = kind;
      input.addEventListener('input', () => {
        const value = input.valueAsNumber;
        if (Number.isNaN(value)) return;
        host.change((document) => setEnemyCount(document, kind, value));
      });
      input.addEventListener('change', () => {
        this.resync();
      });
      this.counts.set(kind, input);
      enemies.append(this.field(t(`editor.panel.${kind}`), input));
    }
    this.total = create(doc, 'p', 'editor-note');

    // Maximum alive and pace
    this.maxAlive = this.input('number', 'editor-max-alive');
    this.maxAlive.min = String(MIN_MAX_ALIVE);
    this.maxAlive.max = String(MAX_MAX_ALIVE);
    this.maxAlive.step = '1';
    this.maxAlive.addEventListener('input', () => {
      const value = this.maxAlive.valueAsNumber;
      if (Number.isNaN(value)) return;
      host.change((document) => setMaxAlive(document, value));
    });
    this.maxAlive.addEventListener('change', () => {
      this.resync();
    });
    this.pace = create(doc, 'select', 'editor-input');
    this.pace.id = 'editor-pace';
    for (const pace of PACES) {
      const option = create(doc, 'option', '', t(`editor.pace.${pace}`));
      option.value = pace;
      this.pace.append(option);
    }
    this.customPace = create(doc, 'option', '', t('editor.pace.custom'));
    this.customPace.value = 'custom';
    this.customPace.hidden = true;
    this.customPace.disabled = true;
    this.pace.append(this.customPace);
    this.pace.addEventListener('change', () => {
      const chosen = PACES.find((pace) => pace === this.pace.value);
      if (chosen) host.change((document) => setPace(document, chosen));
    });

    // Checks
    this.summary = create(doc, 'p', 'editor-summary');
    this.summary.setAttribute('aria-live', 'polite');
    this.list = create(doc, 'ul', 'editor-checks');
    this.list.setAttribute('aria-label', t('editor.problems.heading'));
    const hint = create(doc, 'p', 'editor-note', t('editor.problems.hint'));

    this.playButton = this.action('editor.play', () => {
      host.play(1);
    });
    this.playTwoButton = this.action('editor.play2', () => {
      host.play(2);
    });
    this.shareButton = this.action('editor.share', () => {
      host.share();
    });
    this.why = create(doc, 'p', 'editor-note editor-why');
    this.why.id = 'editor-why';
    for (const button of [
      this.playButton,
      this.playTwoButton,
      this.shareButton,
    ]) {
      button.setAttribute('aria-describedby', 'editor-why');
    }
    const actions = create(doc, 'div', 'editor-panel-actions');
    actions.append(this.playButton, this.playTwoButton, this.shareButton);

    this.element.append(
      this.field(t('editor.panel.name'), this.name),
      enemies,
      this.total,
      this.field(t('editor.panel.maxAlive'), this.maxAlive),
      this.field(t('editor.panel.pace'), this.pace),
      create(doc, 'h2', 'editor-panel-heading', t('editor.problems.heading')),
      this.summary,
      this.list,
      hint,
      actions,
      this.why,
    );
  }

  get open(): boolean {
    return !this.element.hidden;
  }

  setOpen(open: boolean): void {
    this.element.hidden = !open;
    this.toggle.setAttribute('aria-expanded', String(open));
  }

  /** Shows the document's settings in the fields (a field being typed in is left alone). */
  sync(document: EditorDocument): void {
    this.shown = document;
    const counts = enemyCounts(document);
    this.write(this.name, document.name);
    for (const kind of ENEMY_KINDS) {
      const input = this.counts.get(kind);
      if (input) this.write(input, String(counts[kind]));
    }
    this.write(this.maxAlive, String(document.maxAlive));
    const pace = paceOf(document);
    this.customPace.hidden = pace !== undefined;
    this.pace.value = pace ?? 'custom';
    this.total.textContent = t('editor.panel.total', {
      n: document.roster.length,
    });
    this.total.dataset.full = String(document.roster.length >= MAX_ROSTER);
  }

  /** Shows the results of a validation. */
  showChecks(checks: Checks, selected: ProblemEntry | null): void {
    this.itemButtons.clear();
    const items = checks.entries.map((entry) => {
      const item = create(this.doc, 'li', `editor-check-item ${entry.kind}`);
      const button = create(this.doc, 'button', 'editor-check');
      button.type = 'button';
      button.dataset.code = entry.code;
      button.dataset.kind = entry.kind;
      button.append(
        create(
          this.doc,
          'span',
          'editor-check-kind',
          t(`editor.problem.kind.${entry.kind}`),
        ),
        create(
          this.doc,
          'span',
          'editor-check-text',
          t(problemTextKey(entry.code)),
        ),
        create(
          this.doc,
          'span',
          'editor-check-fix',
          t(problemFixKey(entry.code)),
        ),
      );
      if (entry.cell) {
        button.append(
          create(
            this.doc,
            'span',
            'editor-check-at',
            t('editor.problem.at', {
              x: entry.cell.x + 1,
              y: entry.cell.y + 1,
            }),
          ),
        );
      }
      button.addEventListener('click', () => {
        this.host.choose(entry);
      });
      item.append(button);
      this.itemButtons.set(entry, button);
      return item;
    });
    this.list.replaceChildren(...items);
    this.select(selected);
    const text = summaryOf(checks);
    if (text !== this.lastSummary) {
      this.lastSummary = text;
      this.summary.textContent = text;
    }
    this.toggleStatus.textContent = shortStatus(checks);
    this.setActions(checks.ok, checks);
  }

  /** Marks the chosen entry. */
  select(selected: ProblemEntry | null): void {
    for (const [entry, button] of this.itemButtons) {
      button.setAttribute('aria-pressed', String(entry === selected));
    }
  }

  /** A change is waiting for its validation: playing and sharing wait too. */
  showPending(): void {
    this.toggleStatus.textContent = t('editor.problems.short.checking');
    this.playButton.disabled = true;
    this.playTwoButton.disabled = true;
    this.shareButton.disabled = true;
    this.why.textContent = t('editor.blocked.checking');
    this.element.dataset.checking = 'true';
  }

  get checking(): boolean {
    return this.element.dataset.checking === 'true';
  }

  private setActions(enabled: boolean, checks: Checks): void {
    delete this.element.dataset.checking;
    this.playButton.disabled = !enabled;
    this.playTwoButton.disabled = !enabled;
    this.shareButton.disabled = !enabled;
    const blocking = checks.entries.filter(({ kind }) => kind !== 'warning');
    this.why.textContent = enabled
      ? ''
      : t('editor.blocked', { n: blocking.length });
  }

  private resync(): void {
    if (this.shown) {
      for (const input of [this.name, this.maxAlive, ...this.counts.values()]) {
        input.dataset.stale = 'true';
      }
      this.sync(this.shown);
    }
  }

  /** Writes a field unless the author is typing in it. */
  private write(input: HTMLInputElement, value: string): void {
    const stale = input.dataset.stale === 'true';
    delete input.dataset.stale;
    if (!stale && this.doc.activeElement === input) return;
    if (input.value !== value) input.value = value;
  }

  private input(type: 'text' | 'number', id: string): HTMLInputElement {
    const input = create(this.doc, 'input', 'editor-input');
    input.type = type;
    input.id = id;
    return input;
  }

  private field(label: string, control: HTMLElement): HTMLElement {
    const wrapper = create(this.doc, 'div', 'editor-field');
    const text = create(this.doc, 'label', 'editor-field-label', label);
    text.htmlFor = control.id;
    wrapper.append(text, control);
    return wrapper;
  }

  private action(
    key: 'editor.play' | 'editor.play2' | 'editor.share',
    run: () => void,
  ): HTMLButtonElement {
    const button = create(this.doc, 'button', 'editor-button');
    button.type = 'button';
    button.textContent = t(key);
    button.disabled = true;
    button.addEventListener('click', run);
    return button;
  }
}
