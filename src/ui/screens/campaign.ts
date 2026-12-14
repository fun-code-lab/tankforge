import { STEPS_PER_SECOND } from '../../core/fixed-step';
import type { UpgradeId } from '../../core/upgrades/catalog';
import { t } from '../../i18n';
import type { Screen } from '../screen-manager';
import { buildMenu } from './menu';

/** A level of the campaign was lost: retry it or leave. */
export function buildRetryScreen(
  doc: Document,
  actions: { retry: () => void; quit: () => void },
): Screen {
  return buildMenu(doc, {
    id: 'lost',
    heading: t('result.lost'),
    lines: [t('result.lostDetail'), t('campaign.lostDetail')],
    modal: true,
    items: [
      { label: t('campaign.retry'), action: actions.retry },
      { label: t('result.quit'), action: actions.quit },
    ],
  });
}

/** Starting a new run while one is saved: the safe answer comes first. */
export function buildReplaceRunScreen(
  doc: Document,
  saved: { level: number; total: number },
  actions: { keep: () => void; replace: () => void },
): Screen {
  return buildMenu(doc, {
    id: 'confirm-new-run',
    heading: t('confirm.heading'),
    lines: [t('confirm.detail', { level: saved.level, total: saved.total })],
    modal: true,
    items: [
      { label: t('confirm.keep'), action: actions.keep },
      { label: t('confirm.replace'), action: actions.replace },
    ],
    onBack: actions.keep,
  });
}

export interface VictoryStats {
  score: number;
  best: number;
  newBest: boolean;
  steps: number;
  /** The upgrades of each player, one entry per stack. */
  upgrades: readonly (readonly UpgradeId[])[];
}

export function formatTime(steps: number): string {
  const seconds = Math.floor(steps / STEPS_PER_SECOND);
  const minutes = Math.floor(seconds / 60);
  const rest = String(seconds % 60).padStart(2, '0');
  return `${String(minutes)}:${rest}`;
}

/** "Ricochet ×2, Armor": each upgrade once, with its stacks when more than one. */
export function describeUpgrades(owned: readonly UpgradeId[]): string {
  if (owned.length === 0) return t('victory.noUpgrades');
  const counts = new Map<UpgradeId, number>();
  for (const id of owned) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts]
    .map(([id, count]) => {
      const name = t(`upgrade.${id}.name`);
      return count > 1 ? `${name} ×${String(count)}` : name;
    })
    .join(', ');
}

export function buildVictoryScreen(
  doc: Document,
  stats: VictoryStats,
  actions: { again: () => void; quit: () => void },
): Screen {
  const lines = [
    t('victory.detail'),
    t('victory.score', { score: stats.score }),
    stats.newBest
      ? t('victory.newBest')
      : t('victory.best', { score: stats.best }),
    t('victory.time', { time: formatTime(stats.steps) }),
    ...stats.upgrades.map((owned, player) =>
      t('victory.upgrades', {
        n: player + 1,
        list: describeUpgrades(owned),
      }),
    ),
  ];
  return buildMenu(doc, {
    id: 'victory',
    heading: t('victory.heading'),
    lines,
    modal: true,
    items: [
      { label: t('victory.again'), action: actions.again },
      { label: t('victory.quit'), action: actions.quit },
    ],
  });
}
