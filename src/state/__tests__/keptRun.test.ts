import { afterEach, expect, it, vi } from 'vitest';
import { NO_HEAT } from '../../game/Heat';
import { HEAT } from '../../utils/constants';
import { loadBest, recordRunDepth } from '../Best';
import { loadDayBest } from '../DayBest';
import { bankKeptRun, createRunKeeper } from '../KeptRun';
import { applyRunResult, defaultMeta, loadMeta, saveMeta } from '../Meta';

const STORAGE_KEY = 'rogue-descent:run';

function installStorage() {
  const entries = new Map<string, string>();
  const storage = {
    getItem: vi.fn((key: string) => entries.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => void entries.set(key, value)),
    removeItem: vi.fn((key: string) => void entries.delete(key)),
  };
  vi.stubGlobal('localStorage', storage);
  return storage;
}

function freshGame() {
  return {
    run: { depth: 1, floorsCleared: 0, cleanBossKill: false, wildfireKills: 0, kills: 0 },
    config: { heat: NO_HEAT } as { heat: typeof NO_HEAT; day?: string },
    bossDefeated: false,
    runOver: false,
    runWon: false,
  };
}

afterEach(() => vi.unstubAllGlobals());

it('ROGUEDESCENT-T16 a run left on floor 3 counts on the next visit', () => {
  const storage = installStorage();
  const keeper = createRunKeeper();
  const game = freshGame();

  keeper.sync(game);
  expect(storage.setItem).not.toHaveBeenCalled();
  game.bossDefeated = true;
  keeper.sync(game);
  expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual({
    depth: 1, bossDefeated: true, cleanBossKill: false, wildfireKills: 0, heat: 0,
  });

  game.bossDefeated = false;
  game.run.depth = 3;
  game.run.floorsCleared = 2;
  keeper.sync(game);
  expect(loadBest().depth).toBe(0);
  expect(loadMeta().unlocked).toEqual([]);

  bankKeptRun();
  expect(loadBest().depth).toBe(3);
  expect(loadMeta().stats).toEqual({ deepestDepth: 3, bossKills: 1, cleanBossKills: 0, wildfireKills: 0, highestHeatWin: 0 });
  expect(loadMeta().unlocked).toEqual(['armored-chaser', 'freeze']);
});

it('ROGUEDESCENT-T16 hiding the page keeps the kills made so far', () => {
  const storage = installStorage();
  const keeper = createRunKeeper();
  const game = freshGame();
  game.run.depth = 2;
  game.run.floorsCleared = 1;
  keeper.sync(game);
  game.run.wildfireKills = 7;
  keeper.sync(game);
  expect(storage.setItem).toHaveBeenCalledTimes(1);

  keeper.save(game);
  expect(loadMeta().stats.wildfireKills).toBe(0);
  bankKeptRun();
  expect(loadMeta().stats.wildfireKills).toBe(7);
});

it('ROGUEDESCENT-T36 a run that was left opens fire rate too', () => {
  installStorage();
  const keeper = createRunKeeper();
  const game = freshGame();
  keeper.sync(game);
  game.run.wildfireKills = 5;
  keeper.save(game);
  expect(loadMeta().unlocked).toEqual([]);

  bankKeptRun();
  expect(loadMeta().unlocked).toEqual(['fireRate']);
  expect(loadMeta().stats.wildfireKills).toBe(5);
});

it('ROGUEDESCENT-T16 a run that was left counts only once', () => {
  installStorage();
  const game = freshGame();
  game.bossDefeated = true;
  game.run.wildfireKills = 4;
  createRunKeeper().save(game);

  bankKeptRun();
  expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  bankKeptRun();
  expect(loadMeta().stats).toEqual({ deepestDepth: 1, bossKills: 1, cleanBossKills: 0, wildfireKills: 4, highestHeatWin: 0 });
  expect(loadBest().depth).toBe(1);
});

it('ROGUEDESCENT-T16 a damaged record or blocked storage changes nothing', () => {
  const storage = installStorage();
  const valid = { depth: 3, bossDefeated: true, wildfireKills: 4, heat: 0 };
  const damaged = [
    '{', 'null', '[]',
    ...[
      { depth: '3' }, { depth: 0 }, { depth: 1.5 }, { depth: HEAT.unlockDepth + 1 },
      { bossDefeated: 1 }, { wildfireKills: -1 }, { wildfireKills: 0.5 }, { heat: -1 }, { heat: 0.5 },
    ].map((fields) => JSON.stringify({ ...valid, ...fields })),
  ];
  for (const record of damaged) {
    localStorage.setItem(STORAGE_KEY, record);
    bankKeptRun();
    expect(loadBest().depth).toBe(0);
    expect(loadMeta()).toEqual(defaultMeta());
  }

  const unavailable = (): never => { throw new Error('storage disabled'); };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(valid));
  storage.removeItem.mockImplementation(unavailable);
  expect(() => bankKeptRun()).not.toThrow();
  expect(loadBest().depth).toBe(0);
  expect(loadMeta()).toEqual(defaultMeta());
  expect(localStorage.getItem(STORAGE_KEY)).toBe(JSON.stringify(valid));

  storage.getItem.mockImplementation(unavailable);
  storage.setItem.mockImplementation(unavailable);
  const game = freshGame();
  game.bossDefeated = true;
  const keeper = createRunKeeper();
  expect(() => keeper.sync(game)).not.toThrow();
  expect(() => keeper.save(game)).not.toThrow();
  expect(() => bankKeptRun()).not.toThrow();
  game.runOver = true;
  expect(() => keeper.sync(game)).not.toThrow();
});

it('ROGUEDESCENT-T16 a run that ended is not counted again', () => {
  for (const end of ['runOver', 'runWon'] as const) {
    const storage = installStorage();
    const keeper = createRunKeeper();
    const game = freshGame();
    const won = end === 'runWon';
    const depth = won ? HEAT.unlockDepth : 3;
    game.run = { depth, floorsCleared: depth - 1, cleanBossKill: false, wildfireKills: 4, kills: 0 };
    keeper.sync(game);
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();

    game[end] = true;
    recordRunDepth(depth);
    const result = applyRunResult(loadMeta(), {
      depth, bossDefeated: true, wildfireKills: 4, heat: 0, reachedWinDepth: won, won,
    });
    saveMeta(result);
    keeper.sync(game);
    keeper.sync(game);
    keeper.save(game);
    expect(storage.removeItem).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    bankKeptRun();
    expect(loadMeta()).toEqual(result);
    expect(loadBest().depth).toBe(depth);

    Object.assign(game, freshGame());
    keeper.sync(game);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    game.bossDefeated = true;
    keeper.sync(game);
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();
  }
});

it('ROGUEDESCENT-T16 a visit without a kept run changes nothing', () => {
  const storage = installStorage();
  const best = recordRunDepth(3);
  const meta = applyRunResult(loadMeta(), {
    depth: 3, bossDefeated: true, wildfireKills: 4, heat: 0, reachedWinDepth: false,
  });
  saveMeta(meta);
  storage.setItem.mockClear();

  bankKeptRun();
  expect(storage.setItem).not.toHaveBeenCalled();
  expect(storage.removeItem).not.toHaveBeenCalled();
  expect(loadBest()).toEqual(best);
  expect(loadMeta()).toEqual(meta);
});

it("ROGUEDESCENT-T34 a day's run that was left still counts", () => {
  installStorage();
  const keeper = createRunKeeper();
  const game = freshGame();
  game.config = { heat: NO_HEAT, day: '2026-03-14' };
  game.run.depth = 3;
  game.run.floorsCleared = 2;
  game.run.kills = 41;
  keeper.sync(game);
  expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toMatchObject({ depth: 3, day: '2026-03-14', kills: 41 });

  bankKeptRun();
  expect(loadDayBest('2026-03-14')).toEqual({ day: '2026-03-14', depth: 3, kills: 41, won: false });
  expect(loadBest().depth).toBe(3);

  // A damaged day or kills still counts for the rest, and leaves the day alone.
  for (const damaged of [{ day: 7, kills: 5 }, { day: '2026-03-14', kills: -1 }, { day: '2026-03-14' }]) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      depth: 5, bossDefeated: true, cleanBossKill: false, wildfireKills: 0, heat: 0, ...damaged,
    }));
    bankKeptRun();
    expect(loadBest().depth).toBe(5);
    expect(loadDayBest('2026-03-14')).toEqual({ day: '2026-03-14', depth: 3, kills: 41, won: false });
  }
});
