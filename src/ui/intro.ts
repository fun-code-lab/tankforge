import type { EnemyKind } from '../core/level/types';
import { t } from '../i18n';

export interface IntroInfo {
  /** Zero-based level index. */
  index: number;
  total: number;
  name: string;
  /** Enemy types that appear for the first time in this level. */
  newKinds: readonly EnemyKind[];
  saveFailed: boolean;
}

const KIND_TEXT = {
  raider: ['enemy.raider', 'enemy.raiderInfo'],
  hunter: ['enemy.hunter', 'enemy.hunterInfo'],
  sniper: ['enemy.sniper', 'enemy.sniperInfo'],
  runner: ['enemy.runner', 'enemy.runnerInfo'],
  rival: ['enemy.rival', 'enemy.rivalInfo'],
  butcher: ['enemy.butcher', 'enemy.butcherInfo'],
} as const;

/**
 * The level introduction: a caption over the field while the game waits. It is
 * not a menu (nothing to focus), so it is a polite live region.
 */
export class Intro {
  readonly element: HTMLElement;

  constructor(private readonly doc: Document) {
    this.element = doc.createElement('div');
    this.element.className = 'intro';
    this.element.setAttribute('aria-live', 'polite');
    this.element.hidden = true;
  }

  get visible(): boolean {
    return !this.element.hidden;
  }

  show(info: IntroInfo): void {
    const lines: { text: string; className: string }[] = [
      {
        text: t('intro.level', {
          n: info.index + 1,
          total: info.total,
          name: info.name,
        }),
        className: 'intro-title',
      },
      ...info.newKinds.map((kind) => ({
        text: t('intro.new', {
          name: t(KIND_TEXT[kind][0]),
          info: t(KIND_TEXT[kind][1]),
        }),
        className: 'intro-new',
      })),
    ];
    if (info.saveFailed) {
      lines.push({ text: t('intro.saveFailed'), className: 'intro-warning' });
    }
    lines.push({ text: t('intro.hint'), className: 'intro-hint' });
    this.element.replaceChildren(
      ...lines.map(({ text, className }) => {
        const paragraph = this.doc.createElement('p');
        paragraph.className = className;
        paragraph.textContent = text;
        return paragraph;
      }),
    );
    this.element.hidden = false;
  }

  hide(): void {
    this.element.hidden = true;
    this.element.replaceChildren();
  }
}
