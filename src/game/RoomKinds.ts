/**
 * What makes one room fight differently from the next. PURE: ZERO three/DOM.
 *
 * Every floor deals its rooms a kind from a small deck, seeded on its own stream so
 * the layout, drops, crits and chests of a seed stay what they were:
 *
 *   brawl      the plain fight: the depth's mix in a ring round the middle
 *   ambush     more enemies step out of the corners once the first are nearly dead
 *   nest       a crowd of beetles
 *   crossfire  cultists in the corners, one fighter in the middle
 *   champion   one far stronger enemy; it always leaves a choice of two powers
 */

import { ENCOUNTER, POOL, ROOM, ROOM_KINDS, type EnemyType } from '../utils/constants';
import { createRng, type Rng } from '../utils/rng';
import type { Rect } from './Dungeon';

export type RoomKind = 'brawl' | 'ambush' | 'nest' | 'crossfire' | 'champion';

export interface Spawn {
  x: number;
  y: number;
  type: EnemyType;
  /** The one strong enemy of a champion room. */
  champion?: boolean;
}

/** Room-kind seed: a FOURTH distinct offset (≠ drop, combat and chest). */
const kindSeed = (seed: number, depth: number): number => (seed + 0x27d4eb2f + depth * 0x165667b1) >>> 0;

function shuffle<T>(list: T[], rng: Rng): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

const midDistance = (a: Rect, b: Rect): number =>
  Math.hypot(a.x + a.w / 2 - b.x - b.w / 2, a.y + a.h / 2 - b.y - b.h / 2);

/** The kind of every room on a floor, by room index. */
export function dealRoomKinds(rooms: readonly Rect[], bossRoom: number, depth: number, seed: number): RoomKind[] {
  const rng = createRng(kindSeed(seed, depth));
  const kinds: RoomKind[] = rooms.map(() => 'brawl');
  const free = rooms.map((_, i) => i).filter((i) => i !== 0 && i !== bossRoom);
  // The first fight of a run is a plain one: the room nearest to the start.
  if (depth <= 1 && free.length > 0) {
    let near = 0;
    for (let k = 1; k < free.length; k++) {
      if (midDistance(rooms[free[k]], rooms[0]) < midDistance(rooms[free[near]], rooms[0])) near = k;
    }
    free.splice(near, 1);
  }
  shuffle(free, rng);
  const deck: RoomKind[] = [];
  for (const c of ROOM_KINDS.deck) if (depth >= c.fromDepth) for (let k = 0; k < c.count; k++) deck.push(c.kind);
  for (let k = 0; k < deck.length && k < free.length; k++) kinds[free[k]] = deck[k];
  return kinds;
}

/** The four inner corners of a room, world units. */
export function corners(rect: Rect): { x: number; y: number }[] {
  const ts = ROOM.tileSize;
  const inset = ROOM_KINDS.cornerInset;
  const x0 = rect.x * ts + inset;
  const y0 = rect.y * ts + inset;
  const x1 = (rect.x + rect.w) * ts - inset;
  const y1 = (rect.y + rect.h) * ts - inset;
  return [
    { x: x0, y: y0 },
    { x: x1, y: y1 },
    { x: x1, y: y0 },
    { x: x0, y: y1 },
  ];
}

const centre = (rect: Rect): { x: number; y: number } => ({
  x: (rect.x + rect.w / 2) * ROOM.tileSize,
  y: (rect.y + rect.h / 2) * ROOM.tileSize,
});

/** `types` in a ring round the middle, evenly spread. */
function ring(rect: Rect, types: readonly EnemyType[], radius: number): Spawn[] {
  const c = centre(rect);
  return types.map((type, k) => {
    const a = (k / types.length) * Math.PI * 2;
    return { x: c.x + Math.cos(a) * radius, y: c.y + Math.sin(a) * radius, type };
  });
}

/** `types` dealt round the corners, a second one in a corner stepping inward. */
function inCorners(rect: Rect, types: readonly EnemyType[]): Spawn[] {
  const spots = corners(rect);
  const c = centre(rect);
  return types.map((type, k) => {
    const s = spots[k % spots.length];
    const t = Math.floor(k / spots.length) * ROOM_KINDS.cornerStep;
    return { x: s.x + (c.x - s.x) * t, y: s.y + (c.y - s.y) * t, type };
  });
}

/**
 * The enemies of a room of this kind: those that stand there when it is entered, and
 * the waves that follow. `plain` is the depth's usual mix, which already carries the
 * unlocks and Heat's extra enemies.
 */
export function spawnsForKind(
  kind: RoomKind,
  rect: Rect,
  plain: Spawn[],
  depth: number,
): { first: Spawn[]; later: Spawn[][] } {
  const n = plain.length;
  switch (kind) {
    case 'brawl':
      return { first: plain, later: [] };
    case 'ambush': {
      const wave = (share: number): Spawn[] => {
        const size = Math.min(POOL.enemies - 1, Math.max(ROOM_KINDS.minWave, Math.round(n * share)));
        const light: EnemyType = depth >= ROOM_KINDS.lightFromDepth ? 'swarmer' : 'chaser';
        return inCorners(rect, Array.from({ length: size }, (_, k) => (k % 2 === 0 ? 'chaser' : light)));
      };
      const later = [wave(ROOM_KINDS.secondWave)];
      if (depth >= ROOM_KINDS.thirdWaveFromDepth) later.push(wave(ROOM_KINDS.thirdWave));
      return { first: plain, later };
    }
    case 'nest': {
      const size = Math.min(POOL.enemies, n + ROOM_KINDS.nestExtra);
      return { first: ring(rect, Array.from({ length: size }, () => 'swarmer'), ENCOUNTER.spawnSpread), later: [] };
    }
    case 'crossfire': {
      const shooters = Math.max(ROOM_KINDS.minShooters, Math.min(corners(rect).length, n - 1));
      const c = centre(rect);
      const front: Spawn = { ...c, type: depth >= ENCOUNTER.bruiserMinDepth ? 'bruiser' : 'chaser' };
      return { first: [front, ...inCorners(rect, Array.from({ length: shooters }, () => 'ranged'))], later: [] };
    }
    case 'champion': {
      const type: EnemyType = depth >= ROOM_KINDS.heavyChampionFromDepth ? 'bruiser' : 'chaser';
      const helpers = Math.max(0, n - ROOM_KINDS.championCosts);
      const rest = ring(rect, Array.from({ length: helpers }, () => 'chaser'), ENCOUNTER.spawnSpread);
      return { first: [{ ...centre(rect), type, champion: true }, ...rest], later: [] };
    }
  }
}
