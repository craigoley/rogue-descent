import { describe, expect, it } from 'vitest';
import { ENEMY_TYPES, POOL, ROOM_KINDS, SIM_DT } from '../../utils/constants';
import { damageEnemy } from '../Combat';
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

describe('room kinds — where the first enemies start', () => {
  const REACH = ENEMY_TYPES.chaser.attackRange;
  // Enemies that walk move a little in the one step the hero takes.
  const SLACK = 0.3;
  const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

  /** Every body tile of every idle room with a fight: the hero stands there and steps once. */
  function everyEntry(seed: number, depth: number, check: (s: GameState, room: number, spawnsBefore: string) => void): number {
    const s = createGameState();
    s.run.depth = depth;
    regenerate(s, seed);
    let tried = 0;
    s.rooms.forEach((enc, room) => {
      if (enc.phase !== 'idle' || enc.spawns.length === 0) return;
      const spawnsBefore = JSON.stringify(enc.spawns);
      for (let ty = enc.rect.y; ty < enc.rect.y + enc.rect.h; ty++) {
        for (let tx = enc.rect.x; tx < enc.rect.x + enc.rect.w; tx++) {
          if (s.room.corridor?.[ty * s.room.tilesX + tx]) continue;
          enc.phase = 'idle';
          s.activeRoom = -1;
          s.boss = null;
          s.enemies.forEach((e) => (e.active = false));
          s.player.x = s.player.prevX = tx + 0.5;
          s.player.y = s.player.prevY = ty + 0.5;
          update(s, createIntent(), SIM_DT);
          expect(s.activeRoom).toBe(room);
          check(s, room, spawnsBefore);
          tried++;
        }
      }
    });
    return tried;
  }
  const grid = [[101, 1], [138, 3], [175, 7], [212, 1], [249, 3], [286, 7]] as const;

  it('ROGUEDESCENT-T69 no enemy appears beside the hero', () => {
    let tried = 0;
    for (const [seed, depth] of grid) {
      tried += everyEntry(seed, depth, (s, room) => {
        for (const e of live(s).filter((q) => q.roomIndex === room)) {
          expect(dist(e, s.player)).toBeGreaterThanOrEqual(REACH - SLACK);
        }
      });
    }
    expect(tried).toBeGreaterThan(100);
  }, 30_000);

  it('ROGUEDESCENT-T69 an enemy near the hero waits a moment', () => {
    let waiting = 0;
    for (const [seed, depth] of grid) {
      everyEntry(seed, depth, (s) => {
        for (const e of live(s)) {
          if (dist(e, s.player) >= ROOM_KINDS.waveClear - SLACK) continue;
          if (e.phase !== 'recover') continue;
          expect(e.timer).toBeGreaterThan(ROOM_KINDS.waveArrive - 2 * SIM_DT);
          expect(e.timer).toBeLessThanOrEqual(ROOM_KINDS.waveArrive);
          waiting++;
        }
      });
    }
    expect(waiting).toBeGreaterThan(0);

    // A whole ring stands round the hero in the middle: nobody strikes, all can be hurt, then they walk.
    const s = createGameState();
    regenerate(s, 777);
    const room = s.rooms.findIndex((q) => q.kind === 'brawl' && q.phase === 'idle' && q.spawns.length > 0);
    const r = s.rooms[room].rect;
    // The body tile with the most enemies a step or two away.
    const count = (x: number, y: number) =>
      s.rooms[room].spawns.filter((q) => dist(q, { x, y }) >= REACH && dist(q, { x, y }) < ROOM_KINDS.waveClear).length;
    let at = { x: r.x + 0.5, y: r.y + 0.5 };
    for (let ty = r.y; ty < r.y + r.h; ty++) {
      for (let tx = r.x; tx < r.x + r.w; tx++) {
        if (s.room.corridor?.[ty * s.room.tilesX + tx]) continue;
        if (count(tx + 0.5, ty + 0.5) > count(at.x, at.y)) at = { x: tx + 0.5, y: ty + 0.5 };
      }
    }
    s.player.x = s.player.prevX = at.x;
    s.player.y = s.player.prevY = at.y;
    update(s, createIntent(), SIM_DT);
    expect(s.activeRoom).toBe(room);
    const near = live(s).filter((e) => dist(e, s.player) < ROOM_KINDS.waveClear);
    expect(near.length).toBeGreaterThan(0);
    const health = s.player.health;
    for (let t = 0; t < Math.floor(0.5 / SIM_DT); t++) update(s, createIntent(), SIM_DT);
    expect(s.player.health).toBe(health);
    for (const e of near) expect(e.phase).toBe('recover');
    const before = near[0].health;
    damageEnemy(near[0], 1, 0, 0, 0, s, 'direct');
    expect(near[0].health).toBeLessThan(before);
    for (let t = 0; t < Math.ceil(0.3 / SIM_DT) + 2; t++) update(s, createIntent(), SIM_DT);
    for (const e of near.filter((q) => q.active)) expect(e.phase).not.toBe('recover');
  }, 30_000);

  it('ROGUEDESCENT-T69 an enemy far away starts as before', () => {
    let far = 0;
    for (const [seed, depth] of grid) {
      everyEntry(seed, depth, (s, room, spawnsBefore) => {
        const enc = s.rooms[room];
        expect(JSON.stringify(enc.spawns)).toBe(spawnsBefore);
        enc.spawns.forEach((sp, k) => {
          if (dist(sp, s.player) < ROOM_KINDS.waveClear) return;
          const e = s.enemies[k];
          expect(e.active).toBe(true);
          expect(dist(e, sp)).toBeLessThanOrEqual(SLACK);
          expect(['chase', 'telegraph']).toContain(e.phase);
          far++;
        });
      });
    }
    expect(far).toBeGreaterThan(100);
  }, 30_000);

  it('ROGUEDESCENT-T69 the boss starts as before', () => {
    const s = createGameState();
    s.run.depth = 3;
    regenerate(s, 777);
    const r = s.rooms[s.bossRoom].rect;
    const mid = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    let best = { x: r.x + 0.5, y: r.y + 0.5 };
    for (let ty = r.y; ty < r.y + r.h; ty++) {
      for (let tx = r.x; tx < r.x + r.w; tx++) {
        if (s.room.corridor?.[ty * s.room.tilesX + tx]) continue;
        if (dist({ x: tx + 0.5, y: ty + 0.5 }, mid) < dist(best, mid)) best = { x: tx + 0.5, y: ty + 0.5 };
      }
    }
    s.player.x = s.player.prevX = best.x;
    s.player.y = s.player.prevY = best.y;
    update(s, createIntent(), SIM_DT);
    expect(s.activeRoom).toBe(s.bossRoom);
    expect(live(s).length).toBe(1);
    const boss = live(s)[0];
    expect(boss.type).toBe('boss');
    expect(dist(boss, mid)).toBeLessThanOrEqual(SLACK);
    expect(boss.phase).not.toBe('recover');
  });
});

describe('room kinds — leaving a fight is no kill', () => {
  /** The hero steps out before the last door shuts: one door is open, the hero stands outside. */
  function slipOut(s: GameState, room: number): void {
    const door = s.rooms[room].doorCells[0];
    s.room.solid[door.ty * s.room.tilesX + door.tx] = false;
    s.player.x = s.player.prevX = s.spawn.x;
    s.player.y = s.player.prevY = s.spawn.y;
    update(s, createIntent(), SIM_DT);
  }
  /** The hero steps onto the body floor of the room again. */
  function stepIn(s: GameState, room: number): void {
    const r = s.rooms[room].rect;
    for (let ty = r.y; ty < r.y + r.h && s.activeRoom < 0; ty++) {
      for (let tx = r.x; tx < r.x + r.w && s.activeRoom < 0; tx++) {
        if (s.room.corridor?.[ty * s.room.tilesX + tx]) continue;
        s.player.x = s.player.prevX = tx + 0.5;
        s.player.y = s.player.prevY = ty + 0.5;
        update(s, createIntent(), SIM_DT);
      }
    }
  }
  const powers = (s: GameState) => s.pickups.filter((p) => p.active).length;
  const drops = (s: GameState) => Object.values(s.dropCounts).reduce((a, b) => a + b, 0);

  it('ROGUEDESCENT-T72 leaving a champion brings no power', () => {
    const { s, room } = enter('champion', 1);
    const [kills, active, dropped] = [s.run.kills, powers(s), drops(s)];
    slipOut(s, room);
    expect(s.rooms[room].phase).toBe('idle');
    expect(live(s).length).toBe(0);
    expect(s.run.kills).toBe(kills);
    expect(powers(s)).toBe(active);
    expect(drops(s)).toBe(dropped);
    expect(s.pickups.some((p) => p.active && p.pairId >= 0)).toBe(false);
    // The champion still waits.
    expect(s.rooms[room].spawns.some((q) => q.champion)).toBe(true);
  });

  it('ROGUEDESCENT-T72 leaving the boss brings no power', () => {
    const s = createGameState();
    s.run.depth = 1;
    regenerate(s, 777);
    stepIn(s, s.bossRoom);
    expect(s.activeRoom).toBe(s.bossRoom);
    expect(live(s).some((e) => e.type === 'boss')).toBe(true);
    const [kills, active, dropped, armed] = [s.run.kills, powers(s), drops(s), s.stairs.armed];
    slipOut(s, s.bossRoom);
    expect(s.rooms[s.bossRoom].phase).toBe('idle');
    expect(s.run.kills).toBe(kills);
    expect(powers(s)).toBe(active);
    expect(drops(s)).toBe(dropped);
    expect(s.pickups.some((p) => p.active && p.pairId >= 0)).toBe(false);
    expect(s.bossDefeated).toBe(false);
    expect(s.stairs.armed).toBe(armed);
  });

  it('ROGUEDESCENT-T72 going in and out adds no kill and no drop', () => {
    const { s, room } = enter('champion', 1);
    const [kills, active, dropped] = [s.run.kills, powers(s), drops(s)];
    for (let k = 0; k < 20; k++) {
      slipOut(s, room);
      expect(s.activeRoom).toBe(-1);
      stepIn(s, room);
      expect(s.activeRoom).toBe(room);
    }
    expect(s.run.kills).toBe(kills);
    expect(powers(s)).toBe(active);
    expect(drops(s)).toBe(dropped);
  });

  it('ROGUEDESCENT-T72 a slain champion still counts and pays', () => {
    const { s, room } = enter('champion', 1);
    const kills = s.run.kills;
    const champs = live(s).filter((e) => e.champion);
    Object.assign(champs[0], { health: 0.01, burnTimer: 1, burnDps: 100 });
    update(s, createIntent(), SIM_DT);
    expect(s.run.kills).toBe(kills + 1);
    const picks = s.pickups.filter((p) => p.active && p.pairId >= 0);
    expect(picks.length).toBe(2);
    expect(picks.every((p) => p.room === room)).toBe(true);
  });

  it('ROGUEDESCENT-T72 a room that was left can be entered again', () => {
    const { s, room } = enter('champion', 1);
    const before = live(s).length;
    slipOut(s, room);
    expect(s.activeRoom).toBe(-1);
    const door = s.rooms[room].doorCells[0];
    expect(s.room.solid[door.ty * s.room.tilesX + door.tx]).toBe(false);
    stepIn(s, room);
    expect(s.activeRoom).toBe(room);
    expect(s.rooms[room].phase).toBe('active');
    expect(live(s).length).toBe(before);
    expect(live(s).some((e) => e.champion)).toBe(true);
  });
});
