import { describe, expect, it } from 'vitest';
import { startRun } from '../core/run/run';
import { deviceRunStorage, memoryRunStorage } from './run-store';
import { createStore } from './storage';

function fakeStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => {
      data.clear();
    },
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()].at(index) ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, value),
  };
}

describe('run storage', () => {
  it('keeps a run and the best score on the device', () => {
    const backing = fakeStorage();
    const runs = deviceRunStorage(createStore(() => backing));
    expect(runs.load()).toBeNull();
    expect(runs.best()).toBe(0);
    const run = { ...startRun(9, 2), level: 4, score: 1300 };
    expect(runs.save(run)).toBe('saved');
    expect(runs.load()).toEqual(run);
    runs.saveBest(1300);
    runs.saveBest(200);
    expect(runs.best()).toBe(1300);
    runs.clear();
    expect(runs.load()).toBeNull();
    expect(runs.best()).toBe(1300);
  });

  it('reports that it could not save when storage is unavailable', () => {
    const runs = deviceRunStorage(createStore(() => null));
    expect(runs.save(startRun(1, 1))).toBe('unavailable');
    expect(runs.load()).toBeNull();
  });

  it('has an in-memory twin that copies what it keeps', () => {
    const runs = memoryRunStorage();
    const run = startRun(1, 1);
    runs.save(run);
    run.score = 99;
    expect(runs.load()?.score).toBe(0);
    runs.saveBest(5);
    runs.saveBest(3);
    expect(runs.best()).toBe(5);
    runs.clear();
    expect(runs.load()).toBeNull();
  });
});
