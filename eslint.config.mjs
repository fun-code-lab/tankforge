import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import { dirname, relative, resolve, sep } from 'node:path';
import tseslint from 'typescript-eslint';

const core = 'src/core';
const editorModel = 'src/editor/model';
const presentationLayers = ['src/render', 'src/ui'];
const restrictedLayers = [
  { folder: core, allowed: [core] },
  { folder: editorModel, allowed: [core, editorModel] },
  ...['input', 'audio', 'platform', 'i18n'].map((name) => ({
    folder: `src/${name}`,
    forbidden: presentationLayers,
  })),
];

function isInFolder(path, folder) {
  return path === folder || path.startsWith(`${folder}/`);
}

const phaser = {
  regex: '^phaser(?:/|$)',
  message: 'Import Phaser from a rendering layer.',
};

// ESLint's built-in import rule matches the written specifier. Resolve relative
// paths here so the same boundary applies at every nesting depth.
const layerImports = {
  meta: {
    messages: {
      boundary: 'Import crosses the dependency boundary for {{folder}}.',
    },
    schema: [],
  },
  create(context) {
    const root = import.meta.dirname;
    const file = relative(root, context.filename).split(sep).join('/');
    const layer = restrictedLayers.find(({ folder }) =>
      isInFolder(file, folder),
    );
    const mayUsePhaser = ['src/render', 'src/editor/view'].some((folder) =>
      isInFolder(file, folder),
    );
    const isTest = file.endsWith('.test.ts');

    function checkImport(source, dynamic = false) {
      if (source.type !== 'Literal' || typeof source.value !== 'string') {
        if (dynamic && (layer || !mayUsePhaser)) {
          context.report({
            node: source,
            messageId: 'boundary',
            data: { folder: dirname(file) },
          });
        }
        return;
      }

      const specifier = source.value;
      if (!specifier.startsWith('./') && !specifier.startsWith('../')) {
        if (
          dynamic &&
          ((!mayUsePhaser && /^phaser(?:\/|$)/.test(specifier)) ||
            layer?.allowed)
        ) {
          context.report({
            node: source,
            messageId: 'boundary',
            data: { folder: dirname(file) },
          });
        }
        return;
      }

      const target = relative(
        root,
        resolve(dirname(context.filename), specifier),
      )
        .split(sep)
        .join('/');
      const testSupport = isTest && isInFolder(target, 'tests/support');
      if (
        (layer?.allowed &&
          !testSupport &&
          !layer.allowed.some((folder) => isInFolder(target, folder))) ||
        layer?.forbidden?.some((folder) => isInFolder(target, folder))
      ) {
        context.report({
          node: source,
          messageId: 'boundary',
          data: { folder: layer.folder },
        });
      }
    }

    return {
      ImportDeclaration: (node) => checkImport(node.source),
      ExportAllDeclaration: (node) => checkImport(node.source),
      ExportNamedDeclaration: (node) => {
        if (node.source) checkImport(node.source);
      },
      ImportExpression: (node) => checkImport(node.source, true),
    };
  },
};

const coreGlobals = [
  'Date',
  'performance',
  'setTimeout',
  'setInterval',
  'clearTimeout',
  'clearInterval',
  'setImmediate',
  'clearImmediate',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'document',
  'window',
  'localStorage',
  'sessionStorage',
  'indexedDB',
];
const restrictedMath = [
  'random',
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'atan2',
  'sinh',
  'cosh',
  'tanh',
  'asinh',
  'acosh',
  'atanh',
];
const relativeImport = '^\\.\\.?/';

export default defineConfig(
  globalIgnores([
    'docs/',
    'tools/',
    'assets-src/',
    'AGENTS.md',
    'CLAUDE.md',
    'GEMINI.md',
    'orchestrator.json',
    '.orchestrator/',
    'dist/',
    'dist-e2e/',
    'coverage/',
    'test-results/',
    'playwright-report/',
  ]),
  js.configs.recommended,
  {
    files: ['**/*.ts'],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.core.json', './tsconfig.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ['src/**/*.{ts,js,mjs}'],
    plugins: { layers: { rules: { imports: layerImports } } },
    rules: { 'layers/imports': 'error' },
  },
  {
    files: ['**/*.{ts,js,mjs}'],
    ignores: ['src/render/**', 'src/editor/view/**'],
    rules: { 'no-restricted-imports': ['error', { patterns: [phaser] }] },
  },
  {
    files: ['src/core/**/*.{ts,js,mjs}', 'src/editor/model/**/*.{ts,js,mjs}'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: `^(?!${relativeImport})`,
              message: 'Use relative imports within the permitted layers.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/core/**/*.test.ts', 'src/editor/model/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: `^(?!(?:${relativeImport}|vitest$))`,
              message: 'Use Vitest and relative test imports.',
            },
          ],
        },
      ],
    },
  },
  {
    // Only platform/storage.ts may touch localStorage (it validates what it reads).
    files: ['src/**/*.{ts,js,mjs}'],
    ignores: ['src/platform/storage.ts', 'src/core/**'],
    rules: {
      'no-restricted-globals': [
        'error',
        {
          globals: ['localStorage', 'sessionStorage'],
          checkGlobalObject: true,
        },
      ],
      'no-restricted-properties': [
        'error',
        ...['window', 'globalThis', 'self'].map((object) => ({
          object,
          property: 'localStorage',
          message: 'Use src/platform/storage.ts.',
        })),
      ],
    },
  },
  {
    files: ['src/core/**/*.{ts,js,mjs}'],
    rules: {
      'no-restricted-globals': [
        'error',
        { globals: coreGlobals, checkGlobalObject: true },
      ],
      'no-restricted-properties': [
        'error',
        ...restrictedMath.map((property) => ({ object: 'Math', property })),
      ],
    },
  },
);
