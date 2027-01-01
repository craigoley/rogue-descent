import { Mesh, Scene, type MeshBasicMaterial, type RingGeometry } from 'three';
import { expect, it } from 'vitest';
import { createGameState, startNewRun, update, type GameState } from '../../game/GameState';
import { createIntent } from '../../game/Input';
import { applyPickup } from '../../game/Pickup';
import { dashReadiness, dashRechargeProgress, updatePlayer } from '../../game/Player';
import { DASH_RING, DESCENT, SIM_DT } from '../../utils/constants';
import { DashRing } from '../DashRing';

function setup() {
  const state = createGameState();
  const scene = new Scene();
  const ring = new DashRing(scene);
  const group = scene.children[0];
  const [track, fill] = group.children as Mesh<RingGeometry, MeshBasicMaterial>[];
  ring.sync(state, 1, SIM_DT);
  return { state, ring, group, track, fill };
}

function step(state: GameState, dash = false): void {
  const intent = createIntent();
  intent.dash = dash;
  updatePlayer(state.player, intent, SIM_DT, state.room);
}

it('ROGUEDESCENT-T37 the ring fills while the dash comes back', () => {
  const { state, ring, group, track, fill } = setup();
  step(state, true);
  ring.sync(state, 0.25, SIM_DT);
  expect(group.visible).toBe(true);
  expect(track.geometry.index?.count).toBe(DASH_RING.segments * 6);
  expect(fill.geometry.drawRange).toEqual({ start: 0, count: 0 });
  const { prevX, prevY, x, y } = state.player;
  expect(x !== prevX || y !== prevY).toBe(true);
  expect(group.position.x).toBeCloseTo(prevX * 0.75 + x * 0.25);
  expect(group.position.z).toBeCloseTo(prevY * 0.75 + y * 0.25);
  expect(group.position.y).toBe(DASH_RING.height);

  for (let i = 0; i < 17; i++) step(state);
  ring.sync(state, 1, SIM_DT);
  expect(dashRechargeProgress(state.player)).toBeCloseTo(17 / 96);
  expect(fill.geometry.drawRange.count).toBe(Math.floor(DASH_RING.segments * 17 / 96) * 6);

  for (let i = 0; i < 20; i++) step(state);
  ring.sync(state, 1, SIM_DT);
  expect(dashRechargeProgress(state.player)).toBeCloseTo(37 / 96);
  expect(fill.geometry.drawRange.count).toBe(Math.floor(DASH_RING.segments * 37 / 96) * 6);
});

it('ROGUEDESCENT-T37 the full ring means a dash is there', () => {
  for (const fast of [false, true]) {
    const { state, ring, group, track, fill } = setup();
    if (fast) applyPickup(state.player, 'fasterRecharge');
    step(state, true);
    const fullCount = fill.geometry.index!.count;
    const rechargeSteps = fast ? 58 : 97;
    for (let i = 0; i < rechargeSteps; i++) {
      ring.sync(state, 1, SIM_DT);
      expect(dashReadiness(state.player)).toBeLessThan(1);
      expect(fill.geometry.drawRange.count).toBeLessThan(fullCount);
      step(state);
    }
    ring.sync(state, 1, SIM_DT);
    expect(state.player.dashCharges).toBe(1);
    expect(dashReadiness(state.player)).toBe(1);
    expect(group.visible).toBe(true);
    expect(fill.geometry.drawRange.count).toBe(fullCount);
    expect(fill.material.opacity).toBe(DASH_RING.fillOpacity);

    ring.sync(state, 1, DASH_RING.readyHold / 2);
    expect(fill.material.opacity).toBe(DASH_RING.fillOpacity);
    ring.sync(state, 1, (DASH_RING.readyHold + DASH_RING.fadeTime) / 2);
    expect(group.visible).toBe(true);
    expect(fill.geometry.drawRange.count).toBe(fullCount);
    expect(track.material.opacity).toBeCloseTo(DASH_RING.trackOpacity / 2);
    expect(fill.material.opacity).toBeCloseTo(DASH_RING.fillOpacity / 2);
    ring.sync(state, 1, DASH_RING.fadeTime);
    expect(group.visible).toBe(false);
  }
});

it('ROGUEDESCENT-T37 the ring waits for the last dash', () => {
  const { state, ring, group, fill } = setup();
  applyPickup(state.player, 'extraCharge');
  step(state, true);
  ring.sync(state, 1, SIM_DT);
  expect(state.player.dashCharges).toBe(1);
  expect(group.visible).toBe(false);

  for (let i = 0; i < 20; i++) step(state);
  ring.sync(state, 1, SIM_DT);
  expect(dashRechargeProgress(state.player)).toBeCloseTo(20 / 96);
  expect(dashReadiness(state.player)).toBe(1);
  expect(group.visible).toBe(false);

  step(state, true);
  ring.sync(state, 1, SIM_DT);
  expect(state.player.dashCharges).toBe(0);
  expect(group.visible).toBe(true);
  expect(fill.geometry.drawRange.count).toBe(Math.floor(DASH_RING.segments * 21 / 96) * 6);

  applyPickup(state.player, 'extraCharge');
  expect(dashRechargeProgress(state.player)).toBe(0);
});

it('ROGUEDESCENT-T37 the dash comes back as fast as before', () => {
  for (const fast of [false, true]) {
    const { state } = setup();
    if (fast) applyPickup(state.player, 'fasterRecharge');
    step(state, true);
    for (let i = 0; i < 20; i++) step(state);
    step(state, true);
    expect(state.player.dashCharges).toBe(0);
    expect(state.player.dashTimer).toBe(0);
    expect(state.player.iframeTimer).toBe(0);

    const rechargeSteps = fast ? 58 : 97;
    for (let i = 21; i < rechargeSteps - 1; i++) step(state);
    expect(state.player.dashCharges).toBe(0);
    step(state);
    expect(state.player.dashCharges).toBe(1);
    step(state, true);
    expect(state.player.dashCharges).toBe(0);
    expect(state.player.dashTimer).toBeGreaterThan(0);
  }
});

it('ROGUEDESCENT-T37 no ring while a dash is there', () => {
  const { state, ring, group } = setup();
  expect(group.visible).toBe(false);

  // Leave a live recharge on screen as the player takes the stairs.
  step(state, true);
  for (let i = 0; i < 20; i++) step(state);
  ring.sync(state, 1, SIM_DT);
  expect(group.visible).toBe(true);
  const depth = state.run.depth;
  state.bossDefeated = true;
  state.player.x = state.stairs.x = state.spawn.x;
  state.player.y = state.stairs.y = state.spawn.y;
  state.stairs.held = DESCENT.holdSec;
  update(state, createIntent(), SIM_DT);
  expect(state.run.depth).toBe(depth + 1);
  ring.sync(state, 1, SIM_DT);
  expect(group.visible).toBe(false);

  step(state, true);
  ring.sync(state, 1, SIM_DT);
  expect(group.visible).toBe(true);
  startNewRun(state, state.seed);
  ring.sync(state, 1, SIM_DT);
  expect(group.visible).toBe(false);

  step(state, true);
  ring.sync(state, 1, SIM_DT);
  expect(group.visible).toBe(true);
  state.player.health = 0;
  update(state, createIntent(), SIM_DT);
  expect(state.player.alive).toBe(false);
  ring.sync(state, 1, SIM_DT);
  expect(group.visible).toBe(false);
});
