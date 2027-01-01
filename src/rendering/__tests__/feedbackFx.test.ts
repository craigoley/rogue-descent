import { describe, expect, it } from 'vitest';
import { damageEnemy, meleeAttack } from '../../game/Combat';
import { spawnEnemy } from '../../game/Enemy';
import { createGameState, update } from '../../game/GameState';
import { createIntent } from '../../game/Input';
import { applyPickup } from '../../game/Pickup';
import { createPlayer } from '../../game/Player';
import { buildTestRoom, roomCenter } from '../../game/Room';
import { ENEMY_COMMON, ENEMY_TYPES, PICKUP_POP, SIM_DT, SPAWN, VFX } from '../../utils/constants';
import { bossHitGlow, enemyState, pickupPopScale, shouldCueWildfire, spawnInScale } from '../feedbackFx';

describe('spawnInScale (B) — enemy spawn scale-in (ease-out 0→full)', () => {
  it('starts at 0 the instant of spawn (timer full)', () => {
    expect(spawnInScale(SPAWN.scaleInDuration)).toBeCloseTo(0, 5);
  });

  it('reaches full (1) when the timer elapses', () => {
    expect(spawnInScale(0)).toBeCloseTo(1, 5);
  });

  it('is EASE-OUT: most of the size lands early (>50% by the time 30% elapsed)', () => {
    // 30% elapsed → timerRemaining = 0.7 * duration. easeOutQuad(0.3) = 1-0.49 = 0.51.
    const at30pct = spawnInScale(SPAWN.scaleInDuration * 0.7);
    expect(at30pct).toBeGreaterThan(0.5);
  });

  it('is monotonic non-decreasing as the timer counts down', () => {
    let prev = -1;
    for (let r = SPAWN.scaleInDuration; r >= 0; r -= SPAWN.scaleInDuration / 20) {
      const s = spawnInScale(r);
      expect(s).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = s;
    }
  });

  it('clamps below 0 / above duration to the [0,1] endpoints', () => {
    expect(spawnInScale(SPAWN.scaleInDuration * 2)).toBeCloseTo(0, 5); // before start
    expect(spawnInScale(-1)).toBeCloseTo(1, 5); // past the end
  });
});

describe('pickupPopScale (C) — on-collect pop (up-overshoot then collapse to 0)', () => {
  it('starts at full size (1) on the collect frame', () => {
    expect(pickupPopScale(PICKUP_POP.popDuration)).toBeCloseTo(1, 5);
  });

  it('overshoots above 1 during the up-phase', () => {
    const upPeakTimer = PICKUP_POP.popDuration * (1 - PICKUP_POP.popUpFrac); // end of up-phase
    expect(pickupPopScale(upPeakTimer)).toBeCloseTo(1 + PICKUP_POP.popOvershoot, 5);
  });

  it('collapses to ~0 as the timer ends (absorbed)', () => {
    expect(pickupPopScale(0)).toBeCloseTo(0, 5);
  });
});

describe('shouldCueWildfire (A) — once-per-run discovery cue decision', () => {
  it('fires on the FIRST wildfire kill (0→1, not yet cued)', () => {
    expect(shouldCueWildfire(0, 1, false)).toBe(true);
  });

  it('does NOT fire again once cued (the build keeps triggering wildfire)', () => {
    expect(shouldCueWildfire(1, 2, true)).toBe(false);
    expect(shouldCueWildfire(5, 9, true)).toBe(false);
  });

  it('does NOT fire on a no-change frame (no new kill)', () => {
    expect(shouldCueWildfire(3, 3, false)).toBe(false);
  });

  it('does NOT fire on a run-reset frame (counter drops to 0 → no spurious cue)', () => {
    // New run: wildfireKills resets 0; the caller re-arms `cued` off this same edge.
    expect(shouldCueWildfire(7, 0, true)).toBe(false);
    expect(shouldCueWildfire(7, 0, false)).toBe(false);
  });

  it('re-arms across runs: after reset (cued cleared by caller), the next first kill cues again', () => {
    expect(shouldCueWildfire(0, 1, false)).toBe(true); // run 2's first wildfire kill
  });
});

describe('bossHitGlow: a landed hit on the boss', () => {
  it('glows brighter than its attack warning at impact, but weaker than a flat white flash', () => {
    expect(bossHitGlow(ENEMY_COMMON.flash)).toBeGreaterThan(VFX.stateEmissive);
    expect(bossHitGlow(ENEMY_COMMON.flash)).toBeLessThan(VFX.invulnEmissive);
  });

  it('is below the attack warning again halfway, and gone at the end', () => {
    expect(bossHitGlow(ENEMY_COMMON.flash / 2)).toBeLessThan(VFX.stateEmissive / 2);
    expect(bossHitGlow(0)).toBe(0);
  });
});

describe('enemyState: combat colours', () => {
  function ghoulArena() {
    const state = createGameState();
    state.room = buildTestRoom();
    state.spawn = roomCenter(state.room);
    state.player = createPlayer(state.spawn.x, state.spawn.y);
    state.rooms = [];
    state.activeRoom = -1;
    for (const enemy of state.enemies) enemy.active = false;
    spawnEnemy(state.enemies, state.player.x + 1, state.player.y);
    const ghoul = state.enemies[0];
    const intent = createIntent();
    return { state, ghoul, step: () => update(state, intent, SIM_DT) };
  }

  function expectEffectDuringWindUp(power: 'burn' | 'freeze', tint: 'burning' | 'frozen') {
    const { state, ghoul, step } = ghoulArena();
    applyPickup(state.player, power);
    damageEnemy(ghoul, 1, 1, 0, 0, state);
    const timer = power === 'burn' ? 'burnTimer' : 'slowTimer';

    const entrySteps = Math.ceil(state.hitstopTimer / SIM_DT) + 2;
    for (let i = 0; i < entrySteps && ghoul.phase === 'chase'; i++) step();
    expect(ghoul.phase).toBe('telegraph');
    expect(ghoul.timer).toBe(ENEMY_TYPES.chaser.telegraph);

    const windUpSteps = Math.ceil(ENEMY_TYPES.chaser.telegraph / SIM_DT) + 1;
    for (let i = 0; i < windUpSteps && ghoul.phase === 'telegraph'; i++) {
      expect(ghoul[timer]).toBeGreaterThan(0);
      expect(enemyState(ghoul)).toBe('windUp');
      step();
    }
    expect(ghoul.phase).toBe('strike');
    const health = state.player.health;
    step();
    expect(state.player.health).toBeLessThan(health);
    expect(ghoul[timer]).toBeGreaterThan(0);
    expect(enemyState(ghoul)).toBe(tint);
  }

  it('ROGUEDESCENT-T41 a burning enemy shows its wind-up', () => {
    expectEffectDuringWindUp('burn', 'burning');
  });

  it('ROGUEDESCENT-T41 a frozen enemy shows its wind-up', () => {
    expectEffectDuringWindUp('freeze', 'frozen');
  });

  it('ROGUEDESCENT-T41 fire and ice show between the blows', () => {
    const burning = ghoulArena();
    const frozen = ghoulArena();
    expect(enemyState(burning.ghoul)).toBe('rest');
    applyPickup(burning.state.player, 'burn');
    applyPickup(frozen.state.player, 'freeze');
    damageEnemy(burning.ghoul, 1, 1, 0, 0, burning.state);
    damageEnemy(frozen.ghoul, 1, 1, 0, 0, frozen.state);
    expect(enemyState(burning.ghoul)).toBe('burning');
    expect(enemyState(frozen.ghoul)).toBe('frozen');
  });

  it('ROGUEDESCENT-T41 a stunned enemy looks stunned', () => {
    const { state, ghoul, step } = ghoulArena();
    step();
    expect(ghoul.phase).toBe('telegraph');
    const windUpTimer = ghoul.timer;
    applyPickup(state.player, 'knockback');
    applyPickup(state.player, 'knockback');
    meleeAttack(state, 1, 0);

    const flashSteps = Math.ceil((state.hitstopTimer + ENEMY_COMMON.flash) / SIM_DT) + 2;
    for (let i = 0; i < flashSteps && ghoul.flashTimer > 0; i++) step();
    expect(ghoul.flashTimer).toBe(0);
    expect(ghoul.stunTimer).toBeGreaterThan(0);
    expect(ghoul.phase).toBe('telegraph');
    expect(ghoul.timer).toBe(windUpTimer);
    expect(enemyState(ghoul)).toBe('stunned');
  });
});
