import { describe, expect, it } from 'vitest';
import { leanableKinds } from '../../game/Pickup';
import { applyRunResult, defaultMeta, unlockProgress } from '../../state/Meta';
import { oneRowEach } from '../UnlocksOverlay';
import { POWER_TEXT } from '../powerText';

describe('unlocks list', () => {
  it('ROGUEDESCENT-T36 the list says how fire rate opens', () => {
    const meta = applyRunResult(defaultMeta(), {
      depth: 2, bossDefeated: false, wildfireKills: 3, heat: 0, reachedWinDepth: false,
    });
    const rows = oneRowEach(unlockProgress(meta));
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
    const fireRate = rows.find((r) => r.id === 'fireRate')!;
    expect(fireRate.hint).toBe('In one run, kill 5 enemies with fire that CHAIN carried to them. Or reach floor 8 at Heat 2 or more');
    expect(fireRate).toMatchObject({ current: 3, target: 5, unlocked: false });
  });

  it('every power that a run can lean on says what it does', () => {
    for (const k of leanableKinds(new Set(['freeze', 'fireRate']))) expect(POWER_TEXT[k].what.length).toBeGreaterThan(5);
  });
});
