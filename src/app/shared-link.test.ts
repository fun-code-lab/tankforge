import { afterEach, describe, expect, it } from 'vitest';
import type { CodecError } from '../core/share/codec';
import { en } from '../i18n/en';
import { es } from '../i18n/es';
import { getLanguage, setLanguage, t } from '../i18n';
import { LINK_ERROR_TEXT, buildShareUrl, mapFromHash } from './shared-link';

const ERRORS: readonly CodecError[] = [
  'tooLarge',
  'corrupt',
  'unsupportedVersion',
  'invalidLevel',
];

describe('shared links', () => {
  afterEach(() => {
    setLanguage('en');
  });

  it('builds links from the current address', () => {
    // Any host and folder: the link follows the page it was made on.
    expect(buildShareUrl('https://user.github.io/tankforge/', '1.abc')).toBe(
      'https://user.github.io/tankforge/#map=1.abc',
    );
    expect(buildShareUrl('http://127.0.0.1:4173/tankforge/', '1.abc')).toBe(
      'http://127.0.0.1:4173/tankforge/#map=1.abc',
    );
    // Query kept, the old fragment replaced rather than stacked.
    expect(buildShareUrl('http://localhost:5173/?x=1#map=1.old', '1.new')).toBe(
      'http://localhost:5173/?x=1#map=1.new',
    );
    expect(buildShareUrl('file:///C:/game/index.html', '1.abc')).toBe(
      'file:///C:/game/index.html#map=1.abc',
    );
  });

  it('reads the map parameter of a fragment', () => {
    expect(mapFromHash('#map=1.abc_-9')).toBe('1.abc_-9');
    expect(mapFromHash('map=1.abc')).toBe('1.abc');
    expect(mapFromHash('#other=1&map=1.abc&x=2')).toBe('1.abc');
    expect(mapFromHash('#map=')).toBe('');
    expect(mapFromHash('')).toBeNull();
    expect(mapFromHash('#')).toBeNull();
    expect(mapFromHash('#section')).toBeNull();
    expect(mapFromHash('#mapx=1.abc')).toBeNull();
  });

  it('has a text in both languages for every error', () => {
    expect(Object.keys(LINK_ERROR_TEXT).sort()).toEqual([...ERRORS].sort());
    const english: Record<string, string> = en;
    const spanish: Record<string, string> = es;
    const seen = new Set<string>();
    for (const error of ERRORS) {
      const key = LINK_ERROR_TEXT[error];
      expect(english[key].trim(), `${key} in English`).not.toBe('');
      expect(spanish[key].trim(), `${key} in Spanish`).not.toBe('');
      // Each error explains itself: no two share a text.
      expect(seen.has(english[key])).toBe(false);
      seen.add(english[key]);
      setLanguage('es');
      expect(getLanguage()).toBe('es');
      expect(t(key)).toBe(spanish[key]);
      setLanguage('en');
      expect(t(key)).toBe(english[key]);
    }
  });
});
