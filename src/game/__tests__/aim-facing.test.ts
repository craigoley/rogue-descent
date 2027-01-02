/**
 * Explicit aim overrides the last step. With aim idle, the sword follows the
 * last step if it can hit there and can turn to a nearby enemy otherwise.
 * The bow can turn toward an enemy in front. The dash follows the last step.
 * The input-layer half (aim actually returning to idle on touch) is pinned in
 * src/input/__tests__/controls-aim-idle.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { createGameState, update, type GameState } from '../GameState';
import { aimDirection } from '../Combat';
import { createIntent, isoRotate } from '../Input';
import { spawnEnemy } from '../Enemy';
import { AIM, ENEMY_TYPES, MELEE, MELEE_LEVELS, RANGED, RANGED_LEVELS, SIM_DT, TUNING } from '../../utils/constants';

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

describe('movement -> facing -> ranged', () => {
  function stepRight(s: GameState): void {
    update(s, { ...createIntent(), moveX: 1, moveY: 1 }, DT);
    update(s, createIntent(), DT);
  }

  it('ROGUEDESCENT-T65 a bolt without an aim flies at the enemy in front', () => {
    for (const angle of [-Math.PI / 8, Math.PI / 8]) {
      const s = arena();
      const p = s.player;
      stepRight(s);
      spawnEnemy(s.enemies, p.x + 3.5 * Math.cos(angle), p.y + 3.5 * Math.sin(angle));
      const enemy = s.enemies.find((e) => e.active)!;
      const hp = enemy.health;

      update(s, { ...createIntent(), ranged: true }, DT);
      const shot = s.projectiles.find((projectile) => projectile.active)!;
      expect(shot.vx).toBeCloseTo(RANGED.speed * Math.cos(angle));
      expect(shot.vy).toBeCloseTo(RANGED.speed * Math.sin(angle));
      expect(p.shotX).toBeCloseTo(Math.cos(angle));
      expect(p.shotY).toBeCloseTo(Math.sin(angle));
      expect(p.facingX).toBeCloseTo(1);
      expect(p.facingY).toBeCloseTo(0);

      const idle = createIntent();
      for (let i = 0; i < Math.ceil(RANGED.lifetime / DT) && shot.active; i++) update(s, idle, DT);
      expect(enemy.health).toBe(hp - TUNING.rangedDamage);
    }
  });

  it('ROGUEDESCENT-T65 the last step chooses between two enemies', () => {
    for (const [x, y] of [[2, 1], [2, -0.5]]) {
      const s = arena();
      const p = s.player;
      stepRight(s);
      // The far enemy is less off-axis in the first case. In the second case
      // the angles tie, so the nearer enemy on the other side wins.
      spawnEnemy(s.enemies, p.x + 4, p.y + 1);
      spawnEnemy(s.enemies, p.x + x, p.y + y);
      p.rangedLevel = 1;

      update(s, { ...createIntent(), ranged: true }, DT);

      const angle = y > 0 ? Math.atan2(1, 4) : Math.atan2(y, x);
      const shots = s.projectiles.filter((projectile) => projectile.active);
      const halfSpread = RANGED_LEVELS.stepAngle / 2;
      expect(shots.map((shot) => Math.atan2(shot.vy, shot.vx))).toEqual([
        expect.closeTo(angle - halfSpread), expect.closeTo(angle + halfSpread),
      ]);
    }
  });

  it('includes targets whose edge is in range and skips targets beyond it', () => {
    const s = arena();
    const p = s.player;
    stepRight(s);
    const range = RANGED.speed * RANGED.lifetime;
    const radius = ENEMY_TYPES.chaser.radius;
    spawnEnemy(s.enemies, p.x + range + 2 * radius, p.y);
    const angle = AIM.boltTurn - 0.01;
    const distance = range + radius / 2;
    spawnEnemy(s.enemies, p.x + distance * Math.cos(angle), p.y + distance * Math.sin(angle));

    update(s, { ...createIntent(), ranged: true }, DT);
    expect(p.shotX).toBeCloseTo(Math.cos(angle));
    expect(p.shotY).toBeCloseTo(Math.sin(angle));
  });

  it('keeps the last step with targets outside the turn or on the hero', () => {
    const s = arena();
    const p = s.player;
    stepRight(s);
    const angle = AIM.boltTurn + 0.01;
    spawnEnemy(s.enemies, p.x + 3 * Math.cos(angle), p.y + 3 * Math.sin(angle));
    spawnEnemy(s.enemies, p.x, p.y);

    update(s, { ...createIntent(), ranged: true }, DT);
    expect(p.shotX).toBeCloseTo(1);
    expect(p.shotY).toBeCloseTo(0);
  });

  it('ROGUEDESCENT-T65 a bolt with an aim stays where the player aims', () => {
    const s = arena();
    const p = s.player;
    stepRight(s);
    spawnEnemy(s.enemies, p.x + 3.5, p.y + 1.4);
    const enemy = s.enemies.find((e) => e.active)!;
    const hp = enemy.health;

    update(s, { ...createIntent(), ranged: true, aimX: 1, aimY: 1 }, DT);
    const shot = s.projectiles.find((projectile) => projectile.active)!;
    expect(shot.vx).toBeCloseTo(RANGED.speed);
    expect(shot.vy).toBeCloseTo(0);
    const idle = createIntent();
    for (let i = 0; i < Math.ceil(RANGED.lifetime / DT) && shot.active; i++) update(s, idle, DT);
    expect(enemy.health).toBe(hp);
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
