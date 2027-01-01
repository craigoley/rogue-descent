import { afterEach, expect, it, vi } from 'vitest';
import { isBetterDay, loadDayBest, recordDayResult } from '../DayBest';

const KEY = 'rogue-descent:day';

function installStorage() {
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string): string | null => (m.has(k) ? (m.get(k) as string) : null),
    setItem: (k: string, v: string): void => void m.set(k, String(v)),
    removeItem: (k: string): void => void m.delete(k),
  });
  return m;
}

afterEach(() => vi.unstubAllGlobals());

it('ROGUEDESCENT-T34 the best result of the day is kept', () => {
  installStorage();
  const day = '2026-03-14';
  expect(loadDayBest(day)).toBeNull();
  recordDayResult({ day, depth: 3, kills: 20, won: false });
  expect(loadDayBest(day)).toEqual({ day, depth: 3, kills: 20, won: false });
  // Worse results do not replace it; better ones do.
  recordDayResult({ day, depth: 2, kills: 90, won: false });
  expect(loadDayBest(day)?.depth).toBe(3);
  recordDayResult({ day, depth: 3, kills: 19, won: false });
  expect(loadDayBest(day)?.kills).toBe(20);
  recordDayResult({ day, depth: 3, kills: 21, won: false });
  expect(loadDayBest(day)?.kills).toBe(21);
  recordDayResult({ day, depth: 4, kills: 1, won: false });
  expect(loadDayBest(day)).toEqual({ day, depth: 4, kills: 1, won: false });
  recordDayResult({ day, depth: 8, kills: 100, won: true });
  recordDayResult({ day, depth: 8, kills: 300, won: false });
  expect(loadDayBest(day)).toEqual({ day, depth: 8, kills: 100, won: true });
  expect(isBetterDay({ day, depth: 8, kills: 1, won: true }, { day, depth: 8, kills: 99, won: false })).toBe(true);
  // Only one day is kept: another day replaces it, and the old day reads as none.
  recordDayResult({ day: '2026-03-15', depth: 1, kills: 0, won: false });
  expect(loadDayBest('2026-03-15')?.depth).toBe(1);
  expect(loadDayBest(day)).toBeNull();
});

it('ROGUEDESCENT-T34 the result of the day survives bad storage', () => {
  const m = installStorage();
  const day = '2026-04-01';
  for (const damaged of ['not json', 'null', '7', '{}', '{"day":"x","depth":2,"kills":1,"won":false}',
    JSON.stringify({ day, depth: -1, kills: 1, won: false }),
    JSON.stringify({ day, depth: 2, kills: 1.5, won: false }),
    JSON.stringify({ day, depth: 2, kills: 1, won: 'no' })]) {
    m.set(KEY, damaged);
    expect(loadDayBest(day)).toBeNull();
  }

  // A refused save stays in memory.
  const set = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
    throw new DOMException('storage full', 'QuotaExceededError');
  });
  expect(() => recordDayResult({ day, depth: 5, kills: 40, won: false })).not.toThrow();
  expect(loadDayBest(day)).toEqual({ day, depth: 5, kills: 40, won: false });
  recordDayResult({ day, depth: 4, kills: 90, won: false });
  expect(loadDayBest(day)?.depth).toBe(5);
  set.mockRestore();

  // Storage that throws on every call: nothing throws, the result is kept for the page.
  const boom = (): never => {
    throw new Error('storage disabled');
  };
  vi.stubGlobal('localStorage', { getItem: boom, setItem: boom, removeItem: boom });
  expect(() => loadDayBest(day)).not.toThrow();
  expect(() => recordDayResult({ day, depth: 6, kills: 1, won: false })).not.toThrow();
  expect(loadDayBest(day)?.depth).toBe(6);

  // A later successful save clears the memory copy.
  installStorage();
  recordDayResult({ day: '2026-04-02', depth: 1, kills: 0, won: false });
  expect(loadDayBest('2026-04-02')).toEqual({ day: '2026-04-02', depth: 1, kills: 0, won: false });
});
