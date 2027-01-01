import { Scene, type Sprite } from 'three';
import { expect, it } from 'vitest';
import { damageEnemy } from '../../game/Combat';
import { spawnEnemy, type Enemy } from '../../game/Enemy';
import { createGameState, regenerate, update, type GameState } from '../../game/GameState';
import { NO_HEAT } from '../../game/Heat';
import { createIntent } from '../../game/Input';
import { HEALTH_MARK, ROOM_KINDS, SIM_DT } from '../../utils/constants';
import { HealthMarks, healthShown } from '../HealthMarks';

function setup(state = createGameState()) {
  const scene = new Scene();
  const marks = new HealthMarks(scene);
  const bars = (enemy: Enemy) => {
    const slot = state.enemies.indexOf(enemy);
    return scene.children.slice(2 * slot, 2 * slot + 2) as [Sprite, Sprite];
  };
  return { state, marks, bars };
}

function placePlayer(state: GameState, x: number, y: number): void {
  state.player.x = state.player.prevX = x;
  state.player.y = state.player.prevY = y;
}

function enterRoom(state: GameState, index: number): void {
  const { x, y, w, h } = state.rooms[index].rect;
  const { tileSize, tilesX, corridor } = state.room;
  for (let ty = y; ty < y + h; ty++) {
    for (let tx = x; tx < x + w; tx++) {
      if (corridor?.[ty * tilesX + tx]) continue;
      placePlayer(state, (tx + 0.5) * tileSize, (ty + 0.5) * tileSize);
      update(state, createIntent(), SIM_DT);
      expect(state.activeRoom).toBe(index);
      return;
    }
  }
  throw new Error('Room has no body floor');
}

function enterChampion(state: GameState): Enemy {
  regenerate(state, 777);
  enterRoom(state, state.rooms.findIndex((room) => room.kind === 'champion'));
  return state.enemies.find((e) => e.active && e.champion)!;
}

function openMimic(state: GameState): Enemy {
  regenerate(state, 781); // The first seeded chest roll yields a mimic.
  const chest = state.chests.find((c) => c.active)!;
  state.rooms[chest.roomIndex].phase = 'cleared';
  placePlayer(state, chest.x, chest.y);
  update(state, createIntent(), SIM_DT);
  return state.enemies.find((e) => e.active && e.mimic)!;
}

const hit = (state: GameState, enemy: Enemy, damage: number) =>
  damageEnemy(enemy, damage, 0, 0, 0, state);

it('ROGUEDESCENT-T56 a hurt champion shows the health it has left', () => {
  const { state, marks, bars } = setup();
  const champion = enterChampion(state);
  const [track, fill] = bars(champion);
  hit(state, champion, 34);
  marks.sync(state, 0.25);
  expect(healthShown(champion)).toBeCloseTo(70 / 104);
  expect(track.visible && fill.visible).toBe(true);
  expect(track.position.x).toBeCloseTo(champion.prevX * 0.75 + champion.x * 0.25);
  expect(track.position.z).toBeCloseTo(champion.prevY * 0.75 + champion.y * 0.25);
  expect(track.position.y).toBe(HEALTH_MARK.lift.chaser * ROOM_KINDS.championSize);
  expect(fill.position).toEqual(track.position);
  expect(fill.scale.x / track.scale.x).toBeCloseTo(70 / 104);

  hit(state, champion, 34);
  marks.sync(state, 1);
  expect(fill.scale.x / track.scale.x).toBeCloseTo(36 / 104);
});

it('ROGUEDESCENT-T56 every strong enemy has a bar of its own', () => {
  const { state, marks, bars } = setup(createGameState({
    unlocked: new Set(['armored-chaser']),
    runStart: null,
    heat: { ...NO_HEAT, thickSkin: 1, crowd: 2 },
  }));
  state.run.depth = 5;
  regenerate(state, 777);
  enterRoom(state, state.rooms.findIndex((room, index) => index > 0 && room.spawns.some((e) => e.type === 'bruiser') &&
    room.spawns.some((e) => e.type === 'armored')));
  const ogre = state.enemies.find((e) => e.active && e.type === 'bruiser')!;
  const knight = state.enemies.find((e) => e.active && e.type === 'armored')!;
  hit(state, ogre, 34);
  hit(state, knight, 34);
  marks.sync(state, 1);

  // Floor 5 adds 72% health and one rank of Thick Skin adds another 20%.
  const ogreFull = 140 * 1.72 * 1.2;
  const knightFull = 90 * 1.72 * 1.2;
  for (const [enemy, full] of [[ogre, ogreFull], [knight, knightFull]] as const) {
    const [track, fill] = bars(enemy);
    expect(track.visible && fill.visible).toBe(true);
    expect(track.position.x).toBe(enemy.x);
    expect(fill.scale.x / track.scale.x).toBeCloseTo((full - 34) / full);
  }
  expect(bars(ogre)[1].scale.x).toBeGreaterThan(bars(knight)[1].scale.x);

  const mimicGame = setup();
  const mimic = openMimic(mimicGame.state);
  hit(mimicGame.state, mimic, 34);
  mimicGame.marks.sync(mimicGame.state, 1);
  const [track, fill] = mimicGame.bars(mimic);
  expect(track.visible && fill.visible).toBe(true);
  expect(track.position.y).toBe(HEALTH_MARK.lift.mimic);
  expect(fill.scale.x / track.scale.x).toBeCloseTo(66 / 100);
});

it('ROGUEDESCENT-T56 the bar shrinks toward its left end', () => {
  const { state, marks, bars } = setup();
  const champion = enterChampion(state);
  const [track, fill] = bars(champion);
  for (const [damage, remaining] of [[1, 103], [51, 52], [51, 1]]) {
    hit(state, champion, damage);
    marks.sync(state, 1);
    const trackLeft = -track.center.x * track.scale.x;
    const fillLeft = -fill.center.x * fill.scale.x;
    expect(fillLeft).toBeCloseTo(trackLeft);
    expect(fillLeft + fill.scale.x).toBeCloseTo(trackLeft + track.scale.x * remaining / 104);
  }
});

it('ROGUEDESCENT-T56 small, unhurt and dead enemies have no bar', () => {
  const { state, marks, bars } = setup();
  const champion = enterChampion(state);
  const expectHidden = (enemy: Enemy) => {
    expect(healthShown(enemy)).toBe(0);
    expect(bars(enemy).map((sprite) => sprite.visible)).toEqual([false, false]);
  };
  marks.sync(state, 1);
  expectHidden(champion);

  hit(state, champion, 34);
  marks.sync(state, 1);
  expect(bars(champion).map((sprite) => sprite.visible)).toEqual([true, true]);
  hit(state, champion, 70);
  marks.sync(state, 1);
  expectHidden(champion);

  for (const type of ['chaser', 'swarmer', 'ranged'] as const) {
    const enemy = state.enemies.find((e) => !e.active)!;
    expect(spawnEnemy(state.enemies, state.player.x, state.player.y, 1, type)).toBe(true);
    hit(state, enemy, 1);
    marks.sync(state, 1);
    expect(enemy.health).toBeGreaterThan(0);
    expectHidden(enemy);
  }
});

it('ROGUEDESCENT-T56 the boss gets no second bar', () => {
  const { state, marks, bars } = setup();
  enterRoom(state, state.bossRoom);
  const boss = state.enemies[state.boss!.slot];
  damageEnemy(boss, 34, 0, 0, 0, state, 'tick');
  expect(boss.health / state.boss!.maxHealth).toBeCloseTo(176 / 210);
  marks.sync(state, 1);
  expect(healthShown(boss)).toBe(0);
  expect(bars(boss).map((sprite) => sprite.visible)).toEqual([false, false]);
});

it('ROGUEDESCENT-T56 no enemy gains or loses health', () => {
  const state = createGameState();
  const champion = enterChampion(state);
  expect([champion.health, champion.fullHealth]).toEqual([104, 104]);
  const mimic = openMimic(state);
  expect([mimic.health, mimic.fullHealth]).toEqual([100, 100]);
  regenerate(state, 777);
  enterRoom(state, state.bossRoom);
  const boss = state.enemies[state.boss!.slot];
  expect([boss.health, boss.fullHealth, state.boss!.maxHealth]).toEqual([210, 210, 210]);
});
