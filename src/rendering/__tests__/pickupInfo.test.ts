import { describe, expect, it } from 'vitest';
import type { Pickup } from '../../game/Pickup';
import { openChoice } from '../PickupInfo';
import { POWER_TEXT } from '../powerText';

const pick = (over: Partial<Pickup>): Pickup =>
  ({ active: true, x: 0, y: 0, kind: 'burn', pairId: 3, collected: false, spawnGrace: 0, ...over }) as Pickup;

describe('openChoice', () => {
  it('orders the two picks as they stand on the turned screen', () => {
    // Screen-right is +x and -y.
    const left = pick({ x: 4, y: 6, kind: 'burn' });
    const right = pick({ x: 6, y: 4, kind: 'crit' });
    expect(openChoice([right, left])).toEqual([left, right]);
    expect(openChoice([left, right])).toEqual([left, right]);
  });

  it('is closed once one of the two is taken', () => {
    expect(openChoice([pick({ active: false }), pick({ x: 2 })])).toBeNull();
  });

  it('does not pair picks of different choices, or single drops', () => {
    expect(openChoice([pick({ pairId: 1 }), pick({ pairId: 2 })])).toBeNull();
    expect(openChoice([pick({ pairId: -1 }), pick({ pairId: -1 })])).toBeNull();
  });
});

describe('POWER_TEXT', () => {
  it('fits a card on a small phone: a short name and one short sentence', () => {
    for (const { name, what } of Object.values(POWER_TEXT)) {
      expect(name.length).toBeLessThanOrEqual(11);
      expect(what.length).toBeLessThanOrEqual(36);
    }
  });
});
