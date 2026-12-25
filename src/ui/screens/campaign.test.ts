// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLanguage } from '../../i18n';
import {
  buildReplaceRunScreen,
  buildRetryScreen,
  buildVictoryScreen,
  describeUpgrades,
  formatTime,
} from './campaign';

afterEach(() => {
  setLanguage('en');
});

describe('campaign screens', () => {
  it('formats the time of a run', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(60 * 65 + 59)).toBe('1:05');
    expect(formatTime(60 * 60 * 20)).toBe('20:00');
  });

  it('lists upgrades once each, with their stacks', () => {
    expect(describeUpgrades([])).toBe('no upgrades');
    expect(describeUpgrades(['ricochet', 'armor', 'ricochet'])).toBe(
      'Ricochet ×2, Armor',
    );
    setLanguage('es');
    expect(describeUpgrades(['shield'])).toBe('Escudo');
  });

  it('shows score, best, time and the upgrades of each player on victory', () => {
    const again = vi.fn();
    const screen = buildVictoryScreen(
      document,
      {
        score: 5000,
        best: 7000,
        newBest: false,
        steps: 60 * 600,
        upgrades: [['tripleShot'], ['armor', 'armor']],
      },
      { again, quit: vi.fn() },
    );
    const text = screen.element.textContent;
    expect(text).toContain('Victory!');
    expect(text).toContain('Score: 5000');
    expect(text).toContain('Best score: 7000');
    expect(text).toContain('Time: 10:00');
    expect(text).toContain('Player 1: Triple shot');
    expect(text).toContain('Player 2: Armor ×2');
    expect(text).not.toContain('New best');
    screen.items[0].click();
    expect(again).toHaveBeenCalled();
  });

  it('tells the retry rule and puts the safe answer first when replacing', () => {
    const retry = buildRetryScreen(document, {
      retry: vi.fn(),
      quit: vi.fn(),
    });
    expect(retry.element.dataset.screen).toBe('lost');
    expect(retry.element.textContent).toContain('score back to 0');
    const keep = vi.fn();
    const replace = buildReplaceRunScreen(
      document,
      { level: 4, total: 8 },
      { keep, replace: vi.fn() },
    );
    expect(replace.items[0].textContent).toBe('Keep the saved run');
    replace.onBack?.();
    expect(keep).toHaveBeenCalled();
  });
});
