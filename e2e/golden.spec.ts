import { readFileSync } from 'node:fs';
import { decodeInputs, splitAt } from '../tests/golden/codec';
import type { GoldenFile } from '../tests/golden/golden';
import { expect, test } from './support/page';

const HASH_EVERY = 600;

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8')) as unknown;
}

const { runs } = readJson('tests/golden/runs.json') as GoldenFile;

// NFR-1: the browser must give the hash Node gave when the runs were recorded.
// The browser engine here is the project's (Chromium and Firefox).
for (const run of runs) {
  test(`gives the same hash in the browser as in Node: ${run.name}`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const level = readJson(
      `src/levels/campaign/${String(run.level + 1).padStart(2, '0')}.json`,
    );
    await page.goto('./');
    await page.waitForFunction(() => window.__tankforge?.ready === true);
    await page.evaluate(
      ({ level: start, seed, players, upgrades }) => {
        window.__tankforge?.start({
          level: start,
          seed,
          players,
          upgrades,
        });
      },
      {
        level,
        seed: run.seed,
        players: run.players,
        upgrades: run.upgrades,
      },
    );

    const hashes: string[] = [];
    let steps = 0;
    for (const piece of splitAt(
      decodeInputs(run.inputs, run.players),
      HASH_EVERY,
    )) {
      // `advance` stops by itself when the level ends, as the replay in Node.
      const hash = await page.evaluate(
        ({ count, inputs }) => {
          window.__tankforge?.advance(count, inputs);
          return window.__tankforge?.hash() ?? '';
        },
        { count: piece.steps, inputs: piece.inputs },
      );
      steps += piece.steps;
      if (steps % HASH_EVERY === 0 && steps <= run.steps) hashes.push(hash);
    }

    const final = await page.evaluate(() => ({
      hash: window.__tankforge?.hash(),
      steps: window.__tankforge?.state().stepCount,
      status: window.__tankforge?.state().status,
    }));
    expect(hashes).toEqual(run.hashes);
    expect(final).toEqual({
      hash: run.finalHash,
      steps: run.steps,
      status: run.status,
    });
  });
}
