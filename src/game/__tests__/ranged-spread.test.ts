import { describe, expect, it } from 'vitest';
import { ENEMY_TYPES, RANGED, RANGED_LEVELS } from '../../utils/constants';
import { createProjectilePool, fireProjectile } from '../Projectile';

describe('RANGED levels — a shot hits what it is aimed at', () => {
  /** Shots that would touch an enemy standing `dist` away, dead on the aim. */
  const hits = (level: number, dist: number): number => {
    const pool = createProjectilePool();
    fireProjectile(pool, 0, 0, 1, 0, level);
    const reach = RANGED.radius + ENEMY_TYPES.ranged.radius;
    return pool.filter((p) => p.active && Math.abs(dist * (p.vy / RANGED.speed)) <= reach).length;
  };

  it('every level hits a target across the room, and the first level is never worse than none', () => {
    for (const dist of [2, 5, 8]) {
      for (let level = 1; level < RANGED_LEVELS.shots.length; level++) {
        expect(hits(level, dist)).toBeGreaterThanOrEqual(1);
      }
      expect(hits(1, dist)).toBeGreaterThanOrEqual(hits(0, dist));
    }
  });

  it('the fan is symmetric about the aim', () => {
    const pool = createProjectilePool();
    fireProjectile(pool, 0, 0, 1, 0, 3);
    const sum = pool.filter((p) => p.active).reduce((a, p) => a + p.vy, 0);
    expect(sum).toBeCloseTo(0, 9);
  });
});
