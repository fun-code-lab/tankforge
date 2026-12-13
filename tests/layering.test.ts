import { ESLint } from 'eslint';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const eslint = new ESLint({
  cwd: fileURLToPath(new URL('..', import.meta.url)),
});

async function lintCore(source: string) {
  // Use an existing core path so typed linting loads the DOM-free project.
  const [result] = await eslint.lintText(source, {
    filePath: 'src/core/web-globals.d.ts',
  });
  return result.messages;
}

test('rejects forbidden imports and globals in core', async () => {
  const snippets = [
    ["import 'phaser';", 'no-restricted-imports'],
    ["import '../app/config';", 'layers/imports'],
    ['Math.random();', 'no-restricted-properties'],
    ['Date.now();', 'no-restricted-globals'],
  ] as const;

  for (const [source, ruleId] of snippets) {
    expect(await lintCore(source), source).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ ruleId, severity: 2 }),
      ]),
    );
  }
});

test('accepts clean core code', async () => {
  expect(
    await lintCore(
      'export function double(value: number) { return value * 2; }',
    ),
  ).toEqual([]);
});
