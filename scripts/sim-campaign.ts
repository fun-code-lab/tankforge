import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { STEPS_PER_SECOND } from '../src/core/fixed-step';
import type { Level } from '../src/core/level/types';
import type { UpgradeId } from '../src/core/upgrades/catalog';
import { CAMPAIGN } from '../src/levels';
import { playLevel } from '../tests/support/bot';

/**
 * The bot takes upgrades from this list, one per level already played, and
 * every player takes the same ones. The sixteen entries are every stack there is.
 */
export const BOT_UPGRADES: readonly UpgradeId[] = [
  'rapidFire',
  'armor',
  'piercing',
  'engine',
  'ricochet',
  'shield',
  'explosive',
  'rapidFire',
  'tripleShot',
  'rapidFire',
  'piercing',
  'armor',
  // Every stack there is: the last level starts with nothing left to pick.
  'engine',
  'ricochet',
  'shield',
  'explosive',
];

export interface LevelReport {
  level: number;
  name: string;
  seeds: number;
  wins: number;
  /** Median over all seeds, in seconds. */
  medianSeconds: number;
  /** Median over all seeds; 0 when the base fell. */
  medianBaseHp: number;
  defeats: { base: number; lives: number; timeout: number };
}

function median(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Plays `seeds` games of one level, each with a fresh respawn reserve. */
export function simulateLevel(
  level: Level,
  index: number,
  players: number,
  seeds: number,
): LevelReport {
  const owned = BOT_UPGRADES.slice(0, index);
  const results = Array.from({ length: seeds }, (_, seed) =>
    playLevel({
      level,
      seed,
      upgrades: Array.from({ length: players }, () => owned),
    }),
  );
  const defeats = { base: 0, lives: 0, timeout: 0 };
  for (const { cause } of results) if (cause !== 'won') defeats[cause]++;
  return {
    level: index + 1,
    name: level.name,
    seeds,
    wins: results.filter(({ status }) => status === 'won').length,
    medianSeconds: median(results.map(({ steps }) => steps)) / STEPS_PER_SECOND,
    medianBaseHp: median(results.map(({ baseHp }) => baseHp)),
    defeats,
  };
}

function positiveInteger(text: string | undefined, name: string, max: number) {
  if (text === undefined) return undefined;
  const value = Number(text);
  if (!Number.isInteger(value) || value < 1 || value > max)
    throw new RangeError(
      `--${name} must be a whole number from 1 to ${String(max)}`,
    );
  return value;
}

export function formatReports(reports: readonly LevelReport[]): string {
  const rows = reports.map(({ level, name, seeds, wins, defeats, ...rest }) => [
    String(level),
    name,
    `${String(Math.round((100 * wins) / seeds))}% (${String(wins)}/${String(seeds)})`,
    `${rest.medianSeconds.toFixed(0)} s`,
    String(rest.medianBaseHp),
    `base ${String(defeats.base)}, lives ${String(defeats.lives)}, time ${String(defeats.timeout)}`,
  ]);
  const header = ['Level', 'Name', 'Win rate', 'Median', 'Base HP', 'Defeats'];
  const widths = header.map((title, column) =>
    Math.max(title.length, ...rows.map((row) => row[column].length)),
  );
  const line = (row: string[]) =>
    row.map((cell, column) => cell.padEnd(widths[column])).join('  ');
  return [line(header), ...rows.map(line)].join('\n');
}

function main(): void {
  const { values } = parseArgs({
    options: {
      players: { type: 'string', default: '1' },
      level: { type: 'string' },
      seeds: { type: 'string', default: '20' },
    },
  });
  const players = positiveInteger(values.players, 'players', 2) ?? 1;
  const seeds = positiveInteger(values.seeds, 'seeds', 1000) ?? 20;
  const only = positiveInteger(values.level, 'level', CAMPAIGN.length);
  console.log(
    `Bot, ${String(players)} player${players === 1 ? '' : 's'}, ${String(seeds)} seeds per level`,
  );
  const reports = CAMPAIGN.flatMap((level, index) =>
    only === undefined || only === index + 1
      ? [simulateLevel(level, index, players, seeds)]
      : [],
  );
  console.log(formatReports(reports));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
