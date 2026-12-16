import type { CodecError } from '../core/share/codec';

/** Name of the fragment parameter that holds the level (SPEC §7.3). */
export const LINK_PARAM = 'map';

/** The page's address and clipboard, as the app sees them. */
export interface LinkHost {
  /** The full address of the page, with or without a fragment. */
  href(): string;
  /** The fragment, `#…` or an empty string. */
  hash(): string;
  /** Removes the fragment without adding a history entry or reloading. */
  clearHash(): void;
  /** The fragment changed while the page stayed open. */
  onHashChange(callback: () => void): () => void;
  /** True when the text is on the clipboard. */
  copy(text: string): Promise<boolean>;
}

/**
 * The link to a level on this very page: the current address (so it works
 * locally and on any host) without its fragment, then `#map=<value>`.
 */
export function buildShareUrl(href: string, value: string): string {
  const [page] = href.split('#', 1);
  return `${page}#${LINK_PARAM}=${value}`;
}

/**
 * The value of the `map` parameter in a fragment, or null when the fragment
 * holds none. An empty value is returned as an empty string, which the codec
 * rejects as corrupt.
 */
export function mapFromHash(hash: string): string | null {
  const text = hash.startsWith('#') ? hash.slice(1) : hash;
  for (const part of text.split('&')) {
    if (part.startsWith(`${LINK_PARAM}=`)) {
      return part.slice(LINK_PARAM.length + 1);
    }
  }
  return null;
}

/** The text that explains each way a link can fail. */
export const LINK_ERROR_TEXT = {
  corrupt: 'shared.error.corrupt',
  tooLarge: 'shared.error.tooLarge',
  unsupportedVersion: 'shared.error.unsupportedVersion',
  invalidLevel: 'shared.error.invalidLevel',
} as const satisfies Record<CodecError, string>;
