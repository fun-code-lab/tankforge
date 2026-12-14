/** The only file in `src/` that touches `localStorage`. Everything read back is untrusted. */

export const KEY_PREFIX = 'tankforge.';
export const STORAGE_VERSION = 1;

export type StorageKey = 'settings' | 'run' | 'best' | 'levels';
export type WriteResult = 'saved' | 'unavailable' | 'full';
/** Returns the value in its trusted shape, or null when it is not acceptable. */
export type Decoder<T> = (value: unknown) => T | null;

export interface Store {
  read<T>(key: StorageKey, decode: Decoder<T>): T | null;
  write(key: StorageKey, value: unknown): WriteResult;
  remove(key: StorageKey): void;
}

function isFull(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { name, code } = error as { name?: unknown; code?: unknown };
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    code === 22 ||
    code === 1014
  );
}

/** `access` is called on every operation: merely reading `localStorage` may throw. */
export function createStore(access: () => Storage | null | undefined): Store {
  return {
    read<T>(key: StorageKey, decode: Decoder<T>): T | null {
      try {
        const raw = access()?.getItem(KEY_PREFIX + key);
        if (typeof raw !== 'string') return null;
        const envelope: unknown = JSON.parse(raw);
        if (
          typeof envelope !== 'object' ||
          envelope === null ||
          Array.isArray(envelope)
        )
          return null;
        const { version, data } = envelope as Record<string, unknown>;
        if (version !== STORAGE_VERSION) return null;
        return decode(data);
      } catch {
        return null;
      }
    },
    write(key, value) {
      try {
        const storage = access();
        if (!storage) return 'unavailable';
        storage.setItem(
          KEY_PREFIX + key,
          JSON.stringify({ version: STORAGE_VERSION, data: value }),
        );
        return 'saved';
      } catch (error) {
        return isFull(error) ? 'full' : 'unavailable';
      }
    },
    remove(key) {
      try {
        access()?.removeItem(KEY_PREFIX + key);
      } catch {
        // Nothing to remove, or nothing we may touch.
      }
    },
  };
}

export const store: Store = createStore(() => globalThis.localStorage);

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isIntInRange(
  value: unknown,
  min: number,
  max: number,
): value is number {
  return (
    Number.isInteger(value) &&
    (value as number) >= min &&
    (value as number) <= max
  );
}
