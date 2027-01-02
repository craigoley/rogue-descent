import { afterEach, expect, it, vi } from 'vitest';
import { startDayRun } from '../../game/DayRun';
import { fireEnemyProjectile } from '../../game/EnemyProjectile';
import { arrivalOf, createGameState, endRun, resumeRun, update, type GameState } from '../../game/GameState';
import { createIntent } from '../../game/Input';
import { playerMaxHealth } from '../../game/Player';
import { DESCENT, HEAT, POWERUP_MAX_LEVEL, SIM_DT } from '../../utils/constants';
import { createFloorKeeper, forgetKeptFloor, readKeptFloor } from '../KeptFloor';

const STORAGE_KEY = 'rogue-descent:floor';
const TODAY = '2027-01-02';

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

function readyStairs(game: GameState): void {
  game.bossDefeated = true;
  game.stairs.x = game.player.x;
  game.stairs.y = game.player.y;
  game.stairs.held = DESCENT.holdSec - SIM_DT / 2;
}

function descend(game: GameState): void {
  readyStairs(game);
  update(game, createIntent(), SIM_DT);
}

afterEach(() => vi.unstubAllGlobals());

it('ROGUEDESCENT-T58 a run left on floor 3 is there on the next visit', () => {
  const storage = installStorage();
  const game = createGameState();
  const keeper = createFloorKeeper();
  descend(game);
  keeper.sync(game);
  descend(game);
  keeper.sync(game);
  const arrival = arrivalOf(game);
  expect(arrival.depth).toBe(3);
  expect(storage.setItem).toHaveBeenCalledTimes(2);

  game.run.kills += 1;
  game.player.burnLevel = 1;
  keeper.sync(game);
  expect(storage.setItem).toHaveBeenCalledTimes(2);

  const nextVisit = createGameState();
  const nextKeeper = createFloorKeeper();
  nextKeeper.sync(nextVisit);
  nextKeeper.save(nextVisit);
  // A seeded floor-one visit can play without taking over the stored run.
  nextVisit.player.health = 1;
  fireEnemyProjectile(nextVisit.enemyProjectiles, nextVisit.player.x, nextVisit.player.y, 1, 0, 10);
  update(nextVisit, createIntent(), SIM_DT);
  expect(nextVisit.player.alive).toBe(false);
  nextKeeper.sync(nextVisit);
  nextKeeper.save(nextVisit);
  expect(readKeptFloor(TODAY)).toEqual(arrival);
  expect(storage.setItem).toHaveBeenCalledTimes(2);
  expect(storage.removeItem).not.toHaveBeenCalled();
  forgetKeptFloor();
  expect(readKeptFloor(TODAY)).toBeNull();
});

it('ROGUEDESCENT-T58 leaving heals no wound', () => {
  installStorage();
  const keeper = createFloorKeeper();
  const game = createGameState();
  game.player.health = 48;
  game.player.meleeLevel = 1;
  descend(game);
  keeper.sync(game);
  game.player.health = 13.5;
  game.player.meleeLevel = 2;
  keeper.save(game);

  const returned = createGameState();
  resumeRun(returned, readKeptFloor(TODAY)!);
  expect(returned.player).toMatchObject({ health: 13.5, meleeLevel: 1 });
  game.player.health = 76;
  keeper.save(game);
  resumeRun(returned, readKeptFloor(TODAY)!);
  expect(returned.player).toMatchObject({ health: 48, meleeLevel: 1 });
});

it('ROGUEDESCENT-T58 a dungeon of the day goes on the same day', () => {
  installStorage();
  const game = createGameState();
  startDayRun(game, TODAY);
  descend(game);
  createFloorKeeper().sync(game);

  const resumed = createGameState();
  resumeRun(resumed, readKeptFloor(TODAY)!);
  expect(resumed.config.day).toBe(TODAY);
  expect(resumed.run.depth).toBe(2);
  expect(resumed.seed).toBe(game.seed);
});

it('ROGUEDESCENT-T58 a dungeon of an earlier day is not offered', () => {
  installStorage();
  const game = createGameState();
  startDayRun(game, TODAY);
  descend(game);
  createFloorKeeper().sync(game);
  expect(readKeptFloor('2027-01-03')).toBeNull();
});

it('ROGUEDESCENT-T58 a damaged record or blocked storage offers nothing', () => {
  const storage = installStorage();
  const game = createGameState();
  const keeper = createFloorKeeper();
  descend(game);
  keeper.sync(game);
  const valid = { version: 1, ...arrivalOf(game) };
  const damagedRecords = [
    '{',
    'null',
    JSON.stringify({ ...valid, version: 2 }),
    JSON.stringify({ ...valid, depth: 2.5 }),
    JSON.stringify({ ...valid, depth: HEAT.unlockDepth + 1 }),
    JSON.stringify({ ...valid, seed: -1 }),
    JSON.stringify({ ...valid, seed: 0x1_0000_0000 }),
    JSON.stringify({ ...valid, bosses: valid.bosses.slice(1) }),
    JSON.stringify({ ...valid, bosses: valid.bosses.map(() => 'unknown') }),
    JSON.stringify({ ...valid, kills: -1 }),
    JSON.stringify({ ...valid, floorsCleared: 0.5 }),
    JSON.stringify({ ...valid, wildfireKills: '0' }),
    JSON.stringify({ ...valid, timeSec: -1 }),
    JSON.stringify({ ...valid, cleanBossKill: 'false' }),
    JSON.stringify({ ...valid, leanFirstDelivered: null }),
    JSON.stringify({ ...valid, config: { ...valid.config, unlocked: [1] } }),
    JSON.stringify({ ...valid, config: { ...valid.config, runStart: 1 } }),
    JSON.stringify({ ...valid, config: { ...valid.config, day: null } }),
    JSON.stringify({ ...valid, player: { ...valid.player, drLevel: POWERUP_MAX_LEVEL + 1 } }),
    JSON.stringify({ ...valid, player: { ...valid.player, dashStrike: 1 } }),
    JSON.stringify({ ...valid, player: { ...valid.player, health: 0 } }),
  ];
  for (const raw of damagedRecords) {
    storage.setItem(STORAGE_KEY, raw);
    expect(readKeptFloor(TODAY), raw).toBeNull();
  }

  game.player.hpLevel = 2;
  storage.setItem(STORAGE_KEY, JSON.stringify({
    ...valid,
    config: { ...valid.config, heat: { crowd: 999, hardLabor: -1 } },
    player: { ...valid.player, health: 999, hpLevel: game.player.hpLevel },
  }));
  const clamped = readKeptFloor(TODAY);
  expect(clamped?.player.health).toBe(playerMaxHealth(game.player));
  expect(clamped?.config.heat).toMatchObject({ crowd: HEAT.maxRankCrowd, hardLabor: 0 });

  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() { throw new Error('storage blocked'); },
  });
  expect(readKeptFloor(TODAY)).toBeNull();
  descend(game);
  expect(() => keeper.sync(game)).not.toThrow();
  expect(() => keeper.save(game)).not.toThrow();
  expect(() => forgetKeptFloor()).not.toThrow();
});

it('ROGUEDESCENT-T58 a visit without a kept floor offers nothing', () => {
  const storage = installStorage();
  const game = createGameState();
  const keeper = createFloorKeeper();
  expect(readKeptFloor(TODAY)).toBeNull();
  keeper.sync(game);
  keeper.save(game);
  expect(storage.setItem).not.toHaveBeenCalled();
  expect(storage.removeItem).not.toHaveBeenCalled();
  expect(readKeptFloor(TODAY)).toBeNull();
});

it('ROGUEDESCENT-T58 a run that ended cannot go on', () => {
  const storage = installStorage();
  for (const action of ['sync', 'save'] as const) {
    const game = createGameState();
    const keeper = createFloorKeeper();
    descend(game);
    keeper.sync(game);
    expect(readKeptFloor(TODAY)?.depth).toBe(2);

    readyStairs(game);
    game.player.health = 1;
    fireEnemyProjectile(game.enemyProjectiles, game.player.x, game.player.y, 1, 0, 10);
    update(game, createIntent(), SIM_DT);
    expect(game.run.depth).toBe(2);
    expect(game.player.alive).toBe(false);
    expect(game.runOver).toBe(false);
    storage.removeItem.mockClear();
    keeper[action](game);
    expect(storage.removeItem).toHaveBeenCalledTimes(1);
    expect(readKeptFloor(TODAY)).toBeNull();
    if (action === 'sync') {
      keeper.sync(game);
      expect(storage.removeItem).toHaveBeenCalledTimes(1);
    }

    const winningGame = createGameState();
    while (winningGame.run.depth < HEAT.unlockDepth) descend(winningGame);
    keeper.sync(winningGame);
    expect(readKeptFloor(TODAY)?.depth).toBe(HEAT.unlockDepth);
    descend(winningGame);
    expect(winningGame.runWon).toBe(true);
    keeper[action](winningGame);
    expect(readKeptFloor(TODAY)).toBeNull();
  }
});

it('ROGUEDESCENT-T63 an ended run cannot go on', () => {
  installStorage();
  const game = createGameState();
  const keeper = createFloorKeeper();
  descend(game);
  keeper.sync(game);
  expect(readKeptFloor(TODAY)).not.toBeNull();

  endRun(game);
  keeper.sync(game);
  expect(readKeptFloor(TODAY)).toBeNull();
  keeper.save(game);
  expect(readKeptFloor(TODAY)).toBeNull();
});
