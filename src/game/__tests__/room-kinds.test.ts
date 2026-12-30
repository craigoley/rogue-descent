import { describe, expect, it } from 'vitest';
import { POOL, ROOM_KINDS, SIM_DT } from '../../utils/constants';
import { generateDungeon } from '../Dungeon';
import { buildEncounters } from '../Encounter';
import { createGameState, regenerate, update, type GameState } from '../GameState';
import { createIntent } from '../Input';
import type { RoomKind } from '../RoomKinds';

const SEEDS = Array.from({ length: 40 }, (_, i) => 101 + i * 37);

/** A game standing in the middle of the first room of `kind` at `depth`. */
function enter(kind: RoomKind, depth: number, seed = 777): { s: GameState; room: number } {
  const s = createGameState();
  s.run.depth = depth;
  regenerate(s, seed);
  const room = s.rooms.findIndex((r) => r.kind === kind);
  const r = s.rooms[room].rect;
  s.player.x = s.player.prevX = r.x + r.w / 2;
  s.player.y = s.player.prevY = r.y + r.h / 2;
  // Step in from the body floor, wherever the corridor runs.
  for (let ty = r.y; ty < r.y + r.h && s.activeRoom < 0; ty++) {
    for (let tx = r.x; tx < r.x + r.w && s.activeRoom < 0; tx++) {
      if (s.room.corridor?.[ty * s.room.tilesX + tx]) continue;
      s.player.x = s.player.prevX = tx + 0.5;
      s.player.y = s.player.prevY = ty + 0.5;
      update(s, createIntent(), SIM_DT);
    }
  }
  expect(s.activeRoom).toBe(room);
  return { s, room };
}
const live = (s: GameState) => s.enemies.filter((e) => e.active);
const kill = (s: GameState, keep = 0) => live(s).slice(keep).forEach((e) => (e.active = false));

describe('room kinds — what a floor deals', () => {
  it('never touches the start or the boss room, and the first fight of a run is plain', () => {
    for (const seed of SEEDS) {
      const floor = generateDungeon(seed);
      const rooms = buildEncounters(floor, 1, undefined, undefined, seed);
      expect(rooms[0].kind).toBe('brawl');
      expect(rooms[floor.bossRoom].kind).toBe('brawl');
      expect(rooms[floor.bossRoom].spawns).toEqual([]);
      const mid = (i: number) => ({ x: rooms[i].rect.x + rooms[i].rect.w / 2, y: rooms[i].rect.y + rooms[i].rect.h / 2 });
      const byDistance = rooms
        .map((_, i) => i)
        .filter((i) => i !== 0 && i !== floor.bossRoom)
        .sort((a, b) => Math.hypot(mid(a).x - mid(0).x, mid(a).y - mid(0).y) - Math.hypot(mid(b).x - mid(0).x, mid(b).y - mid(0).y));
      expect(rooms[byDistance[0]].kind).toBe('brawl');
    }
  });

  it('gives each floor one champion room and each kind from its own depth on', () => {
    for (const depth of [1, 2, 3, 6]) {
      const kinds = buildEncounters(generateDungeon(777), depth, undefined, undefined, 777).map((r) => r.kind);
      for (const c of ROOM_KINDS.deck) {
        expect(kinds.filter((k) => k === c.kind).length).toBe(depth >= c.fromDepth ? c.count : 0);
      }
    }
  });

  it('is the same for the same seed and depth, and changes with the depth', () => {
    const deal = (d: number) => buildEncounters(generateDungeon(777), d, undefined, undefined, 777).map((r) => r.kind);
    expect(deal(4)).toEqual(deal(4));
    expect([3, 4, 5, 6].map((d) => deal(d).join()).every((k, _, all) => k === all[0])).toBe(false);
  });

  it('every enemy starts inside its room, clear of the walls, and fits the pool', () => {
    for (const seed of SEEDS) {
      for (const depth of [1, 3, 6, 9]) {
        for (const r of buildEncounters(generateDungeon(seed), depth, undefined, undefined, seed)) {
          for (const wave of [r.spawns, ...r.later]) {
            expect(wave.length).toBeLessThanOrEqual(POOL.enemies);
            for (const e of wave) {
              expect(e.x).toBeGreaterThan(r.rect.x + 0.5);
              expect(e.x).toBeLessThan(r.rect.x + r.rect.w - 0.5);
              expect(e.y).toBeGreaterThan(r.rect.y + 0.5);
              expect(e.y).toBeLessThan(r.rect.y + r.rect.h - 0.5);
            }
          }
        }
      }
    }
  });
});

describe('room kinds — how they fight', () => {
  it('ambush: the next wave comes while the last enemy still stands, and the doors stay shut', () => {
    const { s, room } = enter('ambush', 1);
    const enc = s.rooms[room];
    const before = live(s).length;
    kill(s, 1);
    update(s, createIntent(), SIM_DT);
    expect(enc.wavesCome).toBe(1);
    expect(live(s).length).toBe(1 + enc.later[0].length);
    expect(before).toBeGreaterThan(1);
    expect(enc.phase).toBe('active');
    // The newcomers stand still first, and none of them beside the hero.
    for (const e of live(s).filter((e) => e.phase === 'recover')) {
      expect(Math.hypot(e.x - s.player.x, e.y - s.player.y)).toBeGreaterThan(1.5);
    }
  });

  it('ambush: the room clears after the last wave, not before', () => {
    const { s, room } = enter('ambush', 6);
    const waves = s.rooms[room].later.length;
    expect(waves).toBe(2);
    for (let w = 0; w < waves; w++) {
      kill(s);
      update(s, createIntent(), SIM_DT);
      expect(s.rooms[room].phase).toBe('active');
      expect(live(s).length).toBeGreaterThan(0);
    }
    kill(s);
    update(s, createIntent(), SIM_DT);
    expect(s.rooms[room].phase).toBe('cleared');
    expect(s.activeRoom).toBe(-1);
  });

  it('the dead stay dead when the player slips out before the doors shut', () => {
    const { s, room } = enter('champion', 1);
    const before = live(s).length;
    const victim = live(s).find((e) => e.champion)!;
    victim.active = false; // killed before the player left
    const door = s.rooms[room].doorCells[0];
    s.room.solid[door.ty * s.room.tilesX + door.tx] = false; // not shut yet
    s.player.x = s.player.prevX = s.spawn.x;
    s.player.y = s.player.prevY = s.spawn.y;
    update(s, createIntent(), SIM_DT);
    expect(s.rooms[room].phase).toBe('idle');
    expect(s.rooms[room].spawns.length).toBe(before - 1);
    expect(s.rooms[room].spawns.some((q) => q.champion)).toBe(false);
  });

  it('nest: more beetles than a plain room has enemies', () => {
    const { s } = enter('nest', 2);
    expect(live(s).every((e) => e.type === 'swarmer')).toBe(true);
    expect(live(s).length).toBeGreaterThanOrEqual(5);
  });

  it('champion: one strong enemy, and it always leaves a choice of two', () => {
    const { s, room } = enter('champion', 1);
    const champs = live(s).filter((e) => e.champion);
    expect(champs.length).toBe(1);
    const plain = live(s).find((e) => !e.champion && e.type === champs[0].type);
    if (plain) expect(champs[0].health).toBeGreaterThan(plain.health * 2);
    Object.assign(champs[0], { health: 0.01, burnTimer: 1, burnDps: 100 }); // dies within the step
    update(s, createIntent(), SIM_DT);
    const picks = s.pickups.filter((p) => p.active && p.pairId >= 0);
    expect(picks.length).toBe(2);
    expect(picks[0].pairId).toBe(picks[1].pairId);
    expect(picks[0].kind).not.toBe(picks[1].kind);
    expect(picks.every((p) => p.room === room)).toBe(true);
  });

  it('a recycled enemy slot never stays a champion', () => {
    const { s } = enter('champion', 1);
    kill(s);
    regenerate(s, 5);
    const { s: again } = enter('nest', 2, 5);
    expect(again.enemies.some((e) => e.active && e.champion)).toBe(false);
  });
});
