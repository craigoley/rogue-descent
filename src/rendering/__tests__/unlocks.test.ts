import { describe, expect, it } from 'vitest';
import { leanableKinds } from '../../game/Pickup';
import { defaultMeta, unlockProgress } from '../../state/Meta';
import { oneRowEach } from '../UnlocksOverlay';
import { POWER_TEXT } from '../powerText';

describe('unlocks list', () => {
  it('names each unlock once, with every way to earn it', () => {
    const rows = oneRowEach(unlockProgress(defaultMeta()));
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
    const fireRate = rows.find((r) => r.id === 'fireRate')!;
    expect(fireRate.hint).toMatch(/30 enemies/);
    expect(fireRate.hint).toMatch(/Heat/);
  });

  it('every power that a run can lean on says what it does', () => {
    for (const k of leanableKinds(new Set(['freeze', 'fireRate']))) expect(POWER_TEXT[k].what.length).toBeGreaterThan(5);
  });
});
