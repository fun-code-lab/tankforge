import { maxStacks } from '../../core/upgrades/catalog';
import type { UpgradeId } from '../../core/upgrades/catalog';
import { t } from '../../i18n';
import type { PlayerBinding } from '../../input/devices';
import { bindingUses } from '../../input/players';
import type { DevicePress, MovePress } from '../../input/types';
import type { Screen } from '../screen-manager';

export interface UpgradeScreenOptions {
  /** Zero-based index of the level just cleared. */
  level: number;
  score: number;
  /** The three cards of each player; empty when nothing is left to offer. */
  offers: readonly (readonly UpgradeId[])[];
  /** What each player already has, one entry per stack. */
  owned: readonly (readonly UpgradeId[])[];
  /** Which devices drive each player. */
  bindings: readonly PlayerBinding[];
  /** Fire presses are ignored this long after the screen appears. */
  lockMs?: number;
  /** A touch device: the cards are tapped. */
  touch?: boolean;
  /** A player confirmed a card. */
  onChoose: (player: number, id: UpgradeId) => void;
}

interface Half {
  offers: readonly UpgradeId[];
  cards: HTMLElement[];
  list: HTMLElement;
  status: HTMLElement;
  cursor: number;
  chosen: UpgradeId | null;
}

/**
 * Each player picks one of three cards at the same time, with their own
 * device. DOM focus cannot sit in two places, so every half is a listbox whose
 * selected card is named by `aria-activedescendant`, and the choice is also
 * written out as text.
 */
export class UpgradeScreen {
  readonly screen: Screen;
  private readonly halves: Half[] = [];
  private lockedMs: number;

  constructor(
    private readonly doc: Document,
    private readonly options: UpgradeScreenOptions,
  ) {
    this.lockedMs = Math.max(0, options.lockMs ?? 0);
    const element = doc.createElement('section');
    element.className = 'screen screen-upgrade';
    element.dataset.screen = 'upgrade';
    element.setAttribute('role', 'dialog');
    element.setAttribute('aria-modal', 'true');
    const heading = doc.createElement('h1');
    heading.id = 'screen-upgrade-heading';
    heading.textContent = t('upgrade.heading', { n: options.level + 1 });
    element.setAttribute('aria-labelledby', heading.id);
    const score = doc.createElement('p');
    score.textContent = t('upgrade.score', { score: options.score });
    const hint = doc.createElement('p');
    hint.textContent = t(
      options.touch === true ? 'upgrade.hintTouch' : 'upgrade.hint',
    );
    const row = doc.createElement('div');
    row.className = 'upgrade-halves';
    options.offers.forEach((offers, player) => {
      this.halves.push(this.buildHalf(player, offers));
      row.append(this.halfElement(player));
    });
    element.append(heading, score, hint, row);
    this.screen = { element, items: [] };
    this.halves.forEach((half, player) => {
      this.showSelection(player);
      if (half.offers.length === 0) half.status.textContent = t('upgrade.none');
    });
  }

  /** True once every player has confirmed a card (or had none to choose). */
  get complete(): boolean {
    return this.halves.every(
      (half) => half.offers.length === 0 || half.chosen !== null,
    );
  }

  /** False while fire presses are still ignored. */
  get ready(): boolean {
    return this.lockedMs <= 0;
  }

  /** The selected card of each player. */
  get cursors(): number[] {
    return this.halves.map((half) => half.cursor);
  }

  /** What each player confirmed, null while still choosing. */
  get picks(): (UpgradeId | null)[] {
    return this.halves.map((half) => half.chosen);
  }

  /** Lets time pass for the lock after the screen appears. */
  tick(elapsedMs: number): void {
    this.lockedMs = Math.max(0, this.lockedMs - elapsedMs);
  }

  /** Index of the card a player has selected. */
  selected(player: number): number {
    return this.halves[player]?.cursor ?? -1;
  }

  /** What a player confirmed, or null while they are still choosing. */
  chosen(player: number): UpgradeId | null {
    return this.halves[player]?.chosen ?? null;
  }

  /** Puts the browser focus on the first player's list, for screen readers. */
  focus(): void {
    this.halves.find((half) => half.offers.length > 0)?.list.focus();
  }

  /** A fire press confirms the selected card of the player who owns the device. */
  press({ device, action }: DevicePress): void {
    if (action !== 'fire' || device === null || !this.ready) return;
    const player = this.playerOf(device);
    if (player >= 0) this.confirm(player);
  }

  /** Left/up and right/down move the selection of the device's player. */
  move({ device, direction }: MovePress): void {
    const player = this.playerOf(device);
    const half = player < 0 ? undefined : this.halves.at(player);
    if (half === undefined || half.chosen !== null) return;
    const count = half.offers.length;
    if (count === 0) return;
    const delta = direction === 'left' || direction === 'up' ? -1 : 1;
    half.cursor = (half.cursor + delta + count) % count;
    this.showSelection(player);
  }

  private playerOf(device: MovePress['device']): number {
    return this.options.bindings.findIndex((binding) =>
      bindingUses(binding, device),
    );
  }

  private confirm(player: number): void {
    const half = player < 0 ? undefined : this.halves.at(player);
    if (half === undefined || half.chosen !== null) return;
    const id = half.offers.at(half.cursor);
    if (id === undefined) return;
    half.chosen = id;
    this.showSelection(player);
    this.announce();
    this.options.onChoose(player, id);
  }

  /** Tells each player what they chose and whom the game waits for. */
  private announce(): void {
    const single = this.halves.length === 1;
    this.halves.forEach((half, player) => {
      if (half.chosen === null) return;
      const name = t(`upgrade.${half.chosen}.name`);
      const waiting = this.halves.findIndex(
        (other) => other.offers.length > 0 && other.chosen === null,
      );
      const chosen = single
        ? t('upgrade.chosenSingle', { name })
        : t('upgrade.chosen', { n: player + 1, name });
      half.status.textContent =
        waiting >= 0
          ? `${chosen} ${t('upgrade.waiting', { n: waiting + 1 })}`
          : chosen;
    });
  }

  private halfElement(player: number): HTMLElement {
    const half = this.halves[player];
    const section = this.doc.createElement('section');
    section.className = `upgrade-half upgrade-half-${String(player + 1)}`;
    section.dataset.player = String(player);
    const title = this.doc.createElement('h2');
    title.id = `upgrade-title-${String(player)}`;
    title.textContent =
      this.options.offers.length === 1
        ? t('upgrade.single')
        : t('upgrade.player', { n: player + 1 });
    section.setAttribute('role', 'group');
    section.setAttribute('aria-labelledby', title.id);
    section.append(title, half.list, half.status);
    return section;
  }

  private buildHalf(player: number, offers: readonly UpgradeId[]): Half {
    const doc = this.doc;
    const list = doc.createElement('div');
    list.className = 'upgrade-list';
    list.id = `upgrade-list-${String(player)}`;
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', t('upgrade.list', { n: player + 1 }));
    list.tabIndex = offers.length > 0 ? 0 : -1;
    const status = doc.createElement('p');
    status.className = 'upgrade-status';
    status.setAttribute('role', 'status');
    const owned = this.options.owned[player] ?? [];
    const cards = offers.map((id, index) => {
      const card = doc.createElement('div');
      card.className = 'upgrade-card';
      card.id = `upgrade-card-${String(player)}-${String(index)}`;
      card.dataset.upgrade = id;
      card.setAttribute('role', 'option');
      const name = doc.createElement('span');
      name.className = 'upgrade-name';
      name.textContent = t(`upgrade.${id}.name`);
      const effect = doc.createElement('span');
      effect.className = 'upgrade-effect';
      effect.textContent = t(`upgrade.${id}.effect`);
      const stack = doc.createElement('span');
      stack.className = 'upgrade-stack';
      stack.textContent = t('upgrade.stack', {
        owned: owned.filter((own) => own === id).length,
        max: maxStacks(id),
      });
      const mark = doc.createElement('span');
      mark.className = 'upgrade-mark';
      card.append(name, effect, stack, mark);
      card.addEventListener('click', () => {
        const half = this.halves[player];
        if (half.chosen !== null) return;
        half.cursor = index;
        this.confirm(player);
      });
      return card;
    });
    list.append(...cards);
    return { offers, cards, list, status, cursor: 0, chosen: null };
  }

  private showSelection(player: number): void {
    const half = this.halves[player];
    half.cards.forEach((card, index) => {
      const selected = index === half.cursor;
      const chosen = half.chosen !== null && selected;
      card.setAttribute('aria-selected', String(selected));
      card.dataset.selected = String(selected);
      card.dataset.chosen = String(chosen);
      const mark = card.querySelector('.upgrade-mark');
      if (mark) {
        mark.textContent = chosen
          ? t('upgrade.mark.chosen')
          : selected
            ? t('upgrade.mark.selected')
            : '';
      }
    });
    const active = half.cards.at(half.cursor);
    if (active) half.list.setAttribute('aria-activedescendant', active.id);
    half.list.dataset.done = String(half.chosen !== null);
  }
}

export function buildUpgradeScreen(
  doc: Document,
  options: UpgradeScreenOptions,
): UpgradeScreen {
  return new UpgradeScreen(doc, options);
}
