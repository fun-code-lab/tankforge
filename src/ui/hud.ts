import { BASE_HP } from '../core/balance';
import type { World } from '../core/sim/world';
import { t } from '../i18n';

export interface HudState {
  baseHp: number;
  baseMax: number;
  reserve: number;
  enemiesLeft: number;
  score: number;
}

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
  };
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
    this.element.append(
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
    this.shown = next;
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
