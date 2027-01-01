import { expect, it } from 'vitest';
import { BOSS, DESCENT, HEAT, ISO_YAW, MELEE, SIM_DT } from '../../utils/constants';
import { daySeed, startDayRun } from '../DayRun';
import { bossDamageForDepth, bossGimmickForDepth, bossHpForDepth, bossPhasesForDepth, dealBosses, type BossGimmickId } from '../Difficulty';
import { BASE_RUN_CONFIG, createGameState, startNewRun, update, type GameState } from '../GameState';
import { chooseChestPicks, rollDrop } from '../Pickup';
import { playerMaxHealth } from '../Player';
import { idle, intent, placeInRoom } from './l1-harness';

const recurringBosses = ['adds', 'knockback', 'positioning'] as const;
const seeds = Array.from({ length: 32 }, (_, seed) => seed);

function descend(state: GameState): void {
  // Skip the fight, then take the real stairs so the next floor gets its usual seed.
  state.bossDefeated = true;
  state.stairs.x = state.player.x;
  state.stairs.y = state.player.y;
  state.stairs.held = DESCENT.holdSec;
  update(state, idle(), SIM_DT);
}

function enterBossRoom(state: GameState) {
  placeInRoom(state, state.bossRoom);
  update(state, idle(), SIM_DT);
  const boss = state.boss;
  if (!boss) throw new Error(`Boss did not spawn on floor ${state.run.depth}`);
  return { boss, enemy: state.enemies[boss.slot] };
}

function enterFight(depth: number, gimmick: BossGimmickId) {
  // Floor 1's Gatekeeper rules out a second one in a real run. Stage only this matchup.
  const staged = depth === 2 && gimmick === 'positioning';
  const seed = staged ? 0 : seeds.find(seed => dealBosses(seed)[depth - 1] === gimmick);
  if (seed === undefined) throw new Error(`No seed deals ${gimmick} to floor ${depth}`);
  const state = createGameState();
  startNewRun(state, seed);
  for (let floor = 1; floor < depth; floor++) descend(state);
  expect(state.run.depth).toBe(depth);
  if (staged) state.run.bosses[depth - 1] = gimmick;
  const fight = enterBossRoom(state);
  expect(fight.boss.gimmick).toBe(gimmick);
  return { state, ...fight };
}

function meetBosses(state: GameState, seed: number): BossGimmickId[] {
  startNewRun(state, seed);
  const dealt = [...state.run.bosses];
  const met: BossGimmickId[] = [];
  for (let floor = 1; floor <= HEAT.unlockDepth; floor++) {
    expect(state.run.depth).toBe(floor);
    met.push(enterBossRoom(state).boss.gimmick);
    if (floor < HEAT.unlockDepth) descend(state);
  }
  expect(met).toEqual(dealt);
  expect(state.run.bosses).toEqual(dealt);
  return met;
}

it('ROGUEDESCENT-T44 the seed of the run deals the bosses', () => {
  const state = createGameState();
  const first = meetBosses(state, 1);
  expect(meetBosses(state, 2)).not.toEqual(first);
  expect(meetBosses(state, 1)).toEqual(first);

  const day = '2027-01-01';
  const dailyBosses = meetBosses(state, daySeed(day));
  startDayRun(state, day);
  expect(state.run.bosses).toEqual(dailyBosses);
});

it('ROGUEDESCENT-T44 no boss comes twice in a row', () => {
  const state = createGameState();
  for (const seed of seeds) {
    startNewRun(state, seed);
    const { bosses } = state.run;
    expect(bosses.slice(1, 4).sort()).toEqual(recurringBosses);
    expect(bosses.slice(4, 7).sort()).toEqual(recurringBosses);
    for (let i = 1; i < bosses.length; i++) expect(bosses[i]).not.toBe(bosses[i - 1]);
  }
});

it('ROGUEDESCENT-T44 the Bone Caller calls its skulls on floor 2', () => {
  const { state, boss, enemy } = enterFight(2, 'adds');
  const { player } = state;
  for (let frame = 0; frame < 10 / SIM_DT; frame++) {
    player.x = enemy.x + 3;
    player.y = enemy.y;
    player.health = playerMaxHealth(player);
    update(state, idle(), SIM_DT);
    if (state.enemies.some(e => e.active && e.type === 'bossadd')) break;
  }
  expect(boss.phases).toBe(1);
  expect(boss.outerPhase).toBe(1);
  expect(enemy.health).toBe(boss.maxHealth);
  const skulls = state.enemies.filter(e => e.active && e.type === 'bossadd');
  expect(skulls).toHaveLength(BOSS.summon.count);
  expect(skulls.every(e => e.roomIndex === state.bossRoom)).toBe(true);
});

it('ROGUEDESCENT-T44 every boss can be beaten on an early floor', () => {
  for (const depth of [2, 4]) {
    for (const gimmick of recurringBosses) {
      for (const weapon of ['sword', 'bow'] as const) {
        const { state, boss, enemy } = enterFight(depth, gimmick);
        const { player } = state;
        const matchup = `floor ${depth}, ${gimmick}, ${weapon}`;
        const gap = weapon === 'sword' ? MELEE.range : 3;
        for (let frame = 0; frame < 60 / SIM_DT && enemy.active; frame++) {
          // Follow the weak side and let the sim resolve every shot, swing and cooldown.
          const angle = boss.vulnerableAngle;
          player.x = enemy.x + Math.cos(angle) * gap;
          player.y = enemy.y + Math.sin(angle) * gap;
          player.health = playerMaxHealth(player);
          update(state, intent({
            aimX: -Math.cos(angle + ISO_YAW),
            aimY: -Math.sin(angle + ISO_YAW),
            melee: weapon === 'sword',
            ranged: weapon === 'bow',
          }), SIM_DT);
        }
        expect(state.rooms[state.bossRoom].dropsCollected, matchup).toBe(0);
        expect(state.rooms[state.bossRoom].phase, matchup).toBe('cleared');
        expect(state.stairs.active, matchup).toBe(true);
      }
    }
  }
});

it('ROGUEDESCENT-T44 the first and the last boss stay', () => {
  const state = createGameState();
  for (const seed of [0, 1, 2]) {
    const bosses = meetBosses(state, seed);
    expect(bosses[0]).toBe('positioning');
    expect(bosses.at(-1)).toBe('final');
  }
  startNewRun(state, 1);
  state.run.depth = HEAT.unlockDepth + 1;
  expect(enterBossRoom(state).boss.gimmick).toBe(bossGimmickForDepth(state.run.depth));
});

it('ROGUEDESCENT-T44 a boss is as strong as its floor', () => {
  for (const depth of [2, 4]) {
    for (const gimmick of recurringBosses) {
      const { boss, enemy } = enterFight(depth, gimmick);
      expect(enemy.health).toBe(bossHpForDepth(depth));
      expect(boss.maxHealth).toBe(enemy.health);
      expect(enemy.attackDamage).toBe(bossDamageForDepth(depth));
      expect(boss.phases).toBe(bossPhasesForDepth(depth));
    }
  }
});

async function fingerprint(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

it('ROGUEDESCENT-T44 the rest of a seed stays the same', async () => {
  const state = createGameState();
  startNewRun(state, 41, { ...BASE_RUN_CONFIG, unlocked: new Set(['altar']) });
  const rooms = [];
  const kinds = [];
  const loot = [];
  for (let depth = 1; depth <= HEAT.unlockDepth; depth++) {
    expect(state.run.depth).toBe(depth);
    rooms.push({ map: state.room, spawn: state.spawn, bossRoom: state.bossRoom });
    kinds.push(state.rooms.map(({ rect, kind, spawns, later }) => ({ rect, kind, spawns, later })));
    loot.push({
      altar: structuredClone(state.altar),
      chests: structuredClone(state.chests.filter(chest => chest.active)),
      chestPicks: Array.from({ length: 8 }, () => chooseChestPicks(state.player, state.chestRng)),
      drops: Array.from({ length: 16 }, () => rollDrop(state.dropRng)),
      combat: Array.from({ length: 8 }, () => state.combatRng.next()),
    });
    if (depth < HEAT.unlockDepth) descend(state);
  }
  // Captured at 4e1b390, before introducing the boss RNG.
  expect({
    rooms: await fingerprint(rooms),
    kinds: await fingerprint(kinds),
    loot: await fingerprint(loot),
  }).toMatchInlineSnapshot(`
    {
      "kinds": "81ba6e1c73e80dd80fbfa5dfd01d0ebfeb8d050bd72bc1cdd2302e27f8025262",
      "loot": "4f5db76c4e36a0647177cb4702a620baed2a3d64352c17d1f69c34eaaa888f7a",
      "rooms": "e79c0642a031180ff2d8ef53ae56b86804fe3fee1f0c205f722a4baa3f9f2647",
    }
  `);
});
