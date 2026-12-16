import { existsSync, globSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateLevel } from '../src/core/level/validate';

const root = new URL('../', import.meta.url);

function read(path: string): string {
  return readFileSync(new URL(path, root), 'utf8');
}

describe('documentation', () => {
  it('the example in level-format.md is a valid level', () => {
    const doc = read('docs/level-format.md');
    const blocks = [...doc.matchAll(/```json\n([\s\S]*?)```/g)].map(
      (match) => match[1],
    );
    expect(blocks.length).toBeGreaterThan(0);
    for (const block of blocks) {
      const result = validateLevel(JSON.parse(block));
      expect(result.ok).toBe(true);
    }
  });

  it('every test file named in the traceability table exists', () => {
    const spec = read('docs/specs/SPEC.md');
    const start = spec.indexOf('### Traceability');
    const end = spec.indexOf('\n## ', start);
    const table = spec.slice(start, end);
    const named = new Set(
      [...table.matchAll(/`([\w.-]+\.(?:test|spec)\.ts)`/g)].map(
        (match) => match[1],
      ),
    );
    expect(named.size).toBeGreaterThan(40);
    const existing = new Set(
      globSync('{src,tests,scripts,e2e}/**/*.{test,spec}.ts', {
        cwd: new URL('.', root),
      }).map((path) => basename(path)),
    );
    expect([...named].filter((name) => !existing.has(name))).toEqual([]);
  });

  it('links between the documents point at files that exist', () => {
    for (const file of ['README.md', 'CONTRIBUTING.md']) {
      const links = [...read(file).matchAll(/\]\(((?:docs\/|[A-Z])[^)#]*)\)/g)];
      for (const link of links)
        expect(existsSync(new URL(link[1], root)), `${file}: ${link[1]}`).toBe(
          true,
        );
    }
  });
});
