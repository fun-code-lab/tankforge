import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../i18n';
import { CAMPAIGN, levelName } from '.';

describe('levelName', () => {
  afterEach(() => {
    setLanguage('en');
  });

  it('names every campaign level in both languages', () => {
    setLanguage('en');
    const english = CAMPAIGN.map(levelName);
    expect(english).toEqual(CAMPAIGN.map(({ name }) => name));

    setLanguage('es');
    const spanish = CAMPAIGN.map(levelName);
    expect(new Set(spanish).size).toBe(CAMPAIGN.length);
    for (const [index, name] of spanish.entries())
      expect(name).not.toBe(english[index]);
  });

  it('keeps the stored name of any other level', () => {
    setLanguage('es');
    const copy = { ...CAMPAIGN[0], name: 'My level' };
    expect(levelName(copy)).toBe('My level');
    expect(levelName({ ...CAMPAIGN[0] })).toBe(CAMPAIGN[0].name);
  });
});
