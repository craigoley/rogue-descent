/**
 * Per-level powerup SCARCITY (Phase 9, lever iii-b). A rolled powerup is accepted
 * with DROP.powerupAcceptByLevel[currentLevel] — so reaching tier III is EARNED
 * without a stingy entry: level 0 always accepts (build entry quick), higher
 * levels are increasingly rejected, a maxed track / owned binary never spawns
 * (no wasted drop). A reject = no spawn (post-roll filter beside the #51 health
 * suppression). Health is unaffected. Replaces the decay idea.
 */
import { describe, expect, it } from 'vitest';
import { updateChests } from '../Chest';
import { BASE_RUN_CONFIG, createGameState, startNewRun, type GameState } from '../GameState';
import { rollDrop, currentPowerupLevel, activePickupCount, type PickupKind } from '../Pickup';
import { rollAndSpawnDrop } from '../Encounter';
import { DROP } from '../../utils/constants';
import { createRng, type Rng } from '../../utils/rng';

/** Rng returning a fixed sequence from next() (last value repeats). */
function seqRng(values: number[]): Rng {
  let i = 0;
  return { next: () => values[Math.min(i++, values.length - 1)], int: () => 0 };
}

/** A roll-stream that yields `kind` from rollDrop, then `acceptDraw` for the
 *  scarcity gate. rollDrop: [chance-gate, health-gate, kind-pick]; then the
 *  scarcity reject consumes one more draw. */
function rollThenAccept(kindPick: number, acceptDraw: number): Rng {
  // under chance (drop), at/above healthShare (powerup), kindPick selects the kind,
  // then acceptDraw is the scarcity gate.
  return seqRng([0, DROP.healthShare, kindPick, acceptDraw]);
}

/** Fresh state, pickups emptied, player HURT (so health drops aren't full-HP
 *  suppressed) + in an active room. */
function arena(): GameState {
  const s = createGameState();
  for (const pk of s.pickups) pk.active = false;
  s.player.health = 1; // well below the full-HP suppression line
  s.activeRoom = 0;
  return s;
}

/** The kind-pick fraction that lands on the BASE-pool index k under the WEIGHTED roll:
 *  stat-tracks (indices 0..6) weight DROP.trackWeight, the effect axes lifesteal/burn/chain/
 *  crit (7..10) weight DROP.effectWeight, and the two BASE defensive tracks maxHp (11) +
 *  damageReduction (12) weight DROP.trackWeight. (freeze/fireRate are LOCKABLE → absent from
 *  the base pool, so they don't appear here even though they sit earlier in POWERUP_KINDS.)
 *  Mirrors rollDrop's cumulative-weight walk; returns the midpoint fraction of index k's band. */
const KIND_WEIGHTS = [
  DROP.trackWeight, // melee
  DROP.trackWeight, // ranged
  DROP.trackWeight, // pierce
  DROP.trackWeight, // knockback
  DROP.trackWeight, // extraCharge
  DROP.trackWeight, // fasterRecharge
  DROP.trackWeight, // dashStrike
  DROP.effectWeight, // lifesteal (effect axis)
  DROP.effectWeight, // burn (effect axis)
  DROP.effectWeight, // chain (effect axis)
  DROP.effectWeight, // crit (effect axis)
  DROP.trackWeight, // maxHp (defensive track)
  DROP.trackWeight, // damageReduction (defensive track)
];
const WEIGHT_TOTAL = KIND_WEIGHTS.reduce((a, b) => a + b, 0);
const pickFor = (k: number): number => {
  let cum = 0;
  for (let i = 0; i < k; i++) cum += KIND_WEIGHTS[i];
  return (cum + KIND_WEIGHTS[k] / 2) / WEIGHT_TOTAL;
};

describe('rollDrop stays pure (rng-only, unchanged)', () => {
  it('same rng sequence => same result, no player state involved', () => {
    expect(rollDrop(seqRng([0, DROP.healthShare, pickFor(0)]))).toBe('melee');
    expect(rollDrop(seqRng([DROP.chance, 0]))).toBeNull();
    expect(rollDrop(seqRng([0, 0]))).toBe('health');
  });
});

describe('currentPowerupLevel — maps kind -> level', () => {
  it('leveled tracks return their int level; binaries map owned->max, unowned->0', () => {
    const s = createGameState();
    s.player.meleeLevel = 2;
    expect(currentPowerupLevel(s.player, 'melee')).toBe(2);
    expect(currentPowerupLevel(s.player, 'dashStrike')).toBe(0); // unowned
    s.player.dashStrike = true;
    expect(currentPowerupLevel(s.player, 'dashStrike')).toBe(DROP.powerupAcceptByLevel.length - 1); // maxed
    expect(currentPowerupLevel(s.player, 'health')).toBe(0);
  });
});

describe('Level-gated acceptance — entry quick, maxing earned', () => {
  it('level 0 ALWAYS accepts (build entry stays quick)', () => {
    const s = arena(); // meleeLevel 0
    // accept[0] = 1.0, so even an acceptDraw of 0.999 spawns.
    rollAndSpawnDrop(s, 5, 5, rollThenAccept(pickFor(0), 0.999));
    expect(activePickupCount(s.pickups)).toBe(1);
  });

  it('II->III accepts below the rate, rejects at/above it', () => {
    const accept = DROP.powerupAcceptByLevel[2]; // 0.3
    // Just below -> spawn.
    const a = arena();
    a.player.meleeLevel = 2;
    rollAndSpawnDrop(a, 5, 5, rollThenAccept(pickFor(0), accept - 0.01));
    expect(activePickupCount(a.pickups)).toBe(1);
    // At/above -> reject (no spawn).
    const b = arena();
    b.player.meleeLevel = 2;
    rollAndSpawnDrop(b, 5, 5, rollThenAccept(pickFor(0), accept));
    expect(activePickupCount(b.pickups)).toBe(0);
  });

  it('a MAXED track never spawns (accept 0 -> always rejected, no wasted drop)', () => {
    const s = arena();
    s.player.meleeLevel = 3;
    rollAndSpawnDrop(s, 5, 5, rollThenAccept(pickFor(0), 0)); // even draw 0 rejects (>= 0)
    expect(activePickupCount(s.pickups)).toBe(0);
  });
});

describe('Binary powerups — unowned accepts, owned rejected (dead-repeat fix)', () => {
  const FAST_DASH = pickFor(5);
  const DASH_STRIKE = pickFor(6);

  it('unowned binary accepts (level 0)', () => {
    const s = arena();
    expect(s.player.fasterRecharge).toBe(false);
    rollAndSpawnDrop(s, 5, 5, rollThenAccept(FAST_DASH, 0.999));
    expect(activePickupCount(s.pickups)).toBe(1);
  });

  it('owned binary is rejected (reads as maxed)', () => {
    const s = arena();
    s.player.dashStrike = true;
    s.player.fasterRecharge = true;
    rollAndSpawnDrop(s, 5, 5, rollThenAccept(DASH_STRIKE, 0));
    expect(activePickupCount(s.pickups)).toBe(0);
  });

  it('ROGUEDESCENT-T64 a slain enemy drops FAST DASH in place of DASH STRIKE', () => {
    const s = arena();
    expect(rollDrop(rollThenAccept(DASH_STRIKE, 0))).toBe('dashStrike');
    rollAndSpawnDrop(s, 5, 5, rollThenAccept(DASH_STRIKE, 0));
    expect(s.pickups.filter((pk) => pk.active).map((pk) => pk.kind)).toEqual(['fasterRecharge']);
  });

  it('checks ownership of FAST DASH on a substituted roll', () => {
    const s = arena();
    s.player.fasterRecharge = true;
    rollAndSpawnDrop(s, 5, 5, rollThenAccept(DASH_STRIKE, 0));
    expect(activePickupCount(s.pickups)).toBe(0);

    s.player.fasterRecharge = false;
    s.player.dashStrike = true;
    rollAndSpawnDrop(s, 5, 5, rollThenAccept(DASH_STRIKE, 0));
    expect(s.pickups.filter((pk) => pk.active).map((pk) => pk.kind)).toEqual(['fasterRecharge']);
  });

  it('ROGUEDESCENT-T64 a hero with both dash powers finds neither', () => {
    const s = arena();
    s.player.dashStrike = true;
    s.player.fasterRecharge = true;
    rollAndSpawnDrop(s, 5, 5, rollThenAccept(FAST_DASH, 0));
    rollAndSpawnDrop(s, 5, 5, rollThenAccept(DASH_STRIKE, 0));
    expect(activePickupCount(s.pickups)).toBe(0);
  });
});

it('ROGUEDESCENT-T64 no seed drops DASH STRIKE', () => {
  const s = arena();
  for (const seed of [1, 7, 41, 781]) {
    const rng = createRng(seed);
    for (let i = 0; i < 1024; i++) {
      rollAndSpawnDrop(s, 5, 5, rng);
      const pickup = s.pickups.find((pk) => pk.active);
      if (pickup) {
        expect(pickup.kind).not.toBe('dashStrike');
        pickup.active = false;
      }
    }
  }
  expect(s.dropCounts.fasterRecharge).toBeGreaterThan(0);
});

it('ROGUEDESCENT-T64 a chest still offers DASH STRIKE', () => {
  const s = createGameState();
  startNewRun(s, 5);
  const chest = s.chests.find((candidate) => candidate.active)!;
  s.rooms[chest.roomIndex].phase = 'cleared';
  s.player.x = chest.x;
  s.player.y = chest.y;
  updateChests(s);

  const picks = s.pickups.filter((pk) => pk.active);
  expect(picks.map((pk) => pk.kind)).toEqual(['lifesteal', 'dashStrike']);
  expect(picks[0].pairId).toBeGreaterThan(0);
  expect(picks[1].pairId).toBe(picks[0].pairId);
});

it('ROGUEDESCENT-T64 every other roll drops the same as before', () => {
  const s = arena();
  const unlocked = new Set(['freeze', 'fireRate', 'riposte']);
  s.config = { ...BASE_RUN_CONFIG, unlocked };
  const rng = createRng(41);
  const reference = createRng(41);
  const seen = new Set<PickupKind | null>();
  for (let i = 0; i < 8192; i++) {
    const rolled = rollDrop(reference, unlocked);
    // The hero is hurt and owns no powers. Each power roll consumes one scarcity draw.
    if (rolled && rolled !== 'health') reference.next();
    rollAndSpawnDrop(s, 5, 5, rng);
    const pickup = s.pickups.find((pk) => pk.active);
    if (rolled !== 'dashStrike') {
      expect(pickup?.kind ?? null).toBe(rolled);
      seen.add(rolled);
    }
    if (pickup) pickup.active = false;
  }
  expect(seen.size).toBe(17); // 15 other powers, health, and no drop
  expect(rng.next()).toBe(reference.next());
});

describe('Health is unaffected by the level filter', () => {
  it('a health drop while hurt spawns regardless of weapon levels', () => {
    const s = arena(); // health = 1 (hurt)
    s.player.meleeLevel = 3; // maxed weapon must not affect health
    rollAndSpawnDrop(s, 5, 5, seqRng([0, 0])); // rollDrop -> 'health'; no accept draw consumed
    expect(activePickupCount(s.pickups)).toBe(1);
  });
});
