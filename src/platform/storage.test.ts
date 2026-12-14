import { describe, expect, it } from 'vitest';
import { createStore, KEY_PREFIX } from './storage';

function memory(): Storage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get length() {
      return data.size;
    },
    clear: () => {
      data.clear();
    },
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, value),
  };
}

const any = (value: unknown) => value;

describe('storage', () => {
  it('prefixes every key', () => {
    const backend = memory();
    const store = createStore(() => backend);
    for (const key of ['settings', 'run', 'best', 'levels'] as const) {
      expect(store.write(key, { a: 1 })).toBe('saved');
    }
    expect([...backend.data.keys()].sort()).toEqual(
      ['best', 'levels', 'run', 'settings'].map((key) => KEY_PREFIX + key),
    );
    expect(KEY_PREFIX).toBe('tankforge.');
    expect(store.read('run', any)).toEqual({ a: 1 });
    store.remove('run');
    expect(store.read('run', any)).toBeNull();
  });

  it('treats corrupt, old or unknown data as absent', () => {
    const backend = memory();
    const store = createStore(() => backend);
    const put = (raw: string) => backend.data.set('tankforge.best', raw);
    for (const raw of [
      'not json',
      '[]',
      'null',
      '7',
      '{"data":5}',
      '{"version":0,"data":5}',
      '{"version":2,"data":5}',
      '{"version":"1","data":5}',
    ]) {
      put(raw);
      expect(store.read('best', any)).toBeNull();
    }
    put('{"version":1,"data":5}');
    expect(store.read('best', any)).toBe(5);
    expect(store.read('best', () => null)).toBeNull();
    expect(store.read('run', any)).toBeNull();
  });

  it('survives a storage that throws on any access', () => {
    const boom = () => {
      throw new Error('blocked');
    };
    const store = createStore(boom);
    expect(store.read('run', any)).toBeNull();
    expect(store.write('run', 1)).toBe('unavailable');
    expect(() => {
      store.remove('run');
    }).not.toThrow();
    const broken = createStore(
      () => ({ getItem: boom, setItem: boom, removeItem: boom }) as never,
    );
    expect(broken.read('run', any)).toBeNull();
    expect(broken.write('run', 1)).toBe('unavailable');
    expect(() => {
      broken.remove('run');
    }).not.toThrow();
    expect(createStore(() => null).write('run', 1)).toBe('unavailable');
    expect(createStore(() => undefined).read('run', any)).toBeNull();
  });

  it('reports a full storage', () => {
    for (const error of [
      Object.assign(new Error('quota'), { name: 'QuotaExceededError' }),
      Object.assign(new Error('quota'), { code: 22 }),
      Object.assign(new Error('quota'), { name: 'NS_ERROR_DOM_QUOTA_REACHED' }),
    ]) {
      const store = createStore(
        () =>
          ({
            setItem: () => {
              throw error;
            },
          }) as never,
      );
      expect(store.write('levels', 'x')).toBe('full');
    }
  });
});
