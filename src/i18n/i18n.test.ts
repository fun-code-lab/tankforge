import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { en } from './en';
import { es } from './es';
import { getLanguage, paramNames, pickLanguage, setLanguage, t } from './index';

describe('i18n', () => {
  afterEach(() => {
    setLanguage('en');
  });

  it('has the same keys and parameters in both languages', () => {
    const english = Object.keys(en).sort();
    expect(Object.keys(es).sort()).toEqual(english);
    const spanish: Record<string, string> = es;
    const source: Record<string, string> = en;
    for (const key of english) {
      expect(paramNames(spanish[key]), key).toEqual(paramNames(source[key]));
      expect(spanish[key].trim(), key).not.toBe('');
      expect(source[key].trim(), key).not.toBe('');
    }
  });

  it('picks the language from the browser', () => {
    expect(pickLanguage(['es-ES', 'en'])).toBe('es');
    expect(pickLanguage(['es'])).toBe('es');
    expect(pickLanguage(['ES_mx'])).toBe('es');
    expect(pickLanguage(['en-US', 'es'])).toBe('en');
    expect(pickLanguage(['fr'])).toBe('en');
    expect(pickLanguage([])).toBe('en');
  });

  it('fills parameters and follows the current language', () => {
    expect(t('hud.enemiesLabel', { count: 4 })).toBe('Enemies left: 4');
    setLanguage('es');
    expect(getLanguage()).toBe('es');
    expect(t('hud.enemiesLabel', { count: 4 })).toBe('Enemigos restantes: 4');
    expect(t('title.start')).toBe('Empezar');
  });

  it('keeps visible text in the language files', () => {
    const root = fileURLToPath(new URL('..', import.meta.url));
    const files = ['ui', 'app', 'editor/view'].flatMap((folder) =>
      readdirSync(join(root, folder), { recursive: true, withFileTypes: true })
        .filter(
          (entry) =>
            entry.isFile() &&
            /\.ts$/.test(entry.name) &&
            !entry.name.endsWith('.test.ts'),
        )
        .map((entry) => join(entry.parentPath, entry.name)),
    );
    expect(files.length).toBeGreaterThan(5);
    // Visible text is never a literal: it comes from t() or from a variable.
    const sinks =
      /(?:\.(?:textContent|innerText|title|placeholder|alt)\s*=|setAttribute\(\s*'(?:aria-label|aria-description|title|alt|placeholder)',|\b(?:label|heading|caption):)\s*['"`]/g;
    const offenders: string[] = [];
    for (const file of files) {
      const code = readFileSync(file, 'utf8');
      for (const match of code.matchAll(sinks)) {
        offenders.push(`${file}: ${match[0].trim()}`);
      }
      expect(code, file).not.toMatch(/\.innerHTML/);
    }
    expect(offenders).toEqual([]);
  });
});
