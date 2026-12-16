// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CAMPAIGN } from '../../tests/support/campaign';
import { decodeLevel, encodeLevel } from '../core/share/codec';
import type { Level } from '../core/level/types';
import { fromLevel } from '../editor/model/document';
import { setLanguage } from '../i18n';
import type { MenuAction } from '../input/types';
import { LevelLibrary } from '../platform/level-store';
import { createStore } from '../platform/storage';
import { defaultSettings } from '../platform/settings';
import { App } from './app';
import type { LinkHost } from './shared-link';

const PAGE = 'https://example.test/tankforge/';

function setup(options: { hash?: string; copies?: boolean } = {}) {
  setLanguage('en');
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  } as unknown as Storage;
  const library = new LevelLibrary(createStore(() => storage));
  const ui = document.createElement('div');
  document.body.replaceChildren(ui);
  const canvas = document.createElement('canvas');
  canvas.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 1152, height: 640 }) as DOMRect;
  document.body.append(canvas);
  const menu: MenuAction[] = [];
  const frames = new Set<(elapsedMs: number) => void>();
  const address = { hash: options.hash ?? '', cleared: 0 };
  const changed = new Set<() => void>();
  const copied: string[] = [];
  const links: LinkHost = {
    href: () => `${PAGE}${address.hash}`,
    hash: () => address.hash,
    clearHash: () => {
      address.hash = '';
      address.cleared += 1;
    },
    onHashChange: (callback) => {
      changed.add(callback);
      return () => changed.delete(callback);
    },
    copy: (text) => {
      if (options.copies !== false) copied.push(text);
      return Promise.resolve(options.copies !== false);
    },
  };
  const app = new App({
    doc: document,
    ui,
    field: {
      show: () => undefined,
      handle: () => undefined,
      clear: () => undefined,
      objectCount: () => 0,
      readPixel: () => Promise.resolve([0, 0, 0, 0]),
      showEditor: () => undefined,
      canvas,
    },
    devices: {
      poll: () => menu.splice(0),
      readPlayer: () => ({ move: null, fire: false }),
    },
    frames: {
      subscribe: (callback) => {
        frames.add(callback);
        return () => {
          frames.delete(callback);
        };
      },
    },
    focus: { onLost: () => () => undefined },
    resetInput: () => undefined,
    settings: defaultSettings({ languages: ['en'], reducedMotion: false }),
    firstLevel: CAMPAIGN[0],
    campaign: CAMPAIGN,
    library,
    links,
    nextSeed: () => 1,
  });
  app.showTitle();
  const find = (name: string | RegExp): HTMLButtonElement | undefined =>
    [...ui.querySelectorAll('button')].find((candidate) =>
      typeof name === 'string'
        ? candidate.textContent === name
        : name.test(candidate.textContent),
    );
  const click = (name: string | RegExp): void => {
    const button = find(name);
    if (!button) throw new Error(`no button ${String(name)}`);
    button.click();
  };
  const screen = (): string => app.snapshot().screen;
  /** A link arrives in the address of the open page. */
  const arrive = (hash: string): void => {
    address.hash = hash;
    for (const callback of [...changed]) callback();
  };
  const shows = (name: string): Promise<void> =>
    vi.waitFor(() => {
      expect(screen()).toBe(name);
    });
  return {
    app,
    ui,
    library,
    address,
    copied,
    click,
    find,
    screen,
    arrive,
    shows,
    press: (...actions: MenuAction[]) => {
      menu.push(...actions);
      for (const callback of [...frames]) callback(16);
    },
  };
}

async function linkTo(level: Level): Promise<string> {
  return `#map=${await encodeLevel(level)}`;
}

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('opening a shared level', () => {
  it('shows a preview for the link in the address and takes it out', async () => {
    const s = setup({ hash: await linkTo(CAMPAIGN[2]) });
    s.app.watchLinks();
    await s.shows('shared');
    // Reloading must not bring the preview back.
    expect(s.address.hash).toBe('');
    expect(s.ui.textContent).toContain(CAMPAIGN[2].name);
    expect(s.ui.querySelector('.library-thumb')).not.toBeNull();
    expect(s.ui.textContent).toMatch(/Enemies: \d+ raider/);
    // Nothing started and nothing was saved.
    expect(s.app.world).toBeNull();
    expect(s.library.list().entries).toHaveLength(0);
    expect(s.find('Play')).toBeDefined();
    expect(s.find('Edit a copy')).toBeDefined();
    expect(s.find('Cancel')).toBeDefined();
  });

  it('does nothing when the address holds no level', () => {
    const s = setup({ hash: '#section' });
    s.app.watchLinks();
    expect(s.screen()).toBe('title');
    expect(s.address.hash).toBe('#section');
    expect(s.address.cleared).toBe(0);
  });

  it('opens a link that arrives while the page is open', async () => {
    const s = setup();
    s.app.watchLinks();
    expect(s.screen()).toBe('title');
    s.arrive(await linkTo(CAMPAIGN[1]));
    await s.shows('shared');
    expect(s.address.hash).toBe('');
    s.click('Cancel');
    expect(s.screen()).toBe('title');
  });

  it('shows a name with HTML as plain text', async () => {
    const name = '<img src=x onerror=alert(1)><b>Hi</b>';
    const s = setup({ hash: await linkTo({ ...CAMPAIGN[0], name }) });
    s.app.watchLinks();
    await s.shows('shared');
    expect(s.ui.querySelector('img')).toBeNull();
    expect(s.ui.querySelector('b')).toBeNull();
    expect(s.ui.textContent).toContain(name);
  });

  it('edits a copy that is not saved until the author saves it', async () => {
    const s = setup({ hash: await linkTo(CAMPAIGN[3]) });
    s.app.watchLinks();
    await s.shows('shared');
    s.click('Edit a copy');
    expect(s.screen()).toBe('editor');
    const editor = s.app.snapshot().editor;
    expect(editor?.name).toBe(CAMPAIGN[3].name);
    expect(editor?.terrain).toEqual(fromLevel(CAMPAIGN[3]).terrain);
    expect(editor?.dirty).toBe(false);
    expect(s.library.list().entries).toHaveLength(0);
    s.click('Save');
    expect(s.library.list().entries).toHaveLength(1);
  });

  it('plays the level and comes back to the preview', async () => {
    const s = setup({ hash: await linkTo(CAMPAIGN[0]) });
    s.app.watchLinks();
    await s.shows('shared');
    s.click('Play');
    expect(s.screen()).toBe('game');
    expect(s.app.world).not.toBeNull();
    s.press('pause');
    expect(s.screen()).toBe('pause');
    s.click('Back to the shared level');
    expect(s.screen()).toBe('shared');
    expect(s.app.world).toBeNull();
  });

  it('explains links that are broken, too large or from a newer version', async () => {
    const cases: [string, RegExp][] = [
      ['#map=1.!!!', /damaged or incomplete/],
      ['#map=', /damaged or incomplete/],
      [`#map=1.${'A'.repeat(9000)}`, /too large/],
      ['#map=2.AAAA', /newer version/],
      [
        `#map=${await encodeLevel({ ...CAMPAIGN[0], roster: [] })}`,
        /not a valid level/,
      ],
    ];
    for (const [hash, text] of cases) {
      const s = setup({ hash });
      s.app.watchLinks();
      await s.shows('shared-error');
      expect(s.ui.textContent, hash).toMatch(text);
      expect(s.address.hash).toBe('');
      s.click('Go to the title screen');
      expect(s.screen()).toBe('title');
    }
  });

  it('uses the newest link when two arrive close together', async () => {
    const s = setup();
    s.app.watchLinks();
    s.arrive(await linkTo({ ...CAMPAIGN[0], name: 'First one' }));
    s.arrive(await linkTo({ ...CAMPAIGN[0], name: 'Second one' }));
    await s.shows('shared');
    await vi.waitFor(() => {
      expect(s.ui.textContent).toContain('Second one');
    });
    expect(s.ui.textContent).not.toContain('First one');
  });
});

describe('a link that arrives while something is going on', () => {
  it('pauses a game and asks, then keeps it', async () => {
    const s = setup();
    s.app.watchLinks();
    s.app.start({ level: CAMPAIGN[0], seed: 3 });
    expect(s.app.snapshot().session).toBe('running');
    s.arrive(await linkTo(CAMPAIGN[1]));
    await s.shows('shared-leave');
    expect(s.app.snapshot().session).toBe('paused');
    s.click('Keep what I was doing');
    expect(s.screen()).toBe('pause');
    expect(s.app.snapshot().session).toBe('paused');
    expect(s.app.world).not.toBeNull();
  });

  it('leaves the game when told to open the shared level', async () => {
    const s = setup();
    s.app.watchLinks();
    s.app.start({ level: CAMPAIGN[0], seed: 3 });
    s.arrive(await linkTo(CAMPAIGN[1]));
    await s.shows('shared-leave');
    s.click('Open the shared level');
    expect(s.screen()).toBe('shared');
    expect(s.app.world).toBeNull();
  });

  it('asks before dropping unsaved changes in the editor', async () => {
    const s = setup();
    s.app.watchLinks();
    s.click('Level editor');
    s.click(/^Copy 1:/);
    s.click('Clear terrain');
    expect(s.app.snapshot().editor?.dirty).toBe(true);
    s.arrive(await linkTo(CAMPAIGN[1]));
    await s.shows('shared-leave');
    s.click('Keep what I was doing');
    expect(s.screen()).toBe('editor');
    expect(s.app.snapshot().editor?.dirty).toBe(true);
    s.arrive(await linkTo(CAMPAIGN[1]));
    await s.shows('shared-leave');
    s.click('Open the shared level');
    expect(s.screen()).toBe('shared');
    expect(s.app.snapshot().editor).toBeNull();
  });

  it('does not ask when the editor has nothing unsaved', async () => {
    const s = setup();
    s.app.watchLinks();
    s.click('Level editor');
    s.click(/^Copy 1:/);
    expect(s.app.snapshot().editor?.dirty).toBe(false);
    s.arrive(await linkTo(CAMPAIGN[1]));
    await s.shows('shared');
    expect(s.app.snapshot().editor).toBeNull();
  });

  it('asks before an error replaces a game too', async () => {
    const s = setup();
    s.app.watchLinks();
    s.app.start({ level: CAMPAIGN[0], seed: 3 });
    s.arrive('#map=1.!!!');
    await s.shows('shared-leave');
    s.click('Open the shared level');
    expect(s.screen()).toBe('shared-error');
  });
});

describe('copying a link', () => {
  it('copies the link of a saved level and the link opens it', async () => {
    const s = setup();
    s.library.save({ ...fromLevel(CAMPAIGN[4]), name: 'Linked' });
    s.click('Level editor');
    s.click(/^My levels/);
    s.click(/^Linked/);
    s.click('Copy link');
    await vi.waitFor(() => {
      expect(s.copied).toHaveLength(1);
    });
    const [url] = s.copied;
    expect(url.startsWith(`${PAGE}#map=1.`)).toBe(true);
    await vi.waitFor(() => {
      expect(s.ui.textContent).toContain('Link copied.');
    });
    const decoded = await decodeLevel(url.slice(`${PAGE}#map=`.length));
    expect(decoded.ok && decoded.level.name).toBe('Linked');
  });

  it('shows the link in a selected field when the browser refuses', async () => {
    const s = setup({ copies: false });
    s.library.save({ ...fromLevel(CAMPAIGN[4]), name: 'Linked' });
    s.click('Level editor');
    s.click(/^My levels/);
    s.click(/^Linked/);
    s.click('Copy link');
    await s.shows('library-link');
    const input = s.ui.querySelector<HTMLInputElement>('input');
    expect(input?.value.startsWith(`${PAGE}#map=1.`)).toBe(true);
    expect(document.activeElement).toBe(input);
    expect(input?.selectionEnd).toBe(input?.value.length);
    s.click('Back');
    expect(s.screen()).toBe('library-level');
  });

  it('has no copy link for a draft', () => {
    const s = setup();
    s.library.save({ ...fromLevel(CAMPAIGN[4]), name: '', base: null });
    s.click('Level editor');
    s.click(/^My levels/);
    s.click(/^Untitled/);
    expect(s.find('Copy link')).toBeUndefined();
  });

  it('copies from the editor and says so', async () => {
    const s = setup();
    s.click('Level editor');
    s.click(/^Copy 1:/);
    s.click('Share link');
    await vi.waitFor(() => {
      expect(s.app.snapshot().editor?.saveNote).toBe(
        'Link copied. Paste it to share the level.',
      );
    });
    expect(s.copied[0].startsWith(`${PAGE}#map=1.`)).toBe(true);
    expect(s.app.snapshot().editor?.shareLink).toBe('');
  });

  it('offers the link to copy by hand from the editor when copying fails', async () => {
    const s = setup({ copies: false });
    s.click('Level editor');
    s.click(/^Copy 1:/);
    s.click('Share link');
    await vi.waitFor(() => {
      expect(s.app.snapshot().editor?.shareLink).toMatch(/^https:.*#map=1\./);
    });
    expect(s.app.snapshot().editor?.saveNote).toMatch(/did not allow copying/);
    const field = s.ui.querySelector<HTMLInputElement>('.editor-link-field');
    expect(document.activeElement).toBe(field);
    // The next change takes the field away.
    s.click('Clear terrain');
    expect(s.app.snapshot().editor?.shareLink).toBe('');
  });
});
