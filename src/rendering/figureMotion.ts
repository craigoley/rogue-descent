// How a figure moves: pure functions from game state to joint angles. No three.js
// here, so it is testable. All angles are radians; an arm or leg at 0 hangs
// straight down, and a positive angle swings it forward and then up.

import { FIGURE, type EnemyType } from '../utils/constants';
import { aimDirection } from '../game/Combat';
import type { EnemyPhase } from '../game/Enemy';
import type { InputIntent } from '../game/Input';
import type { PlayerState } from '../game/Player';
import { lerp, type Vec2 } from '../utils/math';

/** Keep the figure turned along the resolved attack through its recovery when aim is idle. */
export function heroFacing(player: PlayerState, intent: InputIntent, out: Vec2): Vec2 {
  if (intent.aimX === 0 && intent.aimY === 0) {
    if (player.meleeCdTimer > 0) {
      out.x = player.swingX;
      out.y = player.swingY;
      return out;
    }
    if (player.rangedCdTimer > 0) {
      out.x = player.shotX;
      out.y = player.shotY;
      return out;
    }
  }
  return aimDirection(player, intent, out);
}

export interface Pose {
  armL: number;
  armR: number;
  /** Lean of the upper body: positive is forward. */
  lean: number;
}

/** Arms and lean at rest, at the top of the wind-up, and at the blow. */
export interface AttackPose {
  rest: Pose;
  windUp: Pose;
  hit: Pose;
}

const easeOut = (t: number): number => 1 - (1 - t) * (1 - t);
const smooth = (t: number): number => t * t * (3 - 2 * t);
const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);

function mix(out: Pose, a: Pose, b: Pose, t: number): Pose {
  out.armL = lerp(a.armL, b.armL, t);
  out.armR = lerp(a.armR, b.armR, t);
  out.lean = lerp(a.lean, b.lean, t);
  return out;
}

/** The pose for an attack phase; `t` runs 0 to 1 across the phase. Each phase
 *  begins where the one before it ended, so a figure never jumps. */
export function attackPose(out: Pose, poses: AttackPose, phase: EnemyPhase, t: number): Pose {
  const k = clamp01(t);
  if (phase === 'telegraph') return mix(out, poses.rest, poses.windUp, easeOut(k));
  if (phase === 'strike') return mix(out, poses.windUp, poses.hit, easeOut(k));
  if (phase === 'recover') return mix(out, poses.hit, poses.rest, smooth(k));
  return mix(out, poses.rest, poses.rest, 0);
}

export const posesFor = (type: EnemyType): AttackPose => FIGURE.poses[type];

/** Walking state of one figure. */
export interface Gait {
  /** Where the figure was at the last frame. */
  x: number;
  y: number;
  /** Position in the step cycle, radians. */
  step: number;
  /** How much the figure is walking, 0 to 1, eased. */
  amount: number;
  /** Direction of travel relative to the facing, within a quarter turn. */
  turn: number;
  /** The feet go backward while the figure backs away. */
  forward: 1 | -1;
}

export const newGait = (): Gait => ({ x: 0, y: 0, step: 0, amount: 0, turn: 0, forward: 1 });

/** Put a gait at a place without taking a step (a new figure in this slot). */
export function resetGait(g: Gait, x: number, y: number): void {
  g.x = x;
  g.y = y;
  g.amount = 0;
}

/** Advance the steps by the distance moved since the last frame, so the feet keep
 *  time with the ground at any speed. `facing` is the figure's rotation.y. */
export function advanceGait(g: Gait, x: number, y: number, facing: number, dt: number): void {
  const dx = x - g.x;
  const dy = y - g.y;
  g.x = x;
  g.y = y;
  const dist = Math.hypot(dx, dy);
  // A jump (a new floor, a new run) is not a step.
  if (dist > FIGURE.gait.maxStep || dt <= 0) {
    g.amount = 0;
    return;
  }
  const target = Math.min(1, dist / dt / FIGURE.gait.fullSpeed);
  g.amount += (target - g.amount) * (1 - Math.exp(-FIGURE.gait.ease * dt));
  if (dist <= FIGURE.gait.minStep) return;
  // Travel direction seen from the figure, folded so the hips never turn past a
  // quarter: beyond that the figure walks backward instead.
  let turn = Math.atan2(-dy, dx) - facing;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  g.forward = Math.abs(turn) > Math.PI / 2 ? -1 : 1;
  if (g.forward < 0) turn -= Math.sign(turn) * Math.PI;
  g.turn += (turn - g.turn) * (1 - Math.exp(-FIGURE.gait.ease * dt));
  g.step = (g.step + g.forward * dist * FIGURE.gait.radiansPerUnit) % (Math.PI * 2);
}

/** Swing of the left leg; the right leg gets the opposite. */
export const legSwing = (g: Gait): number => Math.sin(g.step) * g.amount * FIGURE.gait.legSwing;

/** Up and down of the body: two small rises per step cycle. */
export const walkBob = (g: Gait): number => Math.abs(Math.cos(g.step)) * g.amount * FIGURE.gait.bob;
