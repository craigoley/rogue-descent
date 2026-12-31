import { expect, it } from 'vitest';
import { BOSS, DEFENSE, ENEMY_TYPES, SIM_DT, type EnemyType } from '../../utils/constants';
import { createBossState } from '../Boss';
import { spawnEnemy, updateEnemies } from '../Enemy';
import { createGameState, startNewRun, update, type GameState } from '../GameState';
import { createIntent } from '../Input';

function arena(): GameState {
  const state = createGameState();
  state.room = { tilesX: 40, tilesY: 40, tileSize: 1, walls: [], solid: Array(40 * 40).fill(false) };
  state.rooms = [];
  state.activeRoom = -1;
  state.player.x = state.player.y = 20;
  return state;
}

function spawnAttacker(state: GameState, type: EnemyType, depth = 1) {
  const distance = type === 'ranged' ? ENEMY_TYPES.ranged.preferredRange : 0.5;
  const slot = state.enemies.findIndex((enemy) => !enemy.active);
  expect(spawnEnemy(state.enemies, state.player.x + distance, state.player.y, depth, type)).toBe(true);
  if (type === 'boss') state.boss = createBossState(slot, depth);
  return state.enemies[slot];
}

function advanceUntilHit(state: GameState): void {
  const intent = createIntent();
  const health = state.player.health;
  for (let step = 0; step < 3 / SIM_DT && state.player.health === health; step++) {
    update(state, intent, SIM_DT);
  }
  expect(state.player.health).toBeLessThan(health);
}

it('ROGUEDESCENT-T27 every attack that lands leaves its name', () => {
  for (const type of ['chaser', 'armored', 'ranged', 'swarmer', 'bruiser', 'bossadd'] as const) {
    const state = arena();
    spawnAttacker(state, type);
    advanceUntilHit(state);
    expect(state.run.lastHitBy, type).toBe(type);
  }

  const state = arena();
  const boss = spawnAttacker(state, 'boss', 3);
  advanceUntilHit(state);
  expect(state.run.lastHitBy).toBe('slam');

  // The depth-three boss follows its slam with a cleave. Let that hit end the run.
  state.player.health = boss.attackDamage;
  advanceUntilHit(state);
  expect(state.player.health).toBe(0);
  expect(state.run.lastHitBy).toBe('cleave');
  const intent = createIntent();
  for (let step = 0; step < 2 / SIM_DT && !state.runOver; step++) update(state, intent, SIM_DT);
  expect(state.runOver).toBe(true);
  expect(state.run.lastHitBy).toBe('cleave');
});

it('ROGUEDESCENT-T27 a new run forgets the last blow', () => {
  const state = arena();
  expect(state.run.lastHitBy).toBeNull();
  spawnAttacker(state, 'chaser');
  advanceUntilHit(state);
  expect(state.run.lastHitBy).toBe('chaser');
  startNewRun(state, state.seed);
  expect(state.run.lastHitBy).toBeNull();
});

it('ROGUEDESCENT-T27 a dodged hit leaves no name', () => {
  const state = arena();
  spawnAttacker(state, 'chaser');
  const health = state.player.health;
  state.player.iframeTimer = SIM_DT;
  for (let step = 0; step < 1 / SIM_DT && state.player.dodgeFxTimer === 0; step++) {
    updateEnemies(state, SIM_DT);
  }
  expect(state.player.dodgeFxTimer).toBeGreaterThan(0);
  expect(state.player.health).toBe(health);
  expect(state.run.lastHitBy).toBeNull();
});

it('ROGUEDESCENT-T27 a hit takes the same health as before', () => {
  const state = arena();
  const boss = spawnAttacker(state, 'boss', 3);
  state.player.drLevel = 2;
  const health = state.player.health;
  const damage = boss.attackDamage * (1 - 2 * DEFENSE.drPerLevel);
  advanceUntilHit(state);
  expect(state.player.health).toBeCloseTo(health - damage);

  const enemy = spawnAttacker(state, 'armored');
  enemy.phase = 'strike';
  updateEnemies(state, SIM_DT);
  expect(enemy.struck).toBe(true);
  expect(state.run.lastHitBy).toBe('slam');
  expect(state.player.health).toBeCloseTo(health - damage);
  enemy.active = false;

  advanceUntilHit(state);
  expect(state.run.lastHitBy).toBe('cleave');
  expect(state.player.health).toBeCloseTo(health - damage - damage * BOSS.cleave.damageMult);
});
