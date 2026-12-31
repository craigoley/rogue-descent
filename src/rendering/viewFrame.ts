import type { Enemy } from '../game/Enemy';
import { CAMERA, TUNING } from '../utils/constants';
import { clamp } from '../utils/math';

export function viewBox(width: number, height: number) {
  const aspect = width / height;
  const halfHeight = Math.max(CAMERA.viewSize, CAMERA.minHalfWidth / aspect);
  const halfWidth = halfHeight * aspect;
  const bias = (height > width ? CAMERA.uprightFrameBiasY : CAMERA.frameBiasY) * halfHeight;
  return { left: -halfWidth, right: halfWidth, top: halfHeight + bias, bottom: -halfHeight + bias };
}

export function followDeadZone(width: number, height: number): number {
  return height > width ? Math.min(TUNING.deadZone, CAMERA.uprightDeadZone) : TUNING.deadZone;
}

/** Midpoint of the screen-horizontal span covered by the hero and active enemies. */
export function fightLean(
  heroX: number,
  heroY: number,
  enemies: readonly Pick<Enemy, 'active' | 'x' | 'y'>[],
): number {
  let left = 0;
  let right = 0;
  for (let i = 0; i < enemies.length; i++) {
    const enemy = enemies[i];
    if (!enemy.active) continue;
    const offset = ((enemy.x - heroX) - (enemy.y - heroY)) * Math.SQRT1_2;
    left = Math.min(left, offset);
    right = Math.max(right, offset);
  }
  return clamp((left + right) / 2, -CAMERA.fightLean, CAMERA.fightLean);
}
