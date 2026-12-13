import { globSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('.', import.meta.url));
const testFiles = '{src,tests,scripts}/**/*.test.ts';
const slowFiles = '{src,tests,scripts}/**/*.slow.test.ts';
const coverageAreas = ['src/core/**/*.ts', 'src/editor/model/**/*.ts'];
const coverageExcludes = ['**/*.d.ts', '**/*.test.ts'];
const activeAreas = coverageAreas.filter(
  (pattern) =>
    globSync(pattern, { cwd: root, exclude: coverageExcludes }).length > 0,
);

export default defineConfig(({ mode }) => ({
  test: {
    environment: 'node',
    include: [mode === 'slow' ? slowFiles : testFiles],
    ...(mode === 'slow' ? { passWithNoTests: true } : { exclude: [slowFiles] }),
    coverage: {
      provider: 'v8',
      include: coverageAreas,
      exclude: coverageExcludes,
      thresholds: Object.fromEntries(
        activeAreas.map((pattern) => [pattern, { lines: 90 }]),
      ),
    },
  },
}));
