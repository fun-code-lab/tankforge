import { BASE_HP } from '../core/balance';
import type { World } from '../core/sim/world';
import { t } from '../i18n';

export interface HudState {
  baseHp: number;
  baseMax: number;
  reserve: number;
  enemiesLeft: number;
  score: number;
  /** Per player: in play, coming back after a loss, or out. Empty for one player. */
  players: PlayerStatus[];
}

export type PlayerStatus = 'in' | 'respawning' | 'out';

/** Everything the bar shows, read from the world. Enemies left include the roster not yet spawned. */
export function hudState(world: World, score = 0): HudState {
  return {
    baseHp: Math.max(0, world.base.hp),
    baseMax: BASE_HP,
    reserve: world.reserve,
    enemiesLeft:
      world.rosterLeft +
      world.tanks.filter((tank) => tank.kind !== 'player' && tank.hp > 0)
        .length,
    score,
    players:
      world.playerCount < 2
        ? []
        : Array.from({ length: world.playerCount }, (_, index) =>
            playerStatus(world, index),
          ),
  };
}

function playerStatus(world: World, index: number): PlayerStatus {
  if (
    world.tanks.some(
      (tank) =>
        tank.kind === 'player' && tank.playerIndex === index && tank.hp > 0,
    )
  ) {
    return 'in';
  }
  return world.pendingRespawns.some((p) => p.playerIndex === index)
    ? 'respawning'
    : 'out';
}

interface Item {
  root: HTMLElement;
  icons: HTMLElement;
  value: HTMLElement;
}

function makeItem(
  doc: Document,
  name: string,
  caption: string,
  iconClass: string,
): Item {
  const root = doc.createElement('div');
  root.className = 'hud-item';
  root.dataset.hud = name;
  const label = doc.createElement('span');
  label.className = 'hud-caption';
  label.setAttribute('aria-hidden', 'true');
  label.textContent = caption;
  const icons = doc.createElement('span');
  icons.className = `hud-icons ${iconClass}`;
  icons.setAttribute('role', 'img');
  const value = doc.createElement('span');
  value.className = 'hud-value';
  value.setAttribute('aria-hidden', 'true');
  root.append(label, icons, value);
  return { root, icons, value };
}

const STATE_TEXT = {
  in: 'hud.playerIn',
  respawning: 'hud.playerRespawning',
  out: 'hud.playerOut',
} as const;

function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

function setAttr(element: HTMLElement, name: string, text: string): void {
  if (element.getAttribute(name) !== text) element.setAttribute(name, text);
}

/** The bar above the field. `update` touches the DOM only where a value changed. */
export class Hud {
  readonly element: HTMLElement;
  private readonly base: Item;
  private readonly reserve: Item;
  private readonly enemies: Item;
  private readonly score: Item;
  private readonly players: Item;
  private badges: HTMLElement[] = [];
  private shown: HudState | null = null;
  private reserveIcons = 0;

  constructor(private readonly doc: Document) {
    this.element = doc.createElement('div');
    this.element.className = 'hud';
    this.element.setAttribute('role', 'group');
    this.element.setAttribute('aria-label', t('hud.label'));
    this.base = makeItem(doc, 'base', t('hud.base'), 'icons-base');
    this.reserve = makeItem(doc, 'reserve', t('hud.reserve'), 'icons-reserve');
    this.enemies = makeItem(doc, 'enemies', t('hud.enemies'), 'icons-enemies');
    this.score = makeItem(doc, 'score', t('hud.score'), 'icons-score');
    this.players = makeItem(doc, 'players', t('hud.players'), 'icons-players');
    this.players.root.hidden = true;
    this.players.value.remove();
    this.players.icons.setAttribute('role', 'group');
    this.players.icons.setAttribute('aria-label', t('hud.players'));
    this.element.append(
      this.players.root,
      this.base.root,
      this.reserve.root,
      this.enemies.root,
      this.score.root,
    );
    const marker = doc.createElement('span');
    marker.className = 'hud-icon hud-icon-enemy';
    this.enemies.icons.append(marker);
    const star = doc.createElement('span');
    star.className = 'hud-icon hud-icon-score';
    this.score.icons.append(star);
    this.element.hidden = true;
  }

  show(): void {
    this.element.hidden = false;
  }

  hide(): void {
    this.element.hidden = true;
    this.shown = null;
  }

  update(world: World, score = 0): void {
    const next = hudState(world, score);
    const prev = this.shown;
    if (prev === null || prev.baseMax !== next.baseMax) this.buildBase(next);
    if (prev === null || prev.baseHp !== next.baseHp) this.showBase(next);
    if (prev === null || prev.reserve !== next.reserve) this.showReserve(next);
    if (prev === null || prev.enemiesLeft !== next.enemiesLeft) {
      setText(this.enemies.value, String(next.enemiesLeft));
      setAttr(
        this.enemies.icons,
        'aria-label',
        t('hud.enemiesLabel', { count: next.enemiesLeft }),
      );
    }
    if (prev === null || prev.score !== next.score) {
      setText(this.score.value, String(next.score));
      setAttr(
        this.score.icons,
        'aria-label',
        t('hud.scoreLabel', { score: next.score }),
      );
    }
    this.showPlayers(next, prev);
    this.shown = next;
  }

  /**
   * One badge per player in a two-player game. Each carries the player's
   * colour and as many stripes as its number, as on the tank itself.
   */
  private showPlayers(next: HudState, prev: HudState | null): void {
    const hidden = next.players.length === 0;
    if (this.players.root.hidden !== hidden) this.players.root.hidden = hidden;
    if (this.badges.length !== next.players.length) {
      this.badges = next.players.map((_, index) => this.makeBadge(index));
      this.players.icons.replaceChildren(...this.badges);
    }
    next.players.forEach((status, index) => {
      if (prev?.players[index] === status && prev.players.length > 0) return;
      const badge = this.badges[index];
      badge.dataset.state = status;
      setAttr(
        badge,
        'aria-label',
        t('hud.playerLabel', {
          n: index + 1,
          state: t(STATE_TEXT[status]),
        }),
      );
    });
  }

  private makeBadge(index: number): HTMLElement {
    const badge = this.doc.createElement('span');
    badge.className = `hud-badge hud-badge-${String(index + 1)}`;
    badge.dataset.player = String(index);
    badge.setAttribute('role', 'img');
    const name = this.doc.createElement('span');
    name.setAttribute('aria-hidden', 'true');
    name.textContent = t('hud.player', { n: index + 1 });
    const stripes = this.doc.createElement('span');
    stripes.className = 'hud-stripes';
    stripes.setAttribute('aria-hidden', 'true');
    for (let stripe = 0; stripe <= index; stripe++) {
      const bar = this.doc.createElement('span');
      bar.className = 'hud-stripe';
      stripes.append(bar);
    }
    badge.append(name, stripes);
    return badge;
  }

  private buildBase(state: HudState): void {
    this.base.icons.replaceChildren();
    for (let index = 0; index < state.baseMax; index++) {
      const pip = this.doc.createElement('span');
      pip.className = 'hud-icon hud-icon-pip';
      this.base.icons.append(pip);
    }
  }

  private showBase(state: HudState): void {
    [...this.base.icons.children].forEach((pip, index) => {
      (pip as HTMLElement).dataset.lit = String(index < state.baseHp);
    });
    setText(this.base.value, String(state.baseHp));
    setAttr(
      this.base.icons,
      'aria-label',
      t('hud.baseLabel', { hp: state.baseHp, max: state.baseMax }),
    );
  }

  private showReserve(state: HudState): void {
    while (this.reserveIcons < state.reserve) {
      const tank = this.doc.createElement('span');
      tank.className = 'hud-icon hud-icon-tank';
      this.reserve.icons.append(tank);
      this.reserveIcons++;
    }
    while (this.reserveIcons > state.reserve) {
      this.reserve.icons.lastElementChild?.remove();
      this.reserveIcons--;
    }
    setText(this.reserve.value, String(state.reserve));
    setAttr(
      this.reserve.icons,
      'aria-label',
      t('hud.reserveLabel', { count: state.reserve }),
    );
  }
}
