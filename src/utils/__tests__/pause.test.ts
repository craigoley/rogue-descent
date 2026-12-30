import { expect, test } from 'vitest';
import { createIntent } from '../../game/Input';
import { dropPresses, simTime } from '../pause';

test('ROGUEDESCENT-T7 an open menu gives the fight no time', () => {
  expect(simTime(0.025, true)).toBe(0);
});

test('ROGUEDESCENT-T7 a dash or a swing pressed in a menu is dropped', () => {
  const held = { moveX: 1, moveY: -1, aimX: -1, aimY: 1, ranged: true };
  const intent = { ...createIntent(), ...held, dash: true, melee: true };

  dropPresses(intent);

  expect(intent).toEqual({ ...held, dash: false, melee: false });
});

test('ROGUEDESCENT-T7 without a menu the fight gets the whole frame', () => {
  expect(simTime(0.025, false)).toBe(0.025);
});
