import { afterEach, expect, it, vi } from 'vitest';
import { DROP, ISO_YAW, MELEE, RIPOSTE, SIM_DT, TUNING, type EnemyType } from '../../utils/constants';
import { createRng } from '../../utils/rng';
import { bankKeptRun, createRunKeeper } from '../../state/KeptRun';
import { applyRunResult, defaultMeta, loadMeta } from '../../state/Meta';
import { spawnEnemy } from '../Enemy';
import { fireEnemyProjectile } from '../EnemyProjectile';
import { rollAndSpawnDrop } from '../Encounter';
import { createGameState, startNewRun, update, type GameState } from '../GameState';
import { NO_HEAT } from '../Heat';
import { createIntent, type InputIntent } from '../Input';
import { applyPickup, chooseChestPicks, leanableKinds } from '../Pickup';
import { riposteReady } from '../Player';

const east = { x: Math.cos(ISO_YAW), y: Math.sin(ISO_YAW) };
const unlocked = new Set(['riposte']);
const emptyUnlocks = new Set<string>();

function step(state: GameState, intent: Partial<InputIntent> = {}): void {
  update(state, { ...createIntent(), ...intent }, SIM_DT);
}

function wait(state: GameState, seconds: number): void {
  for (let i = 0; i < Math.ceil(seconds / SIM_DT); i++) step(state);
}

function swingEast(state: GameState): void {
  step(state, { melee: true, aimX: east.x, aimY: east.y });
}

function arena(): GameState {
  const state = createGameState({ unlocked, runStart: null, heat: NO_HEAT });
  state.room = { tilesX: 40, tilesY: 40, tileSize: 1, walls: [], solid: Array(40 * 40).fill(false) };
  state.rooms = [];
  state.player.x = state.player.y = 20;
  return state;
}

function spawn(state: GameState, dx: number, dy = 0, type: EnemyType = 'chaser') {
  const enemy = state.enemies.find((e) => !e.active)!;
  expect(spawnEnemy(state.enemies, state.player.x + dx, state.player.y + dy,
    state.run.depth, type, state.activeRoom)).toBe(true);
  return enemy;
}

function dodgeBlow(state: GameState): void {
  const striker = spawn(state, 0.8);
  for (let i = 0; i < 2 / SIM_DT && striker.phase !== 'strike'; i++) step(state);
  expect(striker.phase).toBe('strike');
  const hp = state.player.health;
  step(state, { dash: true, moveX: east.x, moveY: east.y });
  expect(striker.struck).toBe(true);
  expect(state.player.health).toBe(hp);
  expect(state.player.riposteTimer).toBe(RIPOSTE.window);
  striker.active = false;
}

function enterBossRoom(state: GameState) {
  const { rect } = state.rooms[state.bossRoom];
  const { corridor, tileSize, tilesX } = state.room;
  for (let y = rect.y; y < rect.y + rect.h; y++) {
    for (let x = rect.x; x < rect.x + rect.w; x++) {
      if (corridor?.[y * tilesX + x]) continue;
      state.player.x = (x + 0.5) * tileSize;
      state.player.y = (y + 0.5) * tileSize;
      step(state);
      expect(state.boss).not.toBeNull();
      return state.enemies[state.boss!.slot];
    }
  }
  throw new Error('Boss room has no floor off the corridor');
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

function descend(state: GameState): void {
  while (state.hitstopTimer > 0) step(state);
  state.player.x = state.stairs.x;
  state.player.y = state.stairs.y;
  step(state);
  expect(state.run.depth).toBe(2);
}

function powerupRoll(slot: number) {
  const draws = [0, DROP.healthShare, slot, 0];
  return { next: () => draws.shift()!, int: (lo: number) => lo };
}

function rollAtSpawn(state: GameState, slot: number): void {
  rollAndSpawnDrop(state, state.player.x, state.player.y, powerupRoll(slot));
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

it('ROGUEDESCENT-T30 the swing after a dodge hits all around', () => {
  const state = arena();
  applyPickup(state.player, 'riposte');
  dodgeBlow(state);
  wait(state, 0.25); // let the dash end while the counterattack is still ready
  const targets = [spawn(state, 2.4), spawn(state, -2.4), spawn(state, 0, 2.4), spawn(state, 0, -2.4)];
  const hp = targets.map((e) => e.health);
  const far = spawn(state, 3.5);
  const farHp = far.health;

  swingEast(state);
  expect(state.player.riposteSwing).toBe(true);
  expect(targets.map((e) => e.health)).toEqual(hp.map((h) => h - 2 * TUNING.meleeDamage));
  expect(far.health).toBe(farHp);
});

it('ROGUEDESCENT-T30 a dodge is good for one swing and not for long', () => {
  const state = arena();
  applyPickup(state.player, 'riposte');
  // Dashing through a bolt also arms Riposte. A miss still spends the charge.
  const { x, y, health } = state.player;
  fireEnemyProjectile(state.enemyProjectiles, x + 0.5, y, -1, 0, 8);
  step(state, { dash: true, moveX: east.x, moveY: east.y });
  expect(state.player.health).toBe(health);
  expect(riposteReady(state.player)).toBe(true);
  wait(state, 0.25);
  swingEast(state);
  expect(state.player.riposteSwing).toBe(true);
  expect(riposteReady(state.player)).toBe(false);

  wait(state, MELEE.cooldown + SIM_DT);
  swingEast(state);
  expect(state.player.riposteSwing).toBe(false);

  const late = arena();
  applyPickup(late.player, 'riposte');
  dodgeBlow(late);
  while (late.hitstopTimer > 0) step(late);
  wait(late, 1);
  expect(riposteReady(late.player)).toBe(true);
  wait(late, 0.25);
  expect(late.player.riposteTimer).toBe(0);
  swingEast(late);
  expect(late.player.riposteSwing).toBe(false);
});

it('ROGUEDESCENT-T30 riposte goes along to the next floor', () => {
  const state = arena();
  applyPickup(state.player, 'riposte');
  dodgeBlow(state);
  state.bossDefeated = true;
  state.stairs.x = state.player.x;
  state.stairs.y = state.player.y;
  descend(state);
  expect(state.player).toMatchObject({ riposte: true, riposteTimer: 0, riposteSwing: false });
  startNewRun(state, state.seed);
  expect(state.player).toMatchObject({ riposte: false, riposteTimer: 0, riposteSwing: false });
});

it('ROGUEDESCENT-T30 an unlocked riposte can be found and chosen', () => {
  const kinds = leanableKinds(unlocked);
  expect(kinds).toContain('riposte');
  const lean = kinds.find((kind) => kind === 'riposte')!;
  const state = createGameState({ unlocked, runStart: lean, heat: NO_HEAT });
  expect(state.player.riposte).toBe(false);
  expect(chooseChestPicks(state.player, { ...createRng(1), int: (_lo, hi) => hi - 1 }, unlocked)).toContain('riposte');
  rollAtSpawn(state, 0);
  expect(state.pickups.find((drop) => drop.active)?.kind).toBe('riposte');
  expect(state.dropCounts.riposte).toBe(1);
  step(state);
  expect(state.player.riposte).toBe(true);
});

it('ROGUEDESCENT-T30 a lean on a full power brings no second one', () => {
  const state = createGameState({ unlocked, runStart: 'riposte', heat: NO_HEAT });
  // A chest can supply the power before the first enemy drop. With extra Riposte
  // weight this roll picks ranged, with ordinary weight it picks melee.
  applyPickup(state.player, 'riposte');
  rollAtSpawn(state, 0.08);
  expect(state.pickups.find((drop) => drop.active)?.kind).toBe('melee');
  expect(state.run.leanFirstDelivered).toBe(false);
  rollAtSpawn(state, 0.99); // natural Riposte roll is rejected at full ownership
  expect(state.dropCounts.riposte).toBe(0);
});

it('ROGUEDESCENT-T30 a boss beaten unhurt opens riposte', () => {
  for (const hitBy of [null, 'slam', 'bossadd'] as const) {
    const state = createGameState();
    const boss = enterBossRoom(state);
    state.player.x = boss.x + 0.8;
    state.player.y = boss.y;
    const hp = state.player.health;
    if (hitBy === 'bossadd') {
      const add = spawn(state, 0.5, 0, 'bossadd');
      add.phase = 'strike';
    } else {
      boss.phase = 'strike';
    }

    step(state, { dash: hitBy === null });
    expect(state.run.lastHitBy).toBe(hitBy);
    expect(state.boss!.hurtPlayer).toBe(hitBy !== null);
    if (hitBy === null) expect(state.player.health).toBe(hp);
    else expect(state.player.health).toBeLessThan(hp);
    wait(state, 0.25);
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
  descend(state);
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

it('ROGUEDESCENT-T30 a run without the unlock never offers riposte', () => {
  const base = createGameState();
  const lockedLean = createGameState({ unlocked: emptyUnlocks, runStart: 'riposte', heat: NO_HEAT });
  expect(leanableKinds(emptyUnlocks)).not.toContain('riposte');
  expect(lockedLean.rooms).toEqual(base.rooms);
  const rng = createRng(424242);
  for (let i = 0; i < 64; i++) {
    expect(chooseChestPicks(base.player, rng)).not.toContain('riposte');
  }
  for (const state of [base, lockedLean]) {
    // The final weighted slot in the old pool still belongs to armor.
    rollAtSpawn(state, 0.99);
    expect(state.pickups.find((drop) => drop.active)?.kind).toBe('damageReduction');
    expect(state.dropCounts.riposte).toBe(0);
  }
});

it('ROGUEDESCENT-T30 a swing without a dodge hits as before', () => {
  for (const hasRiposte of [false, true]) {
    const state = arena();
    if (hasRiposte) applyPickup(state.player, 'riposte');
    const front = spawn(state, 1.2);
    const behind = spawn(state, -1.2);
    const side = spawn(state, 0, 1.2);
    const outsideReach = spawn(state, 2.4);
    const enemies = [front, behind, side, outsideReach];
    const hp = enemies.map((e) => e.health);

    swingEast(state);
    expect(enemies.map((e) => e.health)).toEqual([hp[0] - TUNING.meleeDamage, ...hp.slice(1)]);
    expect(state.player.riposteSwing).toBe(false);
  }
});

it('ROGUEDESCENT-T30 the boss shield stops a riposte', () => {
  const state = createGameState({ unlocked, runStart: null, heat: NO_HEAT });
  applyPickup(state.player, 'riposte');
  const boss = enterBossRoom(state);
  state.player.x = boss.x - 0.8;
  state.player.y = boss.y;
  boss.phase = 'strike';
  step(state, { dash: true, moveX: east.x, moveY: east.y });
  expect(riposteReady(state.player)).toBe(true);
  wait(state, 0.25);
  state.player.x = boss.x - 1.2;
  state.player.y = boss.y;
  state.boss!.vulnerableAngle = 0;
  const hp = boss.health;
  swingEast(state);
  expect(state.player.riposteSwing).toBe(true);
  expect(boss.health).toBe(hp);
  expect(state.boss!.blockedFlash).toBeGreaterThan(0);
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
    ...oldMeta, stats: { deepestDepth: 6, bossKills: 3, cleanBossKills: 0, wildfireKills: 40, highestHeatWin: 4 },
  });
});
