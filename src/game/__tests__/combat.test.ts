import { describe, expect, it } from 'vitest';
import { createGameState, update, startNewRun, type GameState } from '../GameState';
import { createPlayer, updatePlayer, isInvulnerable } from '../Player';
import { createIntent, type InputIntent } from '../Input';
import { buildTestRoom, roomCenter } from '../Room';
import { createEnemyPool, spawnEnemy } from '../Enemy';
import { activeProjectileCount } from '../Projectile';
import { activeParticleCount } from '../Particle';
import { damagePlayer, meleeAttack } from '../Combat';
import { applyPickup } from '../Pickup';
import {
  DASH,
  DROP,
  EARLY_PRESS,
  ENEMY,
  MELEE,
  PLAYER_COMBAT,
  POOL,
  SIM_DT,
  TUNING,
} from '../../utils/constants';

const room = buildTestRoom();
const DT = SIM_DT;
// Screen-space (1,1) maps through the restored 45° iso yaw to a pure world +x
// dash (see Player's input rotation). That keeps the dash on the open centre row
// — a cardinal screen input would map to a world DIAGONAL that clips the corner
// pillars — so the distance/commitment assertions below read in plain world x.
const dashIntent = (): InputIntent => ({ ...createIntent(), moveX: 1, moveY: 1, dash: true });

/**
 * Combat tests run in the controlled, open TEST_ROOM arena — combat mechanics
 * shouldn't depend on a random generated floor. (Production createGameState now
 * builds a BSP dungeon; we override its room here and centre the player.)
 */
function arena(): GameState {
  const s = createGameState();
  s.room = buildTestRoom();
  const c = roomCenter(s.room);
  s.spawn = { x: c.x, y: c.y };
  s.player = createPlayer(c.x, c.y);
  for (const e of s.enemies) e.active = false;
  // Disable the Phase-5 encounter system in the combat arena — combat mechanics
  // are tested in isolation, not against the generated floor's rooms/gating.
  s.rooms = [];
  s.activeRoom = -1;
  return s;
}

describe('Dash', () => {
  it('bursts approximately dashDist in the committed direction', () => {
    const p = createPlayer(7, 7);
    const startX = p.x;
    updatePlayer(p, dashIntent(), DT, room); // trigger dash to +x
    let lastDashX = p.x;
    while (p.dashTimer > 0) {
      const before = p.dashTimer;
      updatePlayer(p, createIntent(), DT, room);
      if (before - DT > 0) lastDashX = p.x; // this step still dashed
    }
    const dist = lastDashX - startX;
    // dash speed = dashDist/duration; window length quantizes to whole steps, so
    // allow ~one step of slack either way.
    const slack = (TUNING.dashDist / DASH.duration) * DT * 1.5;
    expect(Math.abs(dist - TUNING.dashDist)).toBeLessThan(slack);
    expect(dist).toBeGreaterThan(3); // unmistakably a dash, not a normal step
  });

  it('is committed — move input mid-dash does not steer it', () => {
    const p = createPlayer(7, 7);
    updatePlayer(p, dashIntent(), DT, room); // dash +x
    // Try to steer down (+y) mid-dash; should keep going +x with ~no y drift.
    while (p.dashTimer > 0) updatePlayer(p, { ...createIntent(), moveY: 1 }, DT, room);
    expect(Math.abs(p.y - 7)).toBeLessThan(0.05);
    expect(p.x).toBeGreaterThan(9);
  });

  it('respects charges — a second dash before recharge does nothing', () => {
    const p = createPlayer(7, 7);
    updatePlayer(p, dashIntent(), DT, room);
    while (p.dashTimer > 0) updatePlayer(p, createIntent(), DT, room);
    const xAfterFirst = p.x;
    expect(p.dashCharges).toBe(0); // the one charge was spent (still recharging)
    updatePlayer(p, dashIntent(), DT, room); // requested with no charge
    expect(p.dashTimer).toBe(0); // no new dash
    expect(p.x - xAfterFirst).toBeLessThan(0.5); // didn't burst again
  });
});

describe('Dash i-frames', () => {
  it('block damage during the window, then damage lands after it expires', () => {
    const s = arena();
    const p = s.player;
    updatePlayer(p, dashIntent(), DT, room);
    expect(isInvulnerable(p)).toBe(true);

    const hp = p.health;
    damagePlayer(p, 50, s);
    expect(p.health).toBe(hp); // blocked by i-frames

    // Let the dash + i-frames fully expire.
    const steps = Math.ceil(TUNING.dashIframes / DT) + 3;
    for (let i = 0; i < steps; i++) updatePlayer(p, createIntent(), DT, room);
    expect(isInvulnerable(p)).toBe(false);

    const hp2 = p.health;
    damagePlayer(p, 50, s);
    expect(p.health).toBe(hp2 - 50); // now it lands
  });
});

describe('Dash dodge feedback (visibility only — damage logic unchanged)', () => {
  it('a dash i-frame negates the hit AND registers a dodge (tell + whiff sparks)', () => {
    const s = arena();
    const p = s.player;
    const before = p.health;
    const partsBefore = activeParticleCount(s.particles);
    updatePlayer(p, dashIntent(), DT, room); // dash -> i-frames active
    expect(isInvulnerable(p)).toBe(true);

    damagePlayer(p, 50, s);
    expect(p.health).toBe(before); // damage still FULLY negated
    expect(p.dodgeFxTimer).toBeCloseTo(PLAYER_COMBAT.dodgeFx, 9); // dodge tell on
    expect(s.hitstopTimer).toBeGreaterThanOrEqual(PLAYER_COMBAT.dodgeHitstop); // time-dilation
    expect(activeParticleCount(s.particles)).toBeGreaterThan(partsBefore); // whiff burst
  });

  it('post-hit i-frames block silently — no dodge tell when not dashing', () => {
    const s = arena();
    const p = s.player;
    damagePlayer(p, 20, s); // first hit lands, grants post-hit i-frames
    const hp = p.health;
    expect(p.hitInvulnTimer).toBeGreaterThan(0);
    expect(p.iframeTimer).toBe(0); // not a dash

    damagePlayer(p, 20, s); // blocked by post-hit i-frames
    expect(p.health).toBe(hp); // no extra damage
    expect(p.dodgeFxTimer).toBe(0); // but NOT flagged as a dodge
  });
});

describe('Melee', () => {
  it('damages an enemy in range and inside the arc', () => {
    const s = arena();
    for (const e of s.enemies) e.active = false;
    s.player.facingX = 1;
    s.player.facingY = 0;
    spawnEnemy(s.enemies, s.player.x + 1.0, s.player.y); // in front, in range
    const e = s.enemies.find((x) => x.active)!;
    const hp = e.health;
    update(s, { ...createIntent(), melee: true }, DT);
    expect(e.health).toBe(hp - TUNING.meleeDamage);
  });

  it('misses an enemy behind the aim direction (outside the arc)', () => {
    const s = arena();
    for (const e of s.enemies) e.active = false;
    s.player.facingX = 1;
    s.player.facingY = 0;
    spawnEnemy(s.enemies, s.player.x - 1.0, s.player.y); // behind (-x)
    const e = s.enemies.find((x) => x.active)!;
    const hp = e.health;
    update(s, { ...createIntent(), melee: true, aimX: 1, aimY: 1 }, DT);
    expect(e.health).toBe(hp); // not in the forward arc
  });

  it('misses an enemy out of range', () => {
    const s = arena();
    for (const e of s.enemies) e.active = false;
    s.player.facingX = 1;
    s.player.facingY = 0;
    spawnEnemy(s.enemies, s.player.x + 6, s.player.y); // far
    const e = s.enemies.find((x) => x.active)!;
    const hp = e.health;
    update(s, { ...createIntent(), melee: true }, DT);
    expect(e.health).toBe(hp);
  });

  it('KNOCKBACK powerup launches the enemy much harder, same damage', () => {
    // Baseline swing (no powerup): the enemy gets the base shove.
    const base = arena();
    for (const e of base.enemies) e.active = false;
    spawnEnemy(base.enemies, base.player.x + 1.0, base.player.y); // dead ahead (+x)
    const eb = base.enemies.find((x) => x.active)!;
    const hpb = eb.health;
    meleeAttack(base, 1, 0); // direct call isolates the impulse (no enemy update)
    expect(eb.kbVx).toBeCloseTo(MELEE.knockback, 5); // base shove along +x
    expect(eb.health).toBe(hpb - TUNING.meleeDamage);

    // Powered swing: same hit, far stronger shove, identical damage.
    const buf = arena();
    for (const e of buf.enemies) e.active = false;
    buf.player.knockbackLevel = 1; // tier I = the old powerup force (DROP.meleeKnockback)
    spawnEnemy(buf.enemies, buf.player.x + 1.0, buf.player.y);
    const ep = buf.enemies.find((x) => x.active)!;
    const hpp = ep.health;
    meleeAttack(buf, 1, 0);
    expect(ep.kbVx).toBeCloseTo(DROP.meleeKnockback, 5); // launched
    expect(ep.kbVx).toBeGreaterThan(eb.kbVx); // strictly harder than base
    expect(ep.health).toBe(hpp - TUNING.meleeDamage); // damage UNCHANGED
  });
});

describe('Early presses', () => {
  const meleeReadyStep = Math.ceil(MELEE.cooldown / DT);
  // The base recharge crosses zero one step after its nominal whole-step duration.
  const dashReadyStep = Math.floor(TUNING.dashRecharge / DT) + 1;
  const holdSteps = Math.floor(EARLY_PRESS.holdSec / DT);

  function idle(s: GameState, steps: number): void {
    const intent = createIntent();
    for (let step = 0; step < steps; step++) update(s, intent, DT);
  }

  it('ROGUEDESCENT-T54 a held sword button swings again and again', () => {
    const s = arena();
    const p = s.player;
    const intent = { ...createIntent(), melee: true, meleeHeld: true, aimX: -1, aimY: -1 };
    const swings: number[] = [];
    function stepSwing(step: number): void {
      const cooldown = p.meleeCdTimer;
      update(s, intent, DT);
      if (p.meleeCdTimer > cooldown) swings.push(step);
    }

    const turnStep = 2 * meleeReadyStep;
    for (let step = 0; step < turnStep; step++) stepSwing(step);
    expect(intent.melee).toBe(false);

    spawnEnemy(s.enemies, p.x - MELEE.range, p.y);
    spawnEnemy(s.enemies, p.x + MELEE.range, p.y);
    const [oldTarget, newTarget] = s.enemies.filter((e) => e.active);
    const oldHealth = oldTarget.health;
    const newHealth = newTarget.health;
    intent.aimX = 1;
    intent.aimY = 1;
    stepSwing(turnStep);
    expect(oldTarget.health).toBe(oldHealth);
    expect(newTarget.health).toBe(newHealth - TUNING.meleeDamage);

    intent.meleeHeld = false;
    for (let step = turnStep + 1; step <= turnStep + 2 * meleeReadyStep; step++) stepSwing(step);
    expect(p.meleeCdTimer).toBe(0);
    expect(swings).toEqual([0, meleeReadyStep, turnStep]);
  });

  it('ROGUEDESCENT-T46 an early press swings as soon as the sword is ready', () => {
    const s = arena();
    const p = s.player;
    update(s, { ...createIntent(), melee: true }, DT);
    idle(s, meleeReadyStep - 3);

    spawnEnemy(s.enemies, p.x - MELEE.range, p.y);
    spawnEnemy(s.enemies, p.x + MELEE.range, p.y);
    const [oldTarget, newTarget] = s.enemies.filter((e) => e.active);
    const oldHealth = oldTarget.health;
    const newHealth = newTarget.health;
    const intent = { ...createIntent(), melee: true, aimX: -1, aimY: -1 };
    update(s, intent, DT);
    expect(intent.melee).toBe(false);

    intent.aimX = 1;
    intent.aimY = 1;
    update(s, intent, DT);
    expect(p.meleeAnimTimer).toBe(0);
    expect(oldTarget.health).toBe(oldHealth);
    expect(newTarget.health).toBe(newHealth);

    update(s, intent, DT);
    expect(p.meleeAnimTimer).toBe(MELEE.active);
    expect(oldTarget.health).toBe(oldHealth);
    expect(newTarget.health).toBe(newHealth - TUNING.meleeDamage);
  });

  it('ROGUEDESCENT-T46 an early press dashes as soon as a dash is there', () => {
    const s = arena();
    const p = s.player;
    update(s, dashIntent(), DT);
    idle(s, dashReadyStep - 3);

    const intent = dashIntent();
    update(s, intent, DT);
    expect(intent.dash).toBe(false);

    intent.moveX = -1;
    intent.moveY = -1;
    update(s, intent, DT);
    expect(p.dashTimer).toBe(0);
    expect(p.dashCharges).toBe(0);

    update(s, intent, DT);
    expect(p.dashTimer).toBe(DASH.duration);
    expect(p.dashCharges).toBe(0);
    expect(p.dashDirX).toBeCloseTo(-1);
    expect(p.dashDirY).toBeCloseTo(0);
    expect(p.x).toBeLessThan(p.prevX);
  });

  it('ROGUEDESCENT-T46 steady taps keep the sword going', () => {
    const s = arena();
    const tapSteps = Math.round(1 / (4 * DT));
    const swings: number[] = [];
    const intent = createIntent();
    for (let step = 0; step <= 8 * tapSteps; step++) {
      intent.melee = step % tapSteps === 0;
      update(s, intent, DT);
      if (s.player.meleeAnimTimer === MELEE.active) swings.push(step);
    }

    // The first five swings run at cooldown. The next tap is outside the buffer
    // when the sword becomes ready, so the following tap starts the sixth swing.
    expect(swings).toEqual([
      0, meleeReadyStep, 2 * meleeReadyStep, 3 * meleeReadyStep, 4 * meleeReadyStep,
      8 * tapSteps,
    ]);
  });

  it('ROGUEDESCENT-T46 a waiting press counts once', () => {
    const s = arena();
    const intent = createIntent();
    const swings: number[] = [];
    const dashes: number[] = [];
    // For each action, a second tap renews a wait that would expire before readiness.
    for (let step = 0; step <= 2 * dashReadyStep; step++) {
      intent.melee = step === 0 || step === meleeReadyStep - holdSteps - 1 || step === meleeReadyStep - 2;
      intent.dash = step === 0 || step === dashReadyStep - holdSteps - 1 || step === dashReadyStep - 2;
      update(s, intent, DT);
      if (s.player.meleeAnimTimer === MELEE.active) swings.push(step);
      if (s.player.dashTimer === DASH.duration) dashes.push(step);
    }
    expect(swings).toEqual([0, meleeReadyStep]);
    expect(dashes).toEqual([0, dashReadyStep]);
    expect(s.player.dashCharges).toBe(DASH.baseCharges);
  });

  it('ROGUEDESCENT-T46 pressing more often makes nothing ready sooner', () => {
    const s = arena();
    const intent = createIntent();
    const swings: number[] = [];
    const dashes: number[] = [];
    for (let step = 0; step <= 2 * dashReadyStep; step++) {
      intent.melee = true;
      intent.dash = true;
      update(s, intent, DT);
      if (s.player.meleeAnimTimer === MELEE.active) swings.push(step);
      if (s.player.dashTimer === DASH.duration) dashes.push(step);
    }
    expect(swings).toEqual(Array.from(
      { length: Math.floor(2 * dashReadyStep / meleeReadyStep) + 1 },
      (_, index) => index * meleeReadyStep,
    ));
    expect(dashes).toEqual([0, dashReadyStep, 2 * dashReadyStep]);
  });

  it('ROGUEDESCENT-T46 a press far too early is forgotten', () => {
    const s = arena();
    update(s, { ...createIntent(), melee: true, dash: true }, DT);
    const earlyStep = Math.ceil(DASH.duration / DT) + 1;
    idle(s, earlyStep - 1);

    const intent = { ...createIntent(), melee: true, dash: true };
    for (let step = earlyStep; step <= dashReadyStep; step++) {
      update(s, intent, DT);
      expect(s.player.meleeAnimTimer).toBe(0);
      expect(s.player.dashTimer).toBe(0);
    }
    expect(s.player.meleeCdTimer).toBe(0);
    expect(s.player.dashCharges).toBe(DASH.baseCharges);
  });

  it('ROGUEDESCENT-T46 a double tap spends one dash', () => {
    const s = arena();
    applyPickup(s.player, 'extraCharge');
    const charges = s.player.dashCharges;
    update(s, dashIntent(), DT);
    idle(s, Math.floor(DASH.duration / (2 * DT)));

    const secondPress = dashIntent();
    update(s, secondPress, DT);
    expect(secondPress.dash).toBe(false);
    expect(s.player.dashTimer).toBeGreaterThan(0);
    idle(s, Math.ceil(DASH.duration / DT));
    expect(s.player.dashTimer).toBe(0);
    expect(s.player.dashCharges).toBe(charges - 1);
  });
});

describe('Ranged', () => {
  it('spawns a projectile that travels, damages an enemy, and returns to the pool', () => {
    const s = arena();
    for (const e of s.enemies) e.active = false;
    s.player.facingX = 1;
    s.player.facingY = 0;
    spawnEnemy(s.enemies, s.player.x + 5, s.player.y);
    const e = s.enemies.find((x) => x.active)!;
    const hp = e.health;

    update(s, { ...createIntent(), ranged: true }, DT);
    expect(activeProjectileCount(s.projectiles)).toBe(1);

    let guard = 0;
    while (activeProjectileCount(s.projectiles) > 0 && guard < 1000) {
      update(s, createIntent(), DT);
      guard++;
    }
    expect(e.health).toBeLessThan(hp); // it connected
    expect(activeProjectileCount(s.projectiles)).toBe(0); // back in the pool
  });

  it('without PIERCE, a shot stops at the first enemy (second untouched)', () => {
    const s = arena();
    for (const e of s.enemies) e.active = false;
    s.player.facingX = 1;
    s.player.facingY = 0;
    spawnEnemy(s.enemies, s.player.x + 2, s.player.y); // first in the line
    spawnEnemy(s.enemies, s.player.x + 4, s.player.y); // second, further out
    const [e1, e2] = s.enemies.filter((e) => e.active);
    const hp1 = e1.health;
    const hp2 = e2.health;
    update(s, { ...createIntent(), ranged: true }, DT); // ONE shot, pierce off

    let guard = 0;
    while (activeProjectileCount(s.projectiles) > 0 && guard < 1000) {
      update(s, createIntent(), DT);
      guard++;
    }
    expect(e1.health).toBe(hp1 - TUNING.rangedDamage); // first took the hit
    expect(e2.health).toBe(hp2); // second never touched — shot despawned
  });

  it('PIERCE shot passes through and damages a line of enemies, ONCE each', () => {
    const s = arena();
    for (const e of s.enemies) e.active = false;
    s.player.facingX = 1;
    s.player.facingY = 0;
    s.player.pierceLevel = 3; // tier III = infinite pass-through (the old pierce=true)
    spawnEnemy(s.enemies, s.player.x + 2, s.player.y);
    spawnEnemy(s.enemies, s.player.x + 4, s.player.y);
    const [e1, e2] = s.enemies.filter((e) => e.active);
    const hp1 = e1.health;
    const hp2 = e2.health;
    update(s, { ...createIntent(), ranged: true }, DT); // ONE shot

    let guard = 0;
    while (activeProjectileCount(s.projectiles) > 0 && guard < 1000) {
      update(s, createIntent(), DT);
      guard++;
    }
    // Both hit, and EXACTLY once each (the per-shot hit-set blocks re-hits across
    // the several frames the projectile overlaps each enemy).
    expect(e1.health).toBe(hp1 - TUNING.rangedDamage);
    expect(e2.health).toBe(hp2 - TUNING.rangedDamage);
  });
});

describe('Enemy telegraph -> strike', () => {
  it('telegraphs on reaching range, then the strike damages the player', () => {
    const s = arena();
    for (const e of s.enemies) e.active = false;
    const p = s.player;
    spawnEnemy(s.enemies, p.x + ENEMY.attackRange * 0.5, p.y); // already in range
    const e = s.enemies.find((x) => x.active)!;
    const hp = p.health;

    update(s, createIntent(), DT);
    expect(e.phase).toBe('telegraph');
    expect(p.health).toBe(hp); // wind-up does not damage yet

    const steps = Math.ceil(ENEMY.telegraph / DT) + 3;
    for (let i = 0; i < steps; i++) update(s, createIntent(), DT);
    expect(p.health).toBeLessThan(hp); // the strike connected
  });

  it('dashing through the strike (i-frames) takes no damage', () => {
    const s = arena();
    for (const e of s.enemies) e.active = false;
    const p = s.player;
    spawnEnemy(s.enemies, p.x + ENEMY.attackRange * 0.5, p.y);
    const hp = p.health;

    // Advance most of the telegraph, then dash right as the strike lands.
    const nearStrike = Math.ceil(ENEMY.telegraph / DT) - 1;
    for (let i = 0; i < nearStrike; i++) update(s, createIntent(), DT);
    // Dash now; i-frames cover the strike window.
    for (let i = 0; i < 6; i++) update(s, { ...createIntent(), dash: i === 0 }, DT);
    expect(p.health).toBe(hp); // dodged through it
  });
});

describe('Death + permadeath', () => {
  it('player dies at zero health; the death pause ENDS the run (no auto-respawn)', () => {
    const s = arena();
    s.player.health = 5;
    s.player.iframeTimer = 0;
    s.player.hitInvulnTimer = 0;
    damagePlayer(s.player, 50, s);
    expect(s.player.health).toBeLessThanOrEqual(0);

    update(s, createIntent(), DT);
    expect(s.player.alive).toBe(false);
    expect(s.deathTimer).toBeGreaterThan(0);

    const steps = Math.ceil(PLAYER_COMBAT.deathPause / DT) + 3;
    for (let i = 0; i < steps; i++) update(s, createIntent(), DT);
    expect(s.runOver).toBe(true); // Phase 7b: run over, no same-floor respawn
    expect(s.player.alive).toBe(false);

    // A fresh run restores a full-health, living player.
    startNewRun(s, 123);
    expect(s.player.alive).toBe(true);
    expect(s.player.health).toBe(PLAYER_COMBAT.maxHealth);
    expect(s.runOver).toBe(false);
  });
});

describe('Pools are fixed-size and reused (zero growth)', () => {
  it('sustained firing never grows the projectile/particle/enemy arrays', () => {
    const s = arena();
    const projLen = s.projectiles.length;
    const partLen = s.particles.length;
    const enemyLen = s.enemies.length;
    s.player.facingX = 1;
    s.player.facingY = 0;

    for (let i = 0; i < 400; i++) update(s, { ...createIntent(), ranged: true }, DT);

    expect(s.projectiles.length).toBe(projLen);
    expect(s.particles.length).toBe(partLen);
    expect(s.enemies.length).toBe(enemyLen);
    expect(activeProjectileCount(s.projectiles)).toBeLessThanOrEqual(POOL.projectiles);
    expect(activeParticleCount(s.particles)).toBeLessThanOrEqual(POOL.particles);
  });

  it('spawning enemies past capacity returns false and never grows the pool', () => {
    const pool = createEnemyPool();
    for (let i = 0; i < POOL.enemies; i++) expect(spawnEnemy(pool, 5, 5)).toBe(true);
    expect(spawnEnemy(pool, 5, 5)).toBe(false);
    expect(pool.length).toBe(POOL.enemies);
  });
});
