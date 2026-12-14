import { writeFileSync } from 'node:fs';
import { format, resolveConfig } from 'prettier';
import { UPGRADE_IDS, maxStacks } from '../src/core/upgrades/catalog';
import type { UpgradeId } from '../src/core/upgrades/catalog';
import { STEPS_PER_SECOND } from '../src/core/fixed-step';
import { Bot } from '../tests/support/bot';
import { GOLDEN_FILE, record } from '../tests/golden/golden';
import type { GoldenFile, GoldenSpec } from '../tests/golden/golden';

/** Every upgrade at its maximum number of stacks. */
function everything(): UpgradeId[] {
  return UPGRADE_IDS.flatMap((id) =>
    Array.from({ length: maxStacks(id) }, () => id),
  );
}

/**
 * Four campaign levels, one or two players, from nothing to every upgrade at
 * maximum. The seeds are fixed; changing any of this changes the file, and
 * that needs an entry in DECISIONS.md.
 */
export const SPECS: readonly GoldenSpec[] = [
  {
    name: 'level 1, one player, no upgrades',
    level: 0,
    players: 1,
    seed: 101,
    upgrades: [[]],
  },
  {
    name: 'level 3, one player, rapid fire and armor',
    level: 2,
    players: 1,
    seed: 303,
    upgrades: [['rapidFire', 'armor']],
  },
  {
    name: 'level 5, two players, mixed upgrades',
    level: 4,
    players: 2,
    seed: 505,
    upgrades: [
      ['rapidFire', 'piercing', 'engine'],
      ['armor', 'ricochet', 'shield'],
    ],
  },
  {
    name: 'level 8, one player, every upgrade at maximum',
    level: 7,
    players: 1,
    seed: 808,
    upgrades: [everything()],
  },
];

const MAX_STEPS = 10 * 60 * STEPS_PER_SECOND;

async function main(): Promise<void> {
  const runs = SPECS.map((spec) => {
    const bots = spec.upgrades.map((_, index) => new Bot(index));
    const run = record(
      spec,
      (world) => bots.map((bot) => bot.act(world)),
      MAX_STEPS,
    );
    console.log(
      `${run.name}: ${String(run.steps)} steps, ${run.status}, ${String(run.hashes.length)} checkpoints`,
    );
    return run;
  });
  const file: GoldenFile = { runs };
  const options = await resolveConfig(GOLDEN_FILE);
  const text = await format(JSON.stringify(file), {
    ...options,
    parser: 'json',
  });
  writeFileSync(GOLDEN_FILE, text, 'utf8');
  console.log(`Wrote ${GOLDEN_FILE}`);
}

await main();
