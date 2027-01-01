import { expect, it } from 'vitest';
import { ALTAR, DESCENT, HEAT, ISO_YAW, PALETTE, SIM_DT } from '../../utils/constants';
import { altarDeal } from '../Altar';
import { generateDungeon } from '../Dungeon';
import { rollAndSpawnDrop } from '../Encounter';
import { BASE_RUN_CONFIG, createGameState, startNewRun, update, type GameState } from '../GameState';
import { currentPowerupLevel, isLeanableKind } from '../Pickup';
import { idle, intent, placeInRoom, runFrames } from './l1-harness';

const holdFrames = Math.ceil(ALTAR.holdSec / SIM_DT);

function descend(state: GameState): void {
  // Start at the descent gate after a boss win. Let the sim load the next floor.
  state.bossDefeated = true;
  state.stairs.x = state.player.x;
  state.stairs.y = state.player.y;
  state.stairs.held = DESCENT.holdSec;
  update(state, idle(), SIM_DT);
}

function altarFloor(...unlocked: string[]): GameState {
  const state = createGameState({ ...BASE_RUN_CONFIG, unlocked: new Set(['altar', ...unlocked]) });
  descend(state);
  expect(state.run.depth).toBe(2);
  expect(state.altar.roomIndex).toBeGreaterThan(0);
  return state;
}

function finishAltarFight(state: GameState): void {
  const room = state.altar.roomIndex;
  placeInRoom(state, room);
  update(state, idle(), SIM_DT);
  expect(state.activeRoom).toBe(room);

  state.player.x = state.altar.x;
  state.player.y = state.altar.y;
  for (let wave = 0; wave <= state.rooms[room].later.length; wave++) {
    for (const enemy of state.enemies) enemy.active = false;
    update(state, idle(), SIM_DT);
  }
  expect(state.rooms[room].phase).toBe('cleared');
}

function armAndReturn(state: GameState): void {
  const { x, y } = state.altar;
  state.player.x = x - 2 * ALTAR.radius;
  update(state, idle(), SIM_DT);
  state.player.x = x;
  state.player.y = y;
}

it('ROGUEDESCENT-T32 standing on the altar trades one power for another', () => {
  const state = altarFloor();
  Object.assign(state.player, { pierceLevel: 2, burnLevel: 2, drLevel: 3, extraChargeLevel: 3 });
  finishAltarFight(state);
  armAndReturn(state);
  const { health, dashCharges } = state.player;
  const deal = altarDeal(state)!;
  expect(deal).toEqual({ give: 'pierce', get: state.altar.offers.find((k) => k !== 'pierce' && k !== 'burn'), level: 2 });
  runFrames(state, idle, holdFrames - 1);
  expect(state.altar.got).toBeNull();
  expect(state.player.pierceLevel).toBe(2);

  update(state, idle(), SIM_DT);
  expect(state.altar.got).toBe(deal.get);
  expect(currentPowerupLevel(state.player, deal.get)).toBe(2);
  expect(state.player).toMatchObject({ pierceLevel: 0, burnLevel: 2, drLevel: 3, extraChargeLevel: 3, health, dashCharges });
  expect(state.particles.filter((p) => p.active && p.tint === PALETTE.altarGlow)).toHaveLength(ALTAR.burstCount);
});

it('ROGUEDESCENT-T32 nobody trades by accident', () => {
  const state = altarFloor();
  state.player.pierceLevel = 2;
  finishAltarFight(state);
  runFrames(state, idle, 2 * holdFrames);
  expect(state.altar).toMatchObject({ armed: false, held: 0, got: null });

  state.player.x = state.altar.x - 2 * ALTAR.radius;
  // Rotate the screen input to walk straight across the altar along world x.
  const across = intent({ moveX: Math.cos(ISO_YAW), moveY: Math.sin(ISO_YAW) });
  runFrames(state, () => across, holdFrames, (s) => s.altar.held > 0);
  expect(state.altar.held).toBeGreaterThan(0);
  runFrames(state, () => across, holdFrames, (s) => s.player.x > s.altar.x + ALTAR.radius);
  expect(state.player.x).toBeGreaterThan(state.altar.x + ALTAR.radius);
  expect(state.altar).toMatchObject({ armed: true, held: 0, got: null });
  expect(state.player.pierceLevel).toBe(2);
});

it('ROGUEDESCENT-T32 an altar trades once and the power stays', () => {
  const state = altarFloor();
  state.player.pierceLevel = 3;
  finishAltarFight(state);
  armAndReturn(state);
  runFrames(state, idle, holdFrames);
  const got = state.altar.got!;
  expect(got).toBe(state.altar.offers.find((k) => k !== 'pierce'));

  armAndReturn(state);
  runFrames(state, idle, 2 * holdFrames);
  expect(state.altar.got).toBe(got);
  expect(currentPowerupLevel(state.player, got)).toBe(3);
  expect(state.player.pierceLevel).toBe(0);

  descend(state);
  expect(state.run.depth).toBe(3);
  expect(state.altar).toMatchObject({ got: null, held: 0, armed: false });
  expect(currentPowerupLevel(state.player, got)).toBe(3);
  expect(state.player.pierceLevel).toBe(0);
});

it('ROGUEDESCENT-T32 the altar stands in a room without another choice', () => {
  const state = altarFloor();
  for (let seed = 1; seed <= 12; seed++) {
    startNewRun(state, seed);
    expect(state.altar.roomIndex).toBe(-1);
    for (let depth = 2; depth <= HEAT.unlockDepth; depth++) {
      descend(state);
      const floor = generateDungeon(state.seed);
      const { roomIndex, x, y } = state.altar;
      const eligible = state.rooms.some((r, i) =>
        i > 0 && i !== state.bossRoom && !floor.chestRooms.includes(i) && r.kind !== 'champion');
      if (!eligible) {
        expect(roomIndex).toBe(-1);
        continue;
      }
      expect(roomIndex).toBeGreaterThan(0);
      expect(roomIndex).not.toBe(state.bossRoom);
      expect(floor.chestRooms).not.toContain(roomIndex);
      expect(state.rooms[roomIndex].kind).not.toBe('champion');
      const rect = state.rooms[roomIndex].rect;
      expect({ x, y }).toEqual({ x: (rect.x + rect.w / 2) * floor.room.tileSize, y: (rect.y + rect.h / 2) * floor.room.tileSize });
    }
  }
});

it('ROGUEDESCENT-T32 the altar offers an unlocked power the player lacks', () => {
  for (const unlocks of [[], ['freeze']]) {
    const state = altarFloor(...unlocks);
    expect(altarDeal(state)).toBeNull();
    Object.assign(state.player, {
      meleeLevel: 1, rangedLevel: 1, pierceLevel: 2, knockbackLevel: 1,
      lifestealLevel: 1, burnLevel: 1, chainLevel: 1, critLevel: 1,
    });
    expect(state.altar.offers.slice().sort()).toEqual([
      'burn', 'chain', 'crit', ...unlocks, 'knockback', 'lifesteal', 'melee', 'pierce', 'ranged',
    ]);
    expect(altarDeal(state)).toEqual(unlocks.length ? { give: 'pierce', get: 'freeze', level: 2 } : null);
  }
});

it('ROGUEDESCENT-T32 the altar offers exactly the powers a run may find', () => {
  const traded = ['melee', 'ranged', 'pierce', 'knockback', 'lifesteal', 'burn', 'chain', 'crit', 'freeze', 'fireRate'];
  for (const unlocks of [[], ['freeze'], ['fireRate'], ['freeze', 'fireRate']]) {
    const state = altarFloor(...unlocks);
    expect(state.altar.offers.slice().sort()).toEqual(
      traded.filter((kind) => isLeanableKind(kind, state.config.unlocked)).sort(),
    );
  }
});

it('ROGUEDESCENT-T32 a run without the unlock has no altar', () => {
  const state = createGameState({ ...BASE_RUN_CONFIG, unlocked: new Set(['freeze']) });
  for (let depth = 1; depth <= HEAT.unlockDepth; depth++) {
    expect(state.run.depth).toBe(depth);
    expect(state.altar).toMatchObject({ roomIndex: -1, offers: [], got: null });
    expect(altarDeal(state)).toBeNull();
    if (depth < HEAT.unlockDepth) descend(state);
  }
});

it('ROGUEDESCENT-T32 the altar leaves the rest of the floor alone', () => {
  const withAltar = altarFloor('freeze');
  const withoutAltar = createGameState({ ...BASE_RUN_CONFIG, unlocked: new Set(['freeze']) });
  descend(withoutAltar);
  expect(withAltar.seed).toBe(withoutAltar.seed);
  expect(withAltar.room).toEqual(withoutAltar.room);
  expect(withAltar.rooms).toEqual(withoutAltar.rooms);
  expect(withAltar.chests).toEqual(withoutAltar.chests);

  for (const state of [withAltar, withoutAltar]) {
    const chest = state.chests.find((c) => c.active)!;
    state.rooms[chest.roomIndex].phase = 'cleared';
    Object.assign(state.player, { x: chest.x, y: chest.y });
    update(state, idle(), SIM_DT);
    expect(chest.opened).toBe(true);
    for (let i = 0; i < state.pickups.length; i++) rollAndSpawnDrop(state, chest.x, chest.y, state.dropRng);
    expect(state.pickups.filter((p) => p.active && p.pairId >= 0)).toHaveLength(2);
    expect(state.pickups.some((p) => p.active && p.pairId < 0)).toBe(true);
  }
  const drops = (state: GameState) => state.pickups
    .filter((p) => p.active)
    .map(({ x, y, kind, room, pairId, spawnGrace }) => ({ x, y, kind, room, pairId, spawnGrace }));
  expect(drops(withAltar)).toEqual(drops(withoutAltar));
  expect(withAltar.enemies).toEqual(withoutAltar.enemies);
  expect(withAltar.dropRng.next()).toBe(withoutAltar.dropRng.next());
  expect(withAltar.chestRng.next()).toBe(withoutAltar.chestRng.next());
  expect(withAltar.combatRng.next()).toBe(withoutAltar.combatRng.next());
});
