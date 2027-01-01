import { bossBlowReach } from '../game/Boss';
import { resolveX, resolveY } from '../game/Collision';
import type { Rect } from '../game/Dungeon';
import type { Enemy } from '../game/Enemy';
import type { GameState } from '../game/GameState';
import { DANGER_MARK, ENEMY_COMMON, ENEMY_TYPES, SIM_DT } from '../utils/constants';
import { clamp } from '../utils/math';

const BRUISER = ENEMY_TYPES.bruiser;
const KNOCKBACK_DECAY = ENEMY_COMMON.knockbackDecay ** SIM_DT;

// One vertex per strike step. Allow for the last subtraction leaving a
// positive floating-point remainder.
export function createThreat() {
  return {
    ax: 0, ay: 0, bx: 0, by: 0, reach: 0,
    path: new Float64Array(2 * (Math.ceil(BRUISER.strike / SIM_DT) + 2)),
    pathLength: 0,
  };
}

type Threat = ReturnType<typeof createThreat>;

/** The current blow and its committed path, written into reused storage. */
export function threatOf(state: GameState, e: Enemy, out: Threat): boolean {
  if (!e.active || (e.phase !== 'telegraph' && e.phase !== 'strike')) return false;

  out.ax = out.bx = e.x;
  out.ay = out.by = e.y;
  out.pathLength = 0;
  if (e.type === 'boss') {
    const boss = state.boss;
    if (!boss || state.enemies[boss.slot] !== e) return false;
    out.reach = bossBlowReach(boss);
    return out.reach > 0;
  }
  if (e.type !== 'bruiser') return false;
  out.reach = BRUISER.attackReach;

  const { room } = state;
  const rect = state.rooms[e.roomIndex]?.rect;
  const ts = room.tileSize;
  const radius = BRUISER.radius;
  const minX = (rect?.x ?? 0) * ts + radius;
  const minY = (rect?.y ?? 0) * ts + radius;
  const maxX = (rect ? rect.x + rect.w : room.tilesX) * ts - radius;
  const maxY = (rect ? rect.y + rect.h : room.tilesY) * ts - radius;
  const maxStep = ENEMY_COMMON.maxStepTiles * ts;
  const vx = e.lungeDirX * BRUISER.lungeSpeed;
  const vy = e.lungeDirY * BRUISER.lungeSpeed;

  let x = e.x, y = e.y;
  let kbX = e.kbVx, kbY = e.kbVy;
  let slow = e.slowTimer, stun = e.stunTimer;
  let windUp = e.phase === 'telegraph' ? e.timer : 0;
  let strike = e.phase === 'strike' ? e.timer : BRUISER.strike;
  // Mirror the fixed-step movement in updateEnemies for this leap. Slow can
  // expire before impact, and collision can bend the path along a wall.
  while (strike > 0) {
    const lunging = stun <= 0 && windUp <= 0;
    slow -= SIM_DT;
    kbX *= KNOCKBACK_DECAY;
    kbY *= KNOCKBACK_DECAY;
    if (lunging) {
      out.path[out.pathLength++] = x;
      out.path[out.pathLength++] = y;
      strike -= SIM_DT;
      if (strike <= 0) break; // Damage is checked before the final move into recovery.
    } else if (stun > 0) {
      stun -= SIM_DT;
    } else {
      windUp -= SIM_DT;
    }
    const speed = lunging ? (slow > 0 ? e.slowFactor : 1) : 0;
    const dx = clamp((vx * speed + kbX) * SIM_DT, -maxStep, maxStep);
    const dy = clamp((vy * speed + kbY) * SIM_DT, -maxStep, maxStep);
    x = resolveX(x, y, dx, radius, room);
    y = resolveY(x, y, dy, radius, room);
    x = clamp(x, minX, maxX);
    y = clamp(y, minY, maxY);
  }
  out.bx = x;
  out.by = y;
  return true;
}

const SIDES = DANGER_MARK.points;
const ANGLE = 2 * Math.PI / SIDES;
const NORMAL_X = Float64Array.from({ length: SIDES }, (_, i) => Math.cos(i * ANGLE));
const NORMAL_Y = Float64Array.from({ length: SIDES }, (_, i) => Math.sin(i * ANGLE));
const INV_SIN = 1 / Math.sin(ANGLE);
// Clipping a convex outline against four sides adds at most four vertices.
export const DANGER_OUTLINE_CAPACITY = SIDES + 4;

export function createDangerOutline() {
  return {
    points: new Float64Array(DANGER_OUTLINE_CAPACITY * 2),
    scratch: new Float64Array(DANGER_OUTLINE_CAPACITY * 2),
  };
}

/** Clip to one half-plane, adding intersections wherever an edge crosses it. */
function clip(
  input: Float64Array, length: number, output: Float64Array,
  axis: 0 | 1, bound: number, sign: number,
): number {
  let written = 0;
  let start = length - 2;
  for (let end = 0; end < length; end += 2) {
    const a = input[start + axis];
    const b = input[end + axis];
    const aInside = sign * (a - bound) >= 0;
    const bInside = sign * (b - bound) >= 0;
    if (aInside !== bInside) {
      const other = 1 - axis;
      const t = (bound - a) / (b - a);
      output[written + axis] = bound;
      output[written + other] = input[start + other] + (input[end + other] - input[start + other]) * t;
      written += 2;
    }
    if (bInside) {
      output[written++] = input[end];
      output[written++] = input[end + 1];
    }
    start = end;
  }
  return written;
}

function support(threat: Threat, reach: number, side: number): number {
  const nx = NORMAL_X[side], ny = NORMAL_Y[side];
  let edge = Math.max(threat.ax * nx + threat.ay * ny, threat.bx * nx + threat.by * ny);
  for (let i = 0; i < threat.pathLength; i += 2) {
    edge = Math.max(edge, threat.path[i] * nx + threat.path[i + 1] * ny);
  }
  return edge + reach;
}

/** Outline the swept reach and clip it to the room's world-space rectangle.
 *  Adjacent tangent lines enclose each arc, so tessellation never cuts into
 *  the hit radius. This is a circle for a boss and a capsule for a clean leap. */
export function dangerOutline(out: ReturnType<typeof createDangerOutline>, threat: Threat, reach: number, rect: Rect): number {
  const { points, scratch } = out;
  let a = SIDES - 1;
  let edgeA = support(threat, reach, a);
  for (let b = 0; b < SIDES; b++) {
    const edgeB = support(threat, reach, b);
    points[2 * b] = (edgeA * NORMAL_Y[b] - edgeB * NORMAL_Y[a]) * INV_SIN;
    points[2 * b + 1] = (edgeB * NORMAL_X[a] - edgeA * NORMAL_X[b]) * INV_SIN;
    a = b;
    edgeA = edgeB;
  }
  let length = clip(points, 2 * SIDES, scratch, 0, rect.x, 1);
  length = clip(scratch, length, points, 0, rect.x + rect.w, -1);
  length = clip(points, length, scratch, 1, rect.y, 1);
  return clip(scratch, length, points, 1, rect.y + rect.h, -1) / 2;
}
