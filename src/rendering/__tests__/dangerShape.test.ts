import { expect, it } from 'vitest';
import { bossBlowReach } from '../../game/Boss';
import { damageEnemy } from '../../game/Combat';
import type { Rect } from '../../game/Dungeon';
import type { Enemy } from '../../game/Enemy';
import { createGameState, update, type GameState } from '../../game/GameState';
import { createIntent } from '../../game/Input';
import { ENEMY_TYPES, FREEZE_LEVELS, SIM_DT, type EnemyType } from '../../utils/constants';
import { createDangerOutline, createThreat, dangerOutline, threatOf } from '../dangerShape';

const arenaRect: Rect = { x: 1, y: 1, w: 32, h: 32 };
const center = 17;
const idle = createIntent();

function arena(type: EnemyType, depth: number, x = center, y = center, tileSize = 1): GameState {
  const state = createGameState();
  const side = arenaRect.w + 2;
  state.room = {
    tilesX: side, tilesY: side, tileSize, walls: [],
    solid: Array.from({ length: side * side }, (_, i) =>
      i < side || i >= side * (side - 1) || i % side === 0 || i % side === side - 1),
  };
  state.rooms = [{
    rect: arenaRect, phase: 'idle', kind: 'brawl', later: [], wavesCome: 0,
    doorCells: [], dropsSpawned: 0, dropsCollected: 0,
    spawns: [{ type, x, y }],
  }];
  state.chests.forEach(chest => { chest.active = false; });
  state.run.depth = depth;
  state.run.bosses[2] = 'knockback';
  state.run.bosses[4] = 'adds';
  state.bossRoom = type === 'boss' ? 0 : -1;
  state.stairs.roomIndex = -1;
  state.altar.roomIndex = -1;
  return state;
}

function advance(state: GameState, until: () => boolean): void {
  for (let i = 0; i < 240 && !until(); i++) update(state, idle, SIM_DT);
  expect(until()).toBe(true);
}

function windUpBoss(phase2: boolean, attackCursor: number, depth = 3) {
  const state = arena('boss', depth);
  const { player } = state;
  player.x = center + 2;
  player.y = center;
  update(state, idle, SIM_DT);
  const boss = state.boss!;
  const enemy = state.enemies[boss.slot];
  if (phase2) {
    enemy.health = boss.maxHealth / 2;
    enemy.phase = 'chase';
  }
  advance(state, () => boss.attackCursor === attackCursor &&
    enemy.phase === 'telegraph' && boss.outerPhase === (phase2 ? 2 : 1));
  return { state, enemy, boss, player };
}

function markAt(state: GameState, enemy: Enemy, rect = arenaRect) {
  const threat = createThreat();
  const outline = createDangerOutline();
  expect(threatOf(state, enemy, threat)).toBe(true);
  const count = dangerOutline(outline, threat, threat.reach, rect);
  const points = Array.from({ length: count }, (_, i) => ({
    x: outline.points[i * 2],
    y: outline.points[i * 2 + 1],
  }));
  return { threat, points };
}

function inOutline(points: ReturnType<typeof markAt>['points'], x: number, y: number): boolean {
  return points.every((a, i) => {
    const b = points[(i + 1) % points.length];
    return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) >= -1e-8;
  });
}

const bossBlows = [
  { phase2: false, attackCursor: 0, distance: 4, source: 'slam' },
  { phase2: false, attackCursor: 1, distance: 5, source: 'cleave' },
  { phase2: true, attackCursor: 0, distance: 5.2, source: 'slam' },
  { phase2: true, attackCursor: 1, distance: 6.5, source: 'cleave' },
] as const;

it('ROGUEDESCENT-T35 the mark of the boss is where the blow hurts', () => {
  for (const { phase2, attackCursor, distance, source } of bossBlows) {
    for (const angle of [0, 0.41, 1.22, 2.38, 3.8, 5.07]) {
      for (const offset of [-0.015, 0.015]) {
        const { state, enemy, player } = windUpBoss(phase2, attackCursor);
        const { points } = markAt(state, enemy);
        player.x = center + Math.cos(angle) * (distance + offset);
        player.y = center + Math.sin(angle) * (distance + offset);
        const marked = inOutline(points, player.x, player.y);
        expect(marked).toBe(offset < 0);
        const health = player.health;
        const previousSource = state.run.lastHitBy;
        advance(state, () => enemy.struck);
        expect(player.health < health).toBe(marked);
        expect(state.run.lastHitBy).toBe(marked ? source : previousSource);
      }
    }
  }
});

function windUpOgre(x: number, y: number, dx: number, dy: number, tileSize = 1) {
  const state = arena('bruiser', 5, x, y, tileSize);
  const { player } = state;
  // The hero enters far away, so the ogre starts on its place and walks. Then it
  // goes back to its place and the hero comes near: it winds up in the next step.
  player.x = x - 9;
  player.y = y;
  update(state, idle, SIM_DT);
  const enemy = state.enemies[0];
  enemy.x = enemy.prevX = x;
  enemy.y = enemy.prevY = y;
  enemy.phase = 'chase';
  enemy.timer = 0;
  player.x = x + dx;
  player.y = y + dy;
  update(state, idle, SIM_DT);
  expect(enemy.phase).toBe('telegraph');
  return { state, player, enemy };
}

it('ROGUEDESCENT-T35 the mark of an ogre lies along its leap', () => {
  for (const target of [
    { dx: 3.4, dy: 0, hit: true },
    { dx: 3.9, dy: 0, hit: false },
    { dx: 0.3, dy: 2.3, hit: false },
  ]) {
    const state = arena('bruiser', 5);
    const { player } = state;
    player.x = center + 9;
    player.y = center;
    update(state, idle, SIM_DT);
    const enemy = state.enemies[0];
    // Let a real slow age before the ogre commits. It wears off after the
    // marker appears but before the leap, so the leap still has full reach.
    player.freezeLevel = 1;
    damageEnemy(enemy, 1, 0, 0, 0, state, 'direct');
    expect(enemy.slowTimer).toBe(FREEZE_LEVELS.duration);
    advance(state, () => enemy.slowTimer <= 0.1);
    player.x = enemy.x + 1.5;
    update(state, idle, SIM_DT);
    expect(enemy.phase).toBe('telegraph');
    expect(enemy.slowTimer).toBeGreaterThan(0);
    const before = markAt(state, enemy);
    player.x = enemy.x + target.dx;
    player.y = enemy.y + target.dy;
    const { threat, points } = markAt(state, enemy);

    expect(threat.bx - threat.ax).toBeCloseTo(1.65);
    expect(threat.by).toBe(threat.ay);
    expect(points).toEqual(before.points);
    expect(inOutline(points, player.x, player.y)).toBe(target.hit);
    const health = player.health;
    advance(state, () => enemy.phase === 'recover');
    expect(player.health < health).toBe(target.hit);
    expect(enemy.prevX).toBeCloseTo(threat.bx, 8);
    expect(enemy.prevY).toBeCloseTo(threat.by, 8);
  }
});

it('ROGUEDESCENT-T35 the mark ends at the walls', () => {
  const { state, enemy, player } = windUpOgre(64.8, 64.8, 0.6, 1, 2);
  const rect = { x: 2, y: 2, w: 64, h: 64 };
  const { threat, points } = markAt(state, enemy, rect);
  expect(threat.bx).toBe(65.4);
  expect(threat.by).toBe(65.4);
  expect(points.every(({ x, y }) => x >= 2 && x <= 66 && y >= 2 && y <= 66)).toBe(true);
  expect(points).toContainEqual({ x: 66, y: 66 });
  expect(inOutline(points, 65.7, 65.7)).toBe(true);
  expect(inOutline(points, 66.01, 65.7)).toBe(false);

  player.x = 65.6;
  player.y = 65.6;
  const health = player.health;
  advance(state, () => enemy.phase === 'recover');
  expect(player.health).toBe(health - enemy.attackDamage);
  expect(enemy.x).toBeCloseTo(threat.bx, 8);
  expect(enemy.y).toBeCloseTo(threat.by, 8);
});

it('ROGUEDESCENT-T35 calling helpers shows no mark', () => {
  const { state, enemy, player, boss } = windUpBoss(true, 1, 5);
  const threat = createThreat();
  const health = player.health;
  expect(bossBlowReach(boss)).toBe(0);
  expect(threatOf(state, enemy, threat)).toBe(false);
  advance(state, () => enemy.struck);
  expect(threatOf(state, enemy, threat)).toBe(false);
  expect(player.health).toBe(health);
  expect(state.enemies.some(e => e.active && e.type === 'bossadd')).toBe(true);
  advance(state, () => boss.attackCursor === 2 && enemy.phase === 'telegraph');
  expect(threatOf(state, enemy, threat)).toBe(true);
  expect(threat.reach).toBe(5.2);
});

it('ROGUEDESCENT-T35 slam and cleave reach as far as before', () => {
  for (const { phase2, attackCursor, distance } of bossBlows) {
    for (const offset of [0, 0.001]) {
      const { state, enemy, boss, player } = windUpBoss(phase2, attackCursor);
      expect(bossBlowReach(boss)).toBe(distance);
      player.x = center + distance + offset;
      const health = player.health;
      advance(state, () => enemy.struck);
      expect(player.health < health).toBe(offset === 0);
    }
  }
});

it('ROGUEDESCENT-T35 the smaller enemies leave the floor clear', () => {
  const threat = createThreat();
  const types = Object.keys(ENEMY_TYPES) as EnemyType[];
  for (const type of types) {
    const state = arena(type, 5);
    state.player.x = center + 9;
    state.player.y = center;
    update(state, idle, SIM_DT);
    const enemy = state.enemies[0];
    expect(enemy.phase).toBe('chase');
    expect(threatOf(state, enemy, threat)).toBe(false);
    if (type === 'boss' || type === 'bruiser') continue;
    state.player.x = enemy.x + 1;
    state.player.y = enemy.y;
    advance(state, () => enemy.phase === 'telegraph');
    expect(threatOf(state, enemy, threat)).toBe(false);
    advance(state, () => enemy.phase === 'strike');
    expect(threatOf(state, enemy, threat)).toBe(false);
  }
  const { state, enemy } = windUpOgre(center, center, 1.5, 0);
  enemy.active = false;
  expect(threatOf(state, enemy, threat)).toBe(false);
});
