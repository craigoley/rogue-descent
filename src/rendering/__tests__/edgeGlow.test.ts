import { expect, it } from 'vitest';
import { damagePlayer } from '../../game/Combat';
import { createGameState } from '../../game/GameState';
import { createIntent } from '../../game/Input';
import { applyPickup } from '../../game/Pickup';
import { createPlayer, updatePlayer } from '../../game/Player';
import { edgeGlow } from '../edgeGlow';

it('ROGUEDESCENT-T43 the edge glows more as health runs out', () => {
  const player = createPlayer(0, 0);
  for (const [health, opacity] of [[40, 0], [35, 0.1125], [30, 0.225], [25, 0.3375], [20, 0.45], [10, 0.45]]) {
    player.health = health;
    expect(edgeGlow(player, false)).toBeCloseTo(opacity, 6);
  }

  player.health = 25;
  applyPickup(player, 'health');
  expect(edgeGlow(player, false)).toBe(0);
});

it('ROGUEDESCENT-T43 the glow counts the larger health of MAX HP', () => {
  const state = createGameState();
  const player = state.player;
  applyPickup(player, 'maxHp');
  damagePlayer(player, 74.75, state);
  updatePlayer(player, createIntent(), 0.1, state.room);

  expect(player.health).toBe(40.25); // 35% of 115 HP
  expect(edgeGlow(player, false)).toBeCloseTo(0.1125, 6);
});

it('ROGUEDESCENT-T43 a hit still shows over the glow', () => {
  const state = createGameState();
  const player = state.player;
  player.health = 35;
  damagePlayer(player, 10, state);

  expect(edgeGlow(player, false)).toBeCloseTo(0.6875, 6);
  expect(edgeGlow(player, true)).toBeCloseTo(0.4875, 6);
  updatePlayer(player, createIntent(), 0.1, state.room);
  expect(edgeGlow(player, false)).toBeCloseTo(0.3375, 6);
});

it('ROGUEDESCENT-T43 reduce motion keeps the glow of low health', () => {
  const player = createPlayer(0, 0);
  player.health = 25;
  expect(edgeGlow(player, true)).toBeCloseTo(0.3375, 6);
  expect(edgeGlow(player, true)).toBe(edgeGlow(player, false));
});

it('ROGUEDESCENT-T43 a hit at good health flashes as before', () => {
  const state = createGameState();
  const player = state.player;
  const intent = createIntent();
  damagePlayer(player, 18, state);
  expect(edgeGlow(player, false)).toBe(0.35);
  expect(edgeGlow(player, true)).toBe(0.15);

  updatePlayer(player, intent, 0.05, state.room);
  expect(edgeGlow(player, false)).toBe(0.175);
  expect(edgeGlow(player, true)).toBe(0.075);

  updatePlayer(player, intent, 0.05, state.room);
  expect(edgeGlow(player, false)).toBe(0);
  expect(edgeGlow(player, true)).toBe(0);
});

it('ROGUEDESCENT-T43 a healthy hero has a clear screen', () => {
  const player = createPlayer(0, 0);
  expect(edgeGlow(player, false)).toBe(0);
  player.health = 41;
  expect(edgeGlow(player, false)).toBe(0);
  expect(edgeGlow(player, true)).toBe(0);
});
