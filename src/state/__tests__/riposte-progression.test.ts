import { afterEach, expect, it, vi } from 'vitest';
import { spawnEnemy } from '../../game/Enemy';
import { createGameState, update, type GameState } from '../../game/GameState';
import type { InputIntent } from '../../game/Input';
import { idle, intent, placeInRoom, runFrames } from '../../game/__tests__/l1-harness';
import { DESCENT, ISO_YAW, SIM_DT, TUNING } from '../../utils/constants';
import { bankKeptRun, createRunKeeper } from '../KeptRun';
import { applyRunResult, defaultMeta, loadMeta } from '../Meta';

function step(state: GameState, input?: Partial<InputIntent>): void {
  update(state, intent(input), SIM_DT);
}

function enterBossRoom(state: GameState) {
  placeInRoom(state, state.bossRoom);
  step(state);
  expect(state.boss).not.toBeNull();
  return state.enemies[state.boss!.slot];
}

function finishBoss(state: GameState): void {
  while (state.hitstopTimer > 0) step(state);
  const boss = state.boss!;
  const enemy = state.enemies[boss.slot];
  const angle = boss.vulnerableAngle;
  state.player.x = enemy.x + Math.cos(angle);
  state.player.y = enemy.y + Math.sin(angle);
  enemy.health = TUNING.meleeDamage;
  const aim = angle + Math.PI + ISO_YAW;
  step(state, { melee: true, aimX: Math.cos(aim), aimY: Math.sin(aim) });
  expect(state.bossDefeated).toBe(true);
}

function installStorage(): void {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  });
}

afterEach(() => vi.unstubAllGlobals());

it('ROGUEDESCENT-T30 a boss beaten unhurt opens riposte', () => {
  for (const hitBy of [null, 'slam', 'bossadd'] as const) {
    const state = createGameState();
    const boss = enterBossRoom(state);
    state.player.x = boss.x + 0.8;
    state.player.y = boss.y;
    const hp = state.player.health;
    if (hitBy === 'bossadd') {
      const add = state.enemies.find((enemy) => !enemy.active)!;
      expect(spawnEnemy(state.enemies, state.player.x + 0.5, state.player.y,
        state.run.depth, 'bossadd', state.activeRoom)).toBe(true);
      add.phase = 'strike';
    } else {
      boss.phase = 'strike';
    }

    step(state, { dash: hitBy === null });
    expect(state.run.lastHitBy).toBe(hitBy);
    expect(state.boss!.hurtPlayer).toBe(hitBy !== null);
    if (hitBy === null) expect(state.player.health).toBe(hp);
    else expect(state.player.health).toBeLessThan(hp);
    runFrames(state, idle, Math.ceil(0.25 / SIM_DT));
    finishBoss(state);
    const meta = applyRunResult(defaultMeta(), {
      depth: state.run.depth, bossDefeated: state.bossDefeated,
      cleanBossKill: state.run.cleanBossKill, wildfireKills: state.run.wildfireKills,
      heat: 0, reachedWinDepth: false,
    });
    expect(meta.stats.cleanBossKills).toBe(hitBy === null ? 1 : 0);
    expect(meta.unlocked).toEqual(hitBy === null ? ['freeze', 'riposte'] : ['freeze']);
  }
});

it('ROGUEDESCENT-T30 a run left after an unhurt win still opens riposte', () => {
  installStorage();
  const state = createGameState();
  const keeper = createRunKeeper();

  const first = enterBossRoom(state);
  first.phase = 'strike';
  state.player.x = first.x + 0.8;
  state.player.y = first.y;
  step(state);
  finishBoss(state);
  expect(state.run.cleanBossKill).toBe(false);
  while (state.hitstopTimer > 0) step(state);
  state.player.x = state.stairs.x;
  state.player.y = state.stairs.y;
  state.stairs.held = DESCENT.holdSec;
  step(state);
  expect(state.run.depth).toBe(2);
  keeper.sync(state);

  // A later clean win changes the milestone while depth and the run's first-boss
  // credit are already saved. It must trigger its own checkpoint.
  enterBossRoom(state);
  finishBoss(state);
  keeper.sync(state);
  bankKeptRun();
  expect(loadMeta().stats).toMatchObject({ deepestDepth: 2, bossKills: 1, cleanBossKills: 1 });
  expect(loadMeta().unlocked).toEqual(['freeze', 'riposte']);
  bankKeptRun();
  expect(loadMeta().stats.cleanBossKills).toBe(1);
});

it('ROGUEDESCENT-T30 an older save keeps what was earned', () => {
  installStorage();
  const oldMeta = {
    ...defaultMeta(),
    unlocked: ['armored-chaser', 'fireRate', 'freeze'],
    runStart: 'freeze',
    stats: { deepestDepth: 5, bossKills: 2, wildfireKills: 33, highestHeatWin: 4 },
  };
  localStorage.setItem('rogue-descent:meta', JSON.stringify(oldMeta));
  expect(loadMeta()).toEqual({ ...oldMeta, stats: { ...oldMeta.stats, cleanBossKills: 0 } });
  localStorage.setItem('rogue-descent:run', JSON.stringify({
    depth: 6, bossDefeated: true, wildfireKills: 7, heat: 0,
  }));
  bankKeptRun();
  expect(loadMeta()).toEqual({
    ...oldMeta, unlocked: ['altar', ...oldMeta.unlocked],
    stats: { deepestDepth: 6, bossKills: 3, cleanBossKills: 0, wildfireKills: 33, highestHeatWin: 4 },
  });
});
