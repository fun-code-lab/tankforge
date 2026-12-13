import { ESLint } from 'eslint';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const eslint = new ESLint({
  cwd: fileURLToPath(new URL('..', import.meta.url)),
  overrideConfig: {
    languageOptions: {
      // Check the snippets with the production lint rules and an isolated
      // TypeScript project, so a forbidden import cannot load Phaser's types.
      parserOptions: {
        project: ['./tests/fixtures/tsconfig.layering.json'],
        // Read lintText's in-memory source even when CI=true.
        disallowAutomaticSingleRunInference: true,
      },
    },
  },
});

async function lintCore(source: string) {
  // Use a core path to exercise the directory-specific lint rules.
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
