// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { setLanguage } from '../i18n';
import { ScreenManager } from './screen-manager';
import { buildPauseScreen } from './screens/pause';
import { buildResultScreen } from './screens/result';
import { buildTitleScreen } from './screens/title';

function setup() {
  setLanguage('en');
  const layer = document.createElement('div');
  document.body.replaceChildren(layer);
  return { layer, manager: new ScreenManager(layer) };
}

describe('ScreenManager', () => {
  it('shows one screen at a time and focuses its first button', () => {
    const { layer, manager } = setup();
    const start = vi.fn();
    manager.show(buildTitleScreen(document, { start }));
    expect(layer.querySelectorAll('section')).toHaveLength(1);
    expect(layer.querySelector('h1')?.textContent).toBe('TankForge');
    expect(document.activeElement?.textContent).toBe('Start');

    manager.show(
      buildPauseScreen(document, { resume: vi.fn(), quit: vi.fn() }),
    );
    expect(layer.querySelectorAll('section')).toHaveLength(1);
    expect(layer.querySelector('h1')?.textContent).toBe('Paused');
    manager.hide();
    expect(layer.children).toHaveLength(0);
  });

  it('moves between buttons and confirms the focused one', () => {
    const { manager } = setup();
    const resume = vi.fn();
    const quit = vi.fn();
    manager.show(buildPauseScreen(document, { resume, quit }));

    manager.handle(['down']);
    expect(document.activeElement?.textContent).toBe('Quit to title');
    manager.handle(['down']);
    expect(document.activeElement?.textContent).toBe('Resume');
    manager.handle(['up', 'confirm']);
    expect(quit).toHaveBeenCalledTimes(1);
    expect(resume).not.toHaveBeenCalled();
  });

  it('resumes from the pause screen with back or pause', () => {
    const { manager } = setup();
    const resume = vi.fn();
    manager.show(buildPauseScreen(document, { resume, quit: vi.fn() }));
    manager.handle(['back']);
    manager.handle(['pause']);
    expect(resume).toHaveBeenCalledTimes(2);
  });

  it('labels the result screens and ignores presses with no screen', () => {
    const { layer, manager } = setup();
    manager.handle(['confirm', 'back']);
    manager.show(
      buildResultScreen(document, 'lost', { restart: vi.fn(), quit: vi.fn() }),
    );
    expect(layer.querySelector('h1')?.textContent).toBe('Level lost');
    expect(
      layer.querySelector('section')?.getAttribute('aria-labelledby'),
    ).toBe(layer.querySelector('h1')?.id);
    manager.show(
      buildResultScreen(document, 'won', { restart: vi.fn(), quit: vi.fn() }),
    );
    expect(layer.querySelector('h1')?.textContent).toBe('Level cleared');
  });

  it('stops the browser from clicking the focused button on Enter and Space', () => {
    const { layer, manager } = setup();
    manager.show(buildTitleScreen(document, { start: vi.fn() }));
    const button = layer.querySelector('button');
    for (const [type, code] of [
      ['keydown', 'Enter'],
      ['keyup', 'Space'],
    ] as const) {
      const event = new KeyboardEvent(type, {
        code,
        cancelable: true,
        bubbles: true,
      });
      button?.dispatchEvent(event);
      expect(event.defaultPrevented, `${type} ${code}`).toBe(true);
    }
  });
});
