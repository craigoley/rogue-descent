/**
 * Enemy roster + pooled AI (Phase 7.5 type system). Pure: ZERO three/DOM.
 * FIXED-SIZE pool (POOL.enemies); spawning never grows it. A single pool holds a
 * MIX of types — each enemy carries a `type` discriminant and the per-frame step
 * DISPATCHES to that type's behaviour (updateChaser / updateRanged), then a
 * SHARED tail integrates knockback + wall collision using the type's radius.
 *
 * Types (stats in ENEMY_TYPES):
 *  - chaser (Phase 2): chase the player; on reaching attackRange, TELEGRAPH
 *    (stand + wind up — the dodge window) -> STRIKE (one melee damage check) ->
 *    RECOVER -> chase.
 *  - ranged (Phase 7.5): kite to preferredRange; when the player is in fireRange,
 *    TELEGRAPH -> STRIKE (fire ONE slow bolt) -> RECOVER (cooldown) -> kite.
 *
 * Movement collides with walls (same tilemap as the player) so visuals and
 * collision stay in sync.
 */

import { ENEMY_COMMON, ENEMY_DEATH_TINT, ENEMY_TYPES, HEAT, PARTICLE, POOL, type EnemyType } from '../utils/constants';
import { clamp } from '../utils/math';
import { resolveX, resolveY } from './Collision';
import { damageEnemy, damagePlayer } from './Combat';
import { fireEnemyProjectile } from './EnemyProjectile';
import { damageMultForDepth, healthMultForDepth, speedMultForDepth } from './Difficulty';
import { NO_HEAT_MULTS, heatDamageMult, heatHealthMult, type HeatStatMults } from './Heat';

// SHIELD WALL's rule lives in Heat.ts (no game imports there, so Projectile.ts can use it
// without an import cycle through this file); it is exported from here too.
export { guards } from './Heat';
import { spawnParticles } from './Particle';
import { updateBoss } from './Boss';
import type { GameState } from './GameState';

/** Clamp `v` to the symmetric range [-limit, limit]. */
const clampAbs = (v: number, limit: number): number => (v > limit ? limit : v < -limit ? -limit : v);

/** Shared phase machine. For the chaser, `strike` is the melee hit; for the
 *  ranged type, `strike` is the shot-release window (it fires once within it). */
export type EnemyPhase = 'chase' | 'telegraph' | 'strike' | 'recover';

export interface Enemy {
  active: boolean;
  /** Which behaviour + stat block this enemy runs (see ENEMY_TYPES). */
  type: EnemyType;
  x: number;
  y: number;
  /** Previous sim-step position (render interpolation). */
  prevX: number;
  prevY: number;
  health: number;
  fullHealth: number;
  /** Move speed (world units/sec) — scaled by depth at spawn (Phase 7c). */
  moveSpeed: number;
  /** Strike/projectile damage — scaled by depth at spawn (Phase 7c). */
  attackDamage: number;
  phase: EnemyPhase;
  /** Countdown within the current phase, seconds. */
  timer: number;
  /** Hit-flash countdown, seconds. */
  flashTimer: number;
  /** CRIT-flare countdown, seconds (juice PR-3) — set ONLY when a crit lands, so the
   *  renderer can flash a brighter/hotter flare than a normal hit. Cosmetic: the sim
   *  never reads it, so it never affects the deterministic crit outcome. */
  critFlashTimer: number;
  /** Knockback velocity (decays), world units/sec. */
  kbVx: number;
  kbVy: number;
  /** Whether this strike has already resolved its single damage check / shot. */
  struck: boolean;
  /** Which encounter room this enemy belongs to (set at spawn). Lets a room clear
   *  on ITS OWN enemies rather than the whole pool (so two rooms' enemies can't
   *  block each other's clear). -1 = unowned (e.g. an idle pooled slot). */
  roomIndex: number;
  /** STUN countdown, seconds (Phase 9 PR2, knockback level >= 2). While > 0 the
   *  AI is FROZEN (no decision-making) — but knockback velocity still integrates,
   *  so a stunned enemy is still shoved. Bosses are stun-immune (never set). 0 =
   *  not stunned. Reset on spawn so a recycled pool slot never inherits a stun. */
  stunTimer: number;
  /** BURN countdown, seconds (synergy arc PR2). While > 0 the enemy takes burnDps ×
   *  dt damage each step (a DoT tick routed through damageEnemy with isDirect=false).
   *  Set/REFRESHED by a direct hit when the player owns burn; never stacks. Reset on
   *  spawn so a recycled slot never inherits a burn. 0 = not burning. */
  burnTimer: number;
  /** Burn damage-per-second for the CURRENT ignition (BURN_LEVELS.dps[level],
   *  overwritten on each re-ignite — refresh-not-stack). Unused while burnTimer 0. */
  burnDps: number;
  /** FREEZE/SLOW countdown, seconds (meta PR1). While > 0 the enemy's MOVEMENT is
   *  multiplied by slowFactor — but its AI still runs (DISTINCT from stunTimer, which
   *  freezes decisions): a frozen enemy still chases/telegraphs/attacks, just moves
   *  slower. Set/REFRESHED by a direct hit when the player owns freeze; never stacks.
   *  Reset on spawn. 0 = not slowed. */
  slowTimer: number;
  /** Movement multiplier for the CURRENT slow (FREEZE_LEVELS.slowMult[level],
   *  overwritten on re-apply). Unused while slowTimer 0. */
  slowFactor: number;
  /** META PR2 — WILDFIRE attribution: was this enemy's burn IGNITED by a CHAIN arc
   *  (the fire SPREAD to it) rather than a direct hit (you lit it yourself)? Set true
   *  when a 'chain' hit ignites, false when a 'direct' hit ignites; reset on spawn. A
   *  burn-TICK kill on an enemy with this set is a WILDFIRE kill (Combat death choke).
   *  Pure feedback/attribution — never read by AI/movement. */
  ignitedByChain: boolean;
  /** BRUISER lunge direction (unit vector), CAPTURED at telegraph-start and held
   *  through the strike — the committed leap is fixed (you dodge ACROSS it, not just
   *  back). Deterministic (derived from sim state, no RNG). Only the bruiser reads it;
   *  reset on spawn. */
  lungeDirX: number;
  lungeDirY: number;
  /** The strong one of a champion room: drawn larger, and it leaves a choice of two
   *  powers. Its stats are raised once, at its spawn. */
  champion: boolean;
  /** The chaser released by a chest. Used for its figure and hit attribution. */
  mimic: boolean;
  /** SHORT FUSE (Heat): seconds left before a lit enemy bursts; 0 = not lit. Only
   *  updateEnemies() sets it, and only with the option on. Reset on spawn. */
  fuse: number;
  /** SHIELD WALL (Heat): >0 for a moment after a bolt was stopped, so the renderer
   *  brightens the plate and the audio plays 'blocked'. Cosmetic; reset on spawn. */
  blockTimer: number;
  /** SHIELD WALL (Heat): lifetime count for this slot. Audio detects blocks between
   *  snapshots even when blockTimer has already ticked back down. */
  blocks: number;
}

export function createEnemyPool(): Enemy[] {
  return Array.from({ length: POOL.enemies }, () => ({
    active: false,
    type: 'chaser' as EnemyType,
    x: 0,
    y: 0,
    prevX: 0,
    prevY: 0,
    health: 0,
    fullHealth: 0,
    moveSpeed: ENEMY_TYPES.chaser.moveSpeed,
    attackDamage: ENEMY_TYPES.chaser.attackDamage,
    phase: 'chase' as EnemyPhase,
    timer: 0,
    flashTimer: 0,
    critFlashTimer: 0,
    kbVx: 0,
    kbVy: 0,
    struck: false,
    roomIndex: -1,
    stunTimer: 0,
    burnTimer: 0,
    burnDps: 0,
    slowTimer: 0,
    slowFactor: 1,
    ignitedByChain: false,
    lungeDirX: 0,
    lungeDirY: 0,
    champion: false,
    mimic: false,
    fuse: 0,
    blockTimer: 0,
    blocks: 0,
  }));
}

/**
 * Activate a pooled enemy of `type` at (x, y), with stats scaled for `depth`
 * (Phase 7c; depth defaults to 1 = baseline, type defaults to chaser so existing
 * callers/tests are unchanged). `roomIndex` tags which encounter room owns this
 * enemy (default -1 = unowned, for tests / non-encounter spawns). The scaled
 * values are stored per-enemy (the AI reads e.moveSpeed / e.attackDamage). No-op
 * (returns false) if the pool is full.
 */
export function spawnEnemy(
  pool: Enemy[],
  x: number,
  y: number,
  depth = 1,
  type: EnemyType = 'chaser',
  roomIndex = -1,
  heat: HeatStatMults = NO_HEAT_MULTS,
): boolean {
  const stats = ENEMY_TYPES[type];
  for (const e of pool) {
    if (e.active) continue;
    e.active = true;
    e.type = type;
    e.x = x;
    e.y = y;
    e.prevX = x;
    e.prevY = y;
    // META L3 HEAT: the per-enemy stat multipliers apply ON TOP of the depth curve.
    // NO_HEAT_MULTS (all 1) = identity → byte-identical to today. Enemy-only (the
    // player is never touched). A boss OVERRIDES health/damage after this (see
    // updateEncounterEntry) and applies Heat there.
    e.health = stats.maxHealth * healthMultForDepth(depth) * heat.health;
    e.fullHealth = e.health;
    e.moveSpeed = stats.moveSpeed * speedMultForDepth(depth) * heat.speed;
    e.attackDamage = stats.attackDamage * damageMultForDepth(depth) * heat.damage;
    e.phase = 'chase';
    e.timer = 0;
    e.flashTimer = 0;
    e.critFlashTimer = 0; // recycled slot never inherits a crit flare
    e.kbVx = 0;
    e.kbVy = 0;
    e.struck = false;
    e.roomIndex = roomIndex;
    e.stunTimer = 0; // recycled slot never inherits a stun
    e.burnTimer = 0; // ...nor a burn
    e.burnDps = 0;
    e.slowTimer = 0; // ...nor a freeze/slow
    e.slowFactor = 1;
    e.ignitedByChain = false; // ...nor a stale wildfire-attribution flag
    e.lungeDirX = 0; // ...nor a stale bruiser lunge vector
    e.lungeDirY = 0;
    e.champion = false;
    e.mimic = false;
    e.fuse = 0; // ...nor a lit fuse
    e.blockTimer = 0; // ...nor a shield flash
    return true;
  }
  return false;
}

/** SHORT FUSE (Heat): the kinds that light up (not the boss or its helpers). */
function canLight(type: EnemyType): boolean {
  return type !== 'boss' && type !== 'bossadd';
}

/** SHORT FUSE: a lit enemy runs at the hero, its fuse burns down, and at 0 it bursts.
 *  Returns true if it burst (the slot is then free: skip the rest of the step). A stun
 *  skips this call entirely, so a stunned lit enemy neither runs nor burns. */
function runLit(e: Enemy, state: GameState, dt: number, dx: number, dy: number, d: number): boolean {
  const { player } = state;
  e.fuse = Math.max(0, e.fuse - dt);
  if (e.fuse <= 0) {
    if (player.alive && d <= HEAT.fuseReach) {
      const dmg = HEAT.fuseDamage * damageMultForDepth(state.run.depth) * heatDamageMult(state.config.heat);
      damagePlayer(player, dmg, state, 'burst');
    }
    e.active = false;
    spawnParticles(state.particles, e.x, e.y, PARTICLE.deathCount, ENEMY_DEATH_TINT[e.type]);
    return true;
  }
  _vel.x = 0;
  _vel.y = 0;
  if (player.alive && d > 0) {
    _vel.x = (dx / d) * HEAT.fuseSpeed;
    _vel.y = (dy / d) * HEAT.fuseSpeed;
  }
  return false;
}

export function activeEnemyCount(pool: Enemy[]): number {
  let n = 0;
  for (const e of pool) if (e.active) n++;
  return n;
}

/** Living enemies that belong to `roomIndex` — so a room clears on ITS OWN
 *  enemies, not the whole pool (two rooms' enemies can't block each other). */
export function roomEnemyCount(pool: Enemy[], roomIndex: number): number {
  let n = 0;
  for (const e of pool) if (e.active && e.roomIndex === roomIndex) n++;
  return n;
}

/** Reused desired-velocity scratch — the per-type behaviour writes into it so the
 *  dispatch allocates nothing per enemy per frame. */
const _vel = { x: 0, y: 0 };

/** Reused scratch for the soft-body push (see pushApart). */
const _push = { x: 0, y: 0 };

/** SOFT BODIES: the push on enemy `e` (pool index `index`) from every other live enemy
 *  it overlaps, as a vector of length 0..1 in `_push`. Each neighbour (not the boss)
 *  adds the unit vector from it to `e`, weak at first and growing as they sink in.
 *  Two on ONE point have no such direction: they part across the line to the hero, the
 *  lower pool index one way and the higher the other, so it is the same every time. */
function pushApart(e: Enemy, index: number, enemies: Enemy[], dx: number, dy: number, d: number): void {
  _push.x = 0;
  _push.y = 0;
  const radius = ENEMY_TYPES[e.type].radius;
  for (let j = 0; j < enemies.length; j++) {
    const o = enemies[j];
    if (o === e || !o.active || o.type === 'boss') continue;
    const touch = radius + ENEMY_TYPES[o.type].radius;
    const ox = e.x - o.x;
    const oy = e.y - o.y;
    const od = Math.hypot(ox, oy);
    if (od >= touch) continue;
    const w = 1 - od / touch;
    if (od > 0) {
      _push.x += (ox / od) * w;
      _push.y += (oy / od) * w;
    } else {
      const side = index < j ? 1 : -1;
      if (d > 0) {
        _push.x -= (dy / d) * side;
        _push.y += (dx / d) * side;
      } else {
        _push.y += side;
      }
    }
  }
  const len = Math.hypot(_push.x, _push.y);
  if (len > 1) {
    _push.x /= len;
    _push.y /= len;
  }
}

/** Whether `e` is pushed by others this step: not the boss, not in its strike, not an
 *  ogre winding up (the floor shows where it lands), not lit by Short Fuse. */
function canBePushed(e: Enemy): boolean {
  if (e.type === 'boss' || e.phase === 'strike' || e.fuse > 0) return false;
  return !(e.type === 'bruiser' && e.phase === 'telegraph');
}

/** Boss-add AI (Phase 8, gimmick #2): a weak summoned minion that marches STRAIGHT
 *  at the player and melees — chase -> telegraph -> strike -> recover, same shape
 *  as the chaser but reading its OWN (weak) ENEMY_TYPES.bossadd timings. No kiting,
 *  no flock-surround, so a summoned column stays pierce-friendly. Writes _vel. */
function updateBossAdd(e: Enemy, state: GameState, dt: number, dx: number, dy: number, d: number): void {
  const A = ENEMY_TYPES.bossadd;
  const { player } = state;
  _vel.x = 0;
  _vel.y = 0;
  switch (e.phase) {
    case 'chase':
      if (player.alive && d <= A.attackRange) {
        e.phase = 'telegraph';
        e.timer = A.telegraph;
      } else if (player.alive && d > 0) {
        _vel.x = (dx / d) * e.moveSpeed; // depth-scaled at spawn
        _vel.y = (dy / d) * e.moveSpeed;
      }
      break;
    case 'telegraph':
      e.timer -= dt;
      if (e.timer <= 0) {
        e.phase = 'strike';
        e.timer = A.strike;
        e.struck = false;
      }
      break;
    case 'strike':
      if (!e.struck) {
        e.struck = true;
        if (player.alive && d <= A.attackReach) damagePlayer(player, e.attackDamage, state, 'bossadd');
      }
      e.timer -= dt;
      if (e.timer <= 0) {
        e.phase = 'recover';
        e.timer = A.recover;
      }
      break;
    case 'recover':
      e.timer -= dt;
      if (e.timer <= 0) e.phase = 'chase';
      break;
  }
}

/** Chaser AI: chase -> telegraph -> strike (melee) -> recover. Writes _vel. */
function updateChaser(e: Enemy, state: GameState, dt: number, dx: number, dy: number, d: number): void {
  const C = ENEMY_TYPES.chaser;
  const { player } = state;
  _vel.x = 0;
  _vel.y = 0;
  switch (e.phase) {
    case 'chase':
      if (player.alive && d <= C.attackRange) {
        e.phase = 'telegraph';
        e.timer = C.telegraph;
      } else if (player.alive && d > 0) {
        _vel.x = (dx / d) * e.moveSpeed; // depth-scaled at spawn
        _vel.y = (dy / d) * e.moveSpeed;
      }
      break;
    case 'telegraph':
      e.timer -= dt;
      if (e.timer <= 0) {
        e.phase = 'strike';
        e.timer = C.strike;
        e.struck = false;
      }
      break;
    case 'strike':
      if (!e.struck) {
        e.struck = true;
        if (player.alive && d <= C.attackReach) {
          const by = e.type === 'armored' ? 'armored' : 'chaser';
          damagePlayer(player, e.attackDamage, state, e.mimic ? 'mimic' : by);
        }
      }
      e.timer -= dt;
      if (e.timer <= 0) {
        e.phase = 'recover';
        e.timer = C.recover;
      }
      break;
    case 'recover':
      e.timer -= dt;
      if (e.timer <= 0) e.phase = 'chase';
      break;
  }
}

/** Ranged AI: kite to preferredRange -> telegraph -> strike (fire ONE bolt) ->
 *  recover (cooldown) -> kite. Stands still while telegraphing/firing (the tell);
 *  only kites in `chase`. Writes _vel. */
function updateRanged(e: Enemy, state: GameState, dt: number, dx: number, dy: number, d: number): void {
  const R = ENEMY_TYPES.ranged;
  const { player } = state;
  _vel.x = 0;
  _vel.y = 0;
  switch (e.phase) {
    case 'chase':
      if (player.alive && d > 0) {
        const ux = dx / d;
        const uy = dy / d;
        if (d > R.preferredRange + R.rangeBand) {
          _vel.x = ux * e.moveSpeed; // too far: close in
          _vel.y = uy * e.moveSpeed;
        } else if (d < R.preferredRange - R.rangeBand && !wallAt(state, e.x - ux * (R.radius + R.wallGap), e.y - uy * (R.radius + R.wallGap))) {
          _vel.x = -ux * e.moveSpeed; // too close: back off (kite away)
          _vel.y = -uy * e.moveSpeed;
        } else {
          e.phase = 'telegraph'; // at standoff, or its back is to a wall: open fire
          e.timer = R.telegraph;
        }
      }
      break;
    case 'telegraph':
      e.timer -= dt;
      if (e.timer <= 0) {
        e.phase = 'strike';
        e.timer = R.strike;
        e.struck = false;
      }
      break;
    case 'strike':
      if (!e.struck) {
        e.struck = true;
        if (player.alive && d > 0) {
          // Fire ONE bolt toward the player's position at release (depth-scaled
          // damage carried per-bolt). Routes through damagePlayer on hit.
          fireEnemyProjectile(state.enemyProjectiles, e.x, e.y, dx / d, dy / d, e.attackDamage);
        }
      }
      e.timer -= dt;
      if (e.timer <= 0) {
        e.phase = 'recover';
        e.timer = R.recover;
      }
      break;
    case 'recover':
      e.timer -= dt;
      if (e.timer <= 0) e.phase = 'chase';
      break;
  }
}

/** True when the tile under (x, y) is solid, or off the map. */
function wallAt(state: GameState, x: number, y: number): boolean {
  const { solid, tilesX, tilesY, tileSize } = state.room;
  const tx = Math.floor(x / tileSize);
  const ty = Math.floor(y / tileSize);
  return tx < 0 || ty < 0 || tx >= tilesX || ty >= tilesY || solid[ty * tilesX + tx];
}

/** Swarmer AI: FLOCK-surround (steer toward player + separate from nearby
 *  swarmers, so a few of them encircle instead of stacking) -> at close range
 *  LUNGE (a creeping wind-up, then a committed dart) -> recover. Distinct
 *  from the chaser's planted telegraph + stationary strike. Pure: reads other
 *  swarmers' positions from state.enemies in-loop (deterministic by pool order).
 *  Writes _vel. */
function updateSwarmer(e: Enemy, state: GameState, dt: number, dx: number, dy: number, d: number): void {
  const S = ENEMY_TYPES.swarmer;
  const { player, enemies } = state;
  _vel.x = 0;
  _vel.y = 0;
  switch (e.phase) {
    case 'chase': {
      if (!player.alive || d === 0) break;
      // Commit the lunge once close enough.
      if (d <= S.lungeRange) {
        e.phase = 'telegraph';
        e.timer = S.telegraph;
        break;
      }
      // FLOCK steer = pull toward the player + push off nearby swarmers.
      let sx = (dx / d) * S.attractWeight;
      let sy = (dy / d) * S.attractWeight;
      for (const o of enemies) {
        if (o === e || !o.active || o.type !== 'swarmer') continue;
        const ox = e.x - o.x;
        const oy = e.y - o.y;
        const od = Math.hypot(ox, oy);
        if (od > 0 && od < S.sepRadius) {
          // Closer neighbours push harder (falls off to 0 at sepRadius).
          const push = (S.sepRadius - od) / S.sepRadius / od;
          sx += ox * push * S.sepWeight;
          sy += oy * push * S.sepWeight;
        }
      }
      const sl = Math.hypot(sx, sy);
      if (sl > 0) {
        _vel.x = (sx / sl) * e.moveSpeed;
        _vel.y = (sy / sl) * e.moveSpeed;
      }
      break;
    }
    case 'telegraph':
      // Creep toward the player while winding up, leaving time to dodge.
      if (player.alive && d > 0) {
        const creepSpeed = e.moveSpeed * S.windUpPace;
        _vel.x = (dx / d) * creepSpeed;
        _vel.y = (dy / d) * creepSpeed;
      }
      e.timer -= dt;
      if (e.timer <= 0) {
        e.phase = 'strike';
        e.timer = S.strike;
        e.struck = false;
      }
      break;
    case 'strike':
      // The DART: a fast committed drive at the player, with one damage check.
      if (player.alive && d > 0) {
        _vel.x = (dx / d) * S.lungeSpeed;
        _vel.y = (dy / d) * S.lungeSpeed;
      }
      if (!e.struck && player.alive && d <= S.attackReach) {
        e.struck = true;
        damagePlayer(player, e.attackDamage, state, 'swarmer');
      }
      e.timer -= dt;
      if (e.timer <= 0) {
        e.phase = 'recover';
        e.timer = S.recover;
      }
      break;
    case 'recover':
      e.timer -= dt;
      if (e.timer <= 0) e.phase = 'chase';
      break;
  }
}

/**
 * BRUISER AI (the HEAVY): the shared chase→telegraph→strike→recover machine, slow +
 * heavy, with one new behaviour — a COMMITTED LUNGE on the slam. The lunge direction
 * is captured at telegraph-START (so the player has the whole wind-up to step ACROSS
 * it — a sidestep/dash whiffs the leap, a straight backstep doesn't escape it); the
 * strike drives along that FIXED vector at lungeSpeed (unlike the swarmer's homing
 * dart). Deterministic (the vector is sim state, no RNG); the lunge rides the shared
 * integrate tail → collision-clamped (no wall tunnel, stays in-room). Writes _vel.
 */
function updateBruiser(e: Enemy, state: GameState, dt: number, dx: number, dy: number, d: number): void {
  const B = ENEMY_TYPES.bruiser;
  const { player } = state;
  _vel.x = 0;
  _vel.y = 0;
  switch (e.phase) {
    case 'chase':
      if (player.alive && d <= B.attackRange && d > 0) {
        // Plant + wind up — and COMMIT the lunge direction NOW (telegraph-start), so the
        // leap is dodgeable across during the wind-up.
        e.phase = 'telegraph';
        e.timer = B.telegraph;
        e.lungeDirX = dx / d;
        e.lungeDirY = dy / d;
      } else if (player.alive && d > 0) {
        _vel.x = (dx / d) * e.moveSpeed; // slow approach (depth-scaled at spawn)
        _vel.y = (dy / d) * e.moveSpeed;
      }
      break;
    case 'telegraph':
      // A heavy PLANTS its feet during the wind-up (no drift — the amber + scale-grow
      // tell reads the incoming slam). Then it leaps.
      e.timer -= dt;
      if (e.timer <= 0) {
        e.phase = 'strike';
        e.timer = B.strike;
        e.struck = false;
      }
      break;
    case 'strike':
      // THE LUNGE: drive along the COMMITTED direction (fixed since telegraph-start) at
      // lungeSpeed — a readable forward leap, collision-clamped by the integrate tail.
      _vel.x = e.lungeDirX * B.lungeSpeed;
      _vel.y = e.lungeDirY * B.lungeSpeed;
      // The slam connects ONCE if the player is within reach at any point in the window
      // (the lunge can close the gap on a straight backstep; a sidestep leaves the line).
      if (!e.struck && player.alive && d <= B.attackReach) {
        e.struck = true;
        damagePlayer(player, e.attackDamage, state, 'bruiser');
      }
      e.timer -= dt;
      if (e.timer <= 0) {
        e.phase = 'recover';
        e.timer = B.recover; // LONG — the vulnerable punish window
      }
      break;
    case 'recover':
      e.timer -= dt;
      if (e.timer <= 0) e.phase = 'chase';
      break;
  }
}

/** Advance every active enemy one fixed step against the shared game state. */
export function updateEnemies(state: GameState, dt: number): void {
  const { player, room, enemies } = state;
  const kbDecay = Math.pow(ENEMY_COMMON.knockbackDecay, dt);
  const heat = state.config.heat;

  for (let index = 0; index < enemies.length; index++) {
    const e = enemies[index];
    if (!e.active) continue;
    e.prevX = e.x;
    e.prevY = e.y;
    if (e.flashTimer > 0) e.flashTimer = Math.max(0, e.flashTimer - dt);
    if (e.critFlashTimer > 0) e.critFlashTimer = Math.max(0, e.critFlashTimer - dt);
    // FREEZE/SLOW tick (meta PR1): count down, but do NOT touch the AI — a slowed
    // enemy still decides + acts; only its movement is scaled (in the integrate tail).
    if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
    if (e.blockTimer > 0) e.blockTimer = Math.max(0, e.blockTimer - dt);

    // SYNERGY ARC PR2 — BURN tick (DoT). Continuous dps × dt, deterministic (fixed
    // SIM_DT, no accumulator, no RNG). Ticks BEFORE the stun/AI branch so a stunned
    // enemy still burns. Routed through damageEnemy with isDirect=FALSE so it (a)
    // never lifesteals (#66 guard), (b) never re-ignites itself, (c) never knocks
    // back (force 0), and (d) hits the SAME death/kill/drop path as a direct hit —
    // a burn-tick kill is detected by GameState's post-updateEnemies death diff +
    // counted by updateEncounterResolve exactly like a melee/projectile kill. The
    // tick is clamped to the remaining timer so the final partial step never
    // over-applies. Boss: burns only from landed weak-side hits (apply is gated on
    // the landed boolean in damageEnemy), and its death routes the same way.
    if (e.burnTimer > 0) {
      const tick = Math.min(dt, e.burnTimer); // clamp the final partial step's damage
      e.burnTimer = Math.max(0, e.burnTimer - dt); // clamp to 0 (mirrors stun/flash timers)
      damageEnemy(e, e.burnDps * tick, 0, 0, 0, state, 'tick');
      if (!e.active) continue; // burned to death this step — slot freed, skip the rest
    }

    // SHORT FUSE (Heat): an enemy at or below fuseBelow of the health its KIND has on this
    // floor (a champion / mimic counts as its kind, so it lights later) lights up: it
    // takes phase 'chase' (so no bolt or ogre warning sounds for it) and starts its fuse.
    // Off by default → this never runs and enemies fight exactly as before.
    if (heat.shortFuse > 0 && e.fuse <= 0 && canLight(e.type)) {
      const kindHealth = ENEMY_TYPES[e.type].maxHealth * healthMultForDepth(state.run.depth) * heatHealthMult(heat);
      if (e.health <= kindHealth * HEAT.fuseBelow) {
        e.fuse = HEAT.fuseSec;
        e.phase = 'chase';
        e.timer = 0;
        e.struck = false;
      }
    }

    const dx = player.x - e.x;
    const dy = player.y - e.y;
    const d = Math.hypot(dx, dy);

    // Judged BEFORE the behaviour runs as well as after: an ogre's last leap step flips
    // its phase to recover, and its wind-up's last step flips it to the strike, and neither
    // step may be pushed.
    const pushable = canBePushed(e);

    // STUN (Phase 9 PR2): a stunned enemy FREEZES its AI — skip the per-type
    // behaviour and hold its phase/timer — but the integrate tail below still
    // runs, so knockback keeps shoving it (stun freezes decisions, not physics).
    // Uniform across all types; the boss is never stunned (set-side exemption).
    if (e.stunTimer > 0) {
      e.stunTimer = Math.max(0, e.stunTimer - dt);
      _vel.x = 0;
      _vel.y = 0;
    } else if (e.fuse > 0) {
      // A lit enemy no longer runs its own behaviour: it runs at the hero, then bursts.
      if (runLit(e, state, dt, dx, dy, d)) continue;
    } else {
      // Per-type behaviour writes the desired velocity into _vel.
      switch (e.type) {
        case 'ranged':
          updateRanged(e, state, dt, dx, dy, d);
          break;
        case 'swarmer':
          updateSwarmer(e, state, dt, dx, dy, d);
          break;
        case 'bruiser':
          updateBruiser(e, state, dt, dx, dy, d);
          break;
        case 'boss':
          updateBoss(e, state, dt, dx, dy, d, _vel);
          break;
        case 'bossadd':
          updateBossAdd(e, state, dt, dx, dy, d);
          break;
        default:
          updateChaser(e, state, dt, dx, dy, d);
      }
    }

    // SOFT BODIES: overlapping enemies slide apart while they walk and wind up. The push
    // turns the chosen velocity and never speeds it up past the larger of the enemy's own
    // speed and what it chose. It goes in BEFORE the FREEZE factor; knockback comes after.
    if (pushable && canBePushed(e)) {
      pushApart(e, index, enemies, dx, dy, d);
      if (_push.x !== 0 || _push.y !== 0) {
        const chosen = Math.hypot(_vel.x, _vel.y);
        _vel.x += _push.x * e.moveSpeed;
        _vel.y += _push.y * e.moveSpeed;
        const cap = Math.max(e.moveSpeed, chosen);
        const sum = Math.hypot(_vel.x, _vel.y);
        if (sum > cap) {
          _vel.x *= cap / sum;
          _vel.y *= cap / sum;
        }
      }
    }

    // Shared tail: integrate desired movement + decaying knockback, one axis at a
    // time so enemies stop/slide on walls exactly like the player. Per-type radius.
    const radius = ENEMY_TYPES[e.type].radius;
    e.kbVx *= kbDecay;
    e.kbVy *= kbDecay;
    // CAP the per-step MOVE below one tile (not the stored kbVx/kbVy — those still
    // decay over frames, so the shove keeps its strength; it just can't cross a
    // tile in a single step). This preserves resolveX/resolveY's single-resolve
    // no-tunnel guarantee for ANY knockback velocity (incl. boss-scale).
    const maxStep = ENEMY_COMMON.maxStepTiles * room.tileSize;
    // FREEZE/SLOW (meta PR1): scale the AI-chosen velocity (NOT knockback — a shove
    // still lands at full force) so a slowed enemy crawls in its chosen direction but
    // still acts. slowFactor 1 when not slowed.
    const slow = e.slowTimer > 0 ? e.slowFactor : 1;
    const moveX = clampAbs((_vel.x * slow + e.kbVx) * dt, maxStep);
    e.x = resolveX(e.x, e.y, moveX, radius, room);
    const moveY = clampAbs((_vel.y * slow + e.kbVy) * dt, maxStep);
    e.y = resolveY(e.x, e.y, moveY, radius, room);

    // Belt-and-suspenders: keep every active enemy INSIDE its room's rect (the
    // carved floor; walls are outside it), so an enemy can never end a step in the
    // sealed-off corridor and become permanently unreachable -> a room that never
    // clears. Enemies only ever belong to the active room; guard if there isn't
    // one (defensive — shouldn't happen while an enemy is alive).
    if (state.activeRoom >= 0) {
      const r = state.rooms[state.activeRoom].rect;
      const ts = room.tileSize;
      e.x = clamp(e.x, r.x * ts + radius, (r.x + r.w) * ts - radius);
      e.y = clamp(e.y, r.y * ts + radius, (r.y + r.h) * ts - radius);
    }
  }
}
