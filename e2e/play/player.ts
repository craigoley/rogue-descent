import { generateDungeon, type Floor, type Rect } from '../../src/game/Dungeon';
import type { EnemyPhase } from '../../src/game/Enemy';
import type { RoomPhase } from '../../src/game/Encounter';
import type { PickupKind } from '../../src/game/Pickup';
import { DESCENT, ENEMY_PROJ, ENEMY_TYPES, MELEE, PLAYER, PLAYER_COMBAT, TUNING, type EnemyType } from '../../src/utils/constants';

// Decides what a player does next, from what the page shows. It knows the walls from the seed, as a person sees them on
// the screen, and nothing that is still to come. Pure, so it can also play the game's rules without a browser.

interface Point {
  x: number;
  y: number;
}
export interface Seen {
  seed: number;
  depth: number;
  activeRoom: number;
  runOver: boolean;
  player: Point & { health: number };
  enemies: (Point & { type: EnemyType; phase: EnemyPhase; health: number })[];
  shots: (Point & { vx: number; vy: number })[];
  pickups: (Point & { kind: PickupKind })[];
  chests: Point[];
  rooms: RoomPhase[];
  stairs: Point | null;
  /** The side on which the boss can be hurt, and how long its shield stays down. */
  boss: { weakSide: number; shieldDown: boolean } | null;
}
/** Directions on the floor, not on the screen. */
export interface Wish {
  move: Point;
  aim: Point | null;
  fire: boolean;
  melee: boolean;
  dash: boolean;
}

/** Rooms with enemies that the player clears on each floor before it goes to the boss. */
const ROOMS_BEFORE_BOSS = 3;
/** How far ahead a step is judged, in seconds. */
const LOOK_AHEAD_S = 0.3;
const SHOT_LOOK_AHEAD_S = 0.7;
/** One step on the way somewhere, in tiles. */
const STRIDE = 0.3;
const KEEP_AWAY = 3.6;
const FIRE_RANGE = 9;
const DIRECTIONS: Point[] = Array.from({ length: 8 }, (_, i) => ({ x: Math.cos((i * Math.PI) / 4), y: Math.sin((i * Math.PI) / 4) }));
const STAY: Point = { x: 0, y: 0 };

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const towards = (from: Point, to: Point): Point => {
  const d = distance(from, to) || 1;
  return { x: (to.x - from.x) / d, y: (to.y - from.y) / d };
};
/** How close an enemy can hurt the player. */
function reachOf(type: EnemyType): number {
  const kind = ENEMY_TYPES[type];
  const lunge = 'lungeSpeed' in kind ? kind.lungeSpeed * kind.strike : 0;
  return ('attackReach' in kind ? kind.attackReach : 0) + (type === 'boss' ? kind.radius : lunge);
}

export class Player {
  private floor: Floor | null = null;
  /** The room it is on its way to. */
  private room = -1;

  decide(seen: Seen): Wish {
    if (this.floor?.seed !== seen.seed) {
      this.floor = generateDungeon(seen.seed);
      this.room = -1;
    }
    const floor = this.floor;
    return seen.activeRoom >= 0 && seen.enemies.length > 0 ? fight(floor, seen) : this.walk(floor, seen);
  }

  private walk(floor: Floor, seen: Seen): Wish {
    const goal = nextGoal(floor, seen, this.room);
    this.room = goal ? roomAt(floor, goal) : -1;
    // The stairs want a player who stands on them, and one who walks on to their middle overshoots it and steps off again
    const onStairs = goal !== null && goal === seen.stairs && distance(goal, seen.player) <= DESCENT.contactRadius;
    const move = goal && !onStairs ? stepTowards(floor, seen.player, goal) : STAY;
    return { move, aim: move === STAY ? null : move, fire: false, melee: false, dash: false };
  }
}

function open(floor: Floor, tx: number, ty: number): boolean {
  const { tilesX, tilesY, solid } = floor.room;
  return tx >= 0 && ty >= 0 && tx < tilesX && ty < tilesY && !solid[ty * tilesX + tx];
}
const middle = (tx: number, ty: number): Point => ({ x: tx + 0.5, y: ty + 0.5 });

function nextGoal(floor: Floor, seen: Seen, lastRoom: number): Point | null {
  const here = seen.player;
  const nearest = (points: Point[]) => points.reduce<Point | null>((best, p) => (!best || distance(p, here) < distance(best, here) ? p : best), null);
  const pickups = seen.pickups.filter((p) => p.kind !== 'health' || here.health < PLAYER_COMBAT.maxHealth);
  if (pickups.length > 0) return nearest(pickups);
  const reachable = seen.chests.filter((chest) => seen.rooms[roomAt(floor, chest)] === 'cleared');
  if (reachable.length > 0) return nearest(reachable);
  if (seen.stairs) return seen.stairs;
  const cleared = seen.rooms.filter((phase) => phase === 'cleared').length - 1; // the first room is always clear
  const steps = stepsFrom(floor, here);
  let goal: Point | null = null;
  let fewest = Infinity;
  floor.rooms.forEach((rect, i) => {
    // Once on the way to a room it stays with it: two that are equally far would send it to and fro
    if (lastRoom >= 0 && seen.rooms[lastRoom] === 'idle' && i !== lastRoom) return;
    if (seen.rooms[i] !== 'idle' || (i === floor.bossRoom) !== (cleared >= Math.min(ROOMS_BEFORE_BOSS, floor.rooms.length - 2))) return;
    // A room only wakes up away from the corridor that runs through it
    for (let ty = rect.y; ty < rect.y + rect.h; ty++) {
      for (let tx = rect.x; tx < rect.x + rect.w; tx++) {
        const at = ty * floor.room.tilesX + tx;
        if (floor.room.corridor?.[at] || steps[at] < 0 || steps[at] >= fewest) continue;
        fewest = steps[at];
        goal = middle(tx, ty);
      }
    }
  });
  return goal;
}

const roomAt = (floor: Floor, p: Point) => floor.rooms.findIndex((r) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h);

/** Steps from a point to every tile, or -1. */
function stepsFrom(floor: Floor, from: Point): Int32Array {
  const { tilesX, tilesY } = floor.room;
  const steps = new Int32Array(tilesX * tilesY).fill(-1);
  const queue = [Math.floor(from.y) * tilesX + Math.floor(from.x)];
  steps[queue[0]] = 0;
  for (const at of queue) {
    const tx = at % tilesX;
    const ty = Math.floor(at / tilesX);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = (ty + dy) * tilesX + tx + dx;
      if (!open(floor, tx + dx, ty + dy) || steps[next] >= 0) continue;
      steps[next] = steps[at] + 1;
      queue.push(next);
    }
  }
  return steps;
}

function stepTowards(floor: Floor, from: Point, target: Point): Point {
  const { tilesX } = floor.room;
  // Things can lie closer to a wall than the player's body can go. It then goes as near as it fits
  const within = (v: number) => Math.min(Math.floor(v) + 1 - PLAYER.radius, Math.max(Math.floor(v) + PLAYER.radius, v));
  const goal = { x: within(target.x), y: within(target.y) };
  const steps = stepsFrom(floor, goal);
  let tx = Math.floor(from.x);
  let ty = Math.floor(from.y);
  // The body doesn't fit through a doorway from the side, so without a clear way it first goes to the middle of its tile
  let to = middle(tx, ty);
  while (steps[ty * tilesX + tx] > 0) {
    const next = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dy]) => open(floor, tx + dx, ty + dy) && steps[(ty + dy) * tilesX + tx + dx] === steps[ty * tilesX + tx] - 1)!;
    tx += next[0];
    ty += next[1];
    const ahead = steps[ty * tilesX + tx] === 0 ? goal : middle(tx, ty);
    if (!clearWay(floor, from, ahead)) break;
    to = ahead;
  }
  if (distance(from, to) < 0.1) return STAY;
  // The keys know eight directions, and the straight one can end at the edge of a doorway
  let move = towards(from, to);
  let least = Infinity;
  for (const way of DIRECTIONS) {
    const there = { x: from.x + way.x * STRIDE, y: from.y + way.y * STRIDE };
    if (distance(there, to) >= least || !clearWay(floor, from, there)) continue;
    least = distance(there, to);
    move = way;
  }
  return move;
}

/** Whether the player's whole body fits along a straight line. A hair less than its size, or a wall that it touches would be in the way. */
function clearWay(floor: Floor, from: Point, to: Point, radius = PLAYER.radius - 1e-6): boolean {
  const parts = Math.ceil(distance(from, to) / 0.1);
  for (let i = 1; i <= parts; i++) {
    const x = from.x + ((to.x - from.x) * i) / parts;
    const y = from.y + ((to.y - from.y) * i) / parts;
    for (const dx of [-radius, radius]) for (const dy of [-radius, radius]) if (!open(floor, Math.floor(x + dx), Math.floor(y + dy))) return false;
  }
  return true;
}

function fight(floor: Floor, seen: Seen): Wish {
  const here = seen.player;
  const room = floor.rooms[seen.activeRoom];
  const target = seen.enemies.reduce((best, e) => (rank(e, here) < rank(best, here) ? e : best));
  const far = distance(target, here);
  const aim = towards(here, target);
  // Where the boss can be hurt from, just out of its reach
  const post = seen.boss && target.type === 'boss' ? bossPost(room, target, seen.boss.weakSide) : null;

  let move = STAY;
  let least = Infinity;
  for (const way of [STAY, ...DIRECTIONS]) {
    const cost = costOf(floor, room, seen, way, target, post);
    if (cost < least) [least, move] = [cost, way];
  }
  const inDanger = seen.enemies.some((e) => (e.phase === 'telegraph' || e.phase === 'strike') && distance(e, here) < reachOf(e.type) + 0.3);
  const canHurt = !post || !seen.boss || seen.boss.shieldDown || weakSideFaces(seen.boss.weakSide, target, here);
  return {
    move,
    aim,
    fire: far < FIRE_RANGE && canHurt,
    melee: canHurt && far < MELEE.range + ENEMY_TYPES[target.type].radius,
    dash: inDanger && move !== STAY,
  };
}

/** What to shoot at first: near ones, and before them the ones that shoot and the ones that fall in a shot. */
const rank = (e: Seen['enemies'][number], here: Point) => distance(e, here) + (e.type === 'boss' ? 3 : 0) - (e.health < 2 * TUNING.rangedDamage ? 1 : 0);

function bossPost(room: Rect, boss: Point, weakSide: number): Point {
  const far = reachOf('boss') * 1.35;
  const x = boss.x + Math.cos(weakSide) * far;
  const y = boss.y + Math.sin(weakSide) * far;
  return { x: Math.min(room.x + room.w - 0.6, Math.max(room.x + 0.6, x)), y: Math.min(room.y + room.h - 0.6, Math.max(room.y + 0.6, y)) };
}

function weakSideFaces(weakSide: number, boss: Point, here: Point): boolean {
  const off = Math.atan2(here.y - boss.y, here.x - boss.x) - weakSide;
  return Math.cos(off) > Math.cos(Math.PI / 3);
}

function costOf(floor: Floor, room: Rect, seen: Seen, way: Point, target: Seen['enemies'][number], post: Point | null): number {
  const here = seen.player;
  const step = TUNING.maxSpeed * LOOK_AHEAD_S;
  const there = { x: here.x + way.x * step, y: here.y + way.y * step };
  if (way !== STAY && !clearWay(floor, here, there)) return Infinity;
  const edge = Math.min(there.x - room.x, room.x + room.w - there.x, there.y - room.y, room.y + room.h - there.y);
  if (edge < 0) return Infinity; // the doors are shut, and leaving wakes the room again
  let cost = way === STAY ? 0.3 : 0;
  if (edge < 1.5) cost += (1.5 - edge) * 2;
  for (const enemy of seen.enemies) {
    if (enemy.type === 'ranged') continue;
    const attacks = enemy.phase === 'telegraph' || enemy.phase === 'strike';
    const keep = attacks || enemy.type === 'boss' ? reachOf(enemy.type) + 0.6 : KEEP_AWAY;
    const gap = Math.min(distance(there, enemy), distance({ x: here.x + (way.x * step) / 2, y: here.y + (way.y * step) / 2 }, enemy) + 0.3);
    if (gap < keep) cost += (keep - gap) * (attacks ? 12 : 4);
  }
  for (const shot of seen.shots) {
    for (let t = 0.05; t <= SHOT_LOOK_AHEAD_S; t += 0.05) {
      const walked = TUNING.maxSpeed * Math.min(t, LOOK_AHEAD_S);
      const gap = Math.hypot(shot.x + shot.vx * t - here.x - way.x * walked, shot.y + shot.vy * t - here.y - way.y * walked);
      if (gap < PLAYER.radius + ENEMY_PROJ.radius + 0.25) {
        cost += 10;
        break;
      }
    }
  }
  if (post) return cost + distance(there, post) * 2;
  const far = distance(there, target);
  // The first ranged upgrade fires two shots to the left and right of the aim, and from 3 tiles on both miss
  return cost + Math.abs(far - (target.type === 'ranged' ? 2 : 4.5)) * 0.8;
}
