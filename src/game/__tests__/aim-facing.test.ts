/**
 * Explicit aim overrides the last step. With aim idle, the sword follows the
 * last step if it can hit there and can turn to a nearby enemy otherwise.
 * The dash and the unaimed bow still follow the last step.
 * The input-layer half (aim actually returning to idle on touch) is pinned in
 * src/input/__tests__/controls-aim-idle.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { createGameState, update, type GameState } from '../GameState';
import { aimDirection } from '../Combat';
import { createIntent, isoRotate } from '../Input';
import { spawnEnemy } from '../Enemy';
import { MELEE, MELEE_LEVELS, RANGED, SIM_DT, TUNING } from '../../utils/constants';

const DT = SIM_DT;

/** Fresh state with the enemy pool emptied (combat tests own their spawns). */
function arena(): GameState {
  const s = createGameState();
  for (const e of s.enemies) e.active = false;
  return s;
}

describe('aimDirection — the two facing branches', () => {
  it('AIM IDLE falls back to player.facing', () => {
    const s = arena();
    s.player.facingX = 0.6;
    s.player.facingY = 0.8; // already unit
    const out = aimDirection(s.player, createIntent(), { x: 0, y: 0 });
    expect(out.x).toBeCloseTo(0.6, 9);
    expect(out.y).toBeCloseTo(0.8, 9);
  });

  it('AIM ACTIVE overrides facing with the (iso-rotated, normalised) aim', () => {
    const s = arena();
    s.player.facingX = 1; // facing +x ...
    s.player.facingY = 0;
    const intent = { ...createIntent(), aimX: -1, aimY: 0 }; // ... but aim points elsewhere
    const out = aimDirection(s.player, intent, { x: 0, y: 0 });
    // Expected = normalised iso-rotation of the aim input (what the sim uses).
    const r = isoRotate(intent.aimX, intent.aimY);
    const len = Math.hypot(r.x, r.y);
    expect(out.x).toBeCloseTo(r.x / len, 9);
    expect(out.y).toBeCloseTo(r.y / len, 9);
    // And it is NOT the facing vector (the override actually happened).
    expect(Math.hypot(out.x - 1, out.y - 0)).toBeGreaterThan(0.1);
  });
});

describe('movement -> facing -> melee (the fallback, end-to-end)', () => {
  it('with aim idle, moving sets facing and melee fires along the move direction', () => {
    const s = arena();
    // One tick of pure movement input (no aim): facing tracks the move dir.
    update(s, { ...createIntent(), moveX: 1, moveY: 0 }, DT);
    const fx = s.player.facingX;
    const fy = s.player.facingY;
    expect(Math.hypot(fx, fy)).toBeCloseTo(1, 6); // facing is a real unit dir

    // Enemy IN the facing direction (in range), and one BEHIND it.
    spawnEnemy(s.enemies, s.player.x + fx * 1.0, s.player.y + fy * 1.0);
    spawnEnemy(s.enemies, s.player.x - fx * 1.0, s.player.y - fy * 1.0);
    const front = s.enemies.find((e) => e.active)!;
    const back = s.enemies.filter((e) => e.active)[1];
    const frontHp = front.health;
    const backHp = back.health;

    // Keep the movement direction because the forward arc already has a target.
    update(s, { ...createIntent(), melee: true }, DT);

    expect(front.health).toBe(frontHp - TUNING.meleeDamage); // hit where we moved
    expect(back.health).toBe(backHp); // the one behind is outside the forward arc
  });

  it('ROGUEDESCENT-T55 a swing without an aim turns to the enemy behind', () => {
    const s = arena();
    const p = s.player;
    spawnEnemy(s.enemies, p.x - 1, p.y);
    const enemy = s.enemies.find((e) => e.active)!;
    const hp = enemy.health;
    const startX = p.x;

    update(s, { ...createIntent(), moveX: 1, moveY: 1 }, DT);
    expect(p.x).toBeGreaterThan(startX);
    update(s, { ...createIntent(), melee: true }, DT);

    expect(enemy.health).toBe(hp - TUNING.meleeDamage);
    expect(p.swingX).toBeCloseTo(-1);
    expect(p.swingY).toBeCloseTo(0);
  });

  it('ROGUEDESCENT-T55 the swing turns to the nearest enemy in reach', () => {
    const s = arena();
    const p = s.player;
    p.meleeLevel = 3;
    update(s, { ...createIntent(), moveX: 1, moveY: 1 }, DT);
    // The bruiser's centre is farther away, but its edge is closer and just
    // inside tier III reach. The last chaser is beyond reach along that swing.
    spawnEnemy(s.enemies, p.x - 2.3, p.y);
    spawnEnemy(s.enemies, p.x, p.y + 2.4, 1, 'bruiser');
    spawnEnemy(s.enemies, p.x, p.y + 2.7);
    const [chaser, bruiser, outOfReach] = s.enemies.filter((e) => e.active);
    const health = [chaser.health, bruiser.health, outOfReach.health];

    update(s, { ...createIntent(), melee: true }, DT);

    expect(p.swingX).toBeCloseTo(0);
    expect(p.swingY).toBeCloseTo(1);
    expect(chaser.health).toBe(health[0]);
    expect(bruiser.health).toBe(health[1] - TUNING.meleeDamage * MELEE_LEVELS.damageMult[3]);
    expect(outOfReach.health).toBe(health[2]);
  });

  it('keeps a target in the wider tier III arc ahead of a nearer enemy behind', () => {
    const s = arena();
    const p = s.player;
    p.meleeLevel = 3;
    update(s, { ...createIntent(), moveX: 1, moveY: 1 }, DT);
    const angle = MELEE.halfArc * (1 + MELEE_LEVELS.arcMult[3]) / 2;
    spawnEnemy(s.enemies, p.x - 1, p.y);
    spawnEnemy(s.enemies, p.x + 2 * Math.cos(angle), p.y + 2 * Math.sin(angle), 1, 'bruiser');
    const [back, front] = s.enemies.filter((e) => e.active);
    const backHp = back.health;
    const frontHp = front.health;

    update(s, { ...createIntent(), melee: true }, DT);

    expect(p.swingX).toBeCloseTo(1);
    expect(p.swingY).toBeCloseTo(0);
    expect(back.health).toBe(backHp);
    expect(front.health).toBe(frontHp - TUNING.meleeDamage * MELEE_LEVELS.damageMult[3]);
  });

  it('ROGUEDESCENT-T55 a swing with an aim stays where the player aims', () => {
    const s = arena();
    const p = s.player;
    spawnEnemy(s.enemies, p.x - 1, p.y);
    const enemy = s.enemies.find((e) => e.active)!;
    const hp = enemy.health;

    update(s, { ...createIntent(), melee: true, aimX: 1, aimY: 1 }, DT);

    expect(p.swingX).toBeCloseTo(1);
    expect(p.swingY).toBeCloseTo(0);
    expect(enemy.health).toBe(hp);
  });

  it('ROGUEDESCENT-T55 the dash and the bow still follow the last step', () => {
    const s = arena();
    const p = s.player;
    update(s, { ...createIntent(), moveX: 1, moveY: 1 }, DT);
    spawnEnemy(s.enemies, p.x - 1, p.y);
    update(s, { ...createIntent(), melee: true }, DT);
    expect(p.swingX).toBeCloseTo(-1);

    while (s.hitstopTimer > 0) update(s, createIntent(), DT);
    update(s, { ...createIntent(), dash: true, ranged: true }, DT);

    expect(p.meleeCdTimer).toBeGreaterThan(0);
    expect(p.dashDirX).toBeCloseTo(1);
    expect(p.dashDirY).toBeCloseTo(0);
    const shot = s.projectiles.find((projectile) => projectile.active)!;
    expect(shot.vx).toBeCloseTo(RANGED.speed);
    expect(shot.vy).toBeCloseTo(0);
  });
});
