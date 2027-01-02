import { expect, it } from 'vitest';
import { attacksFor, type BossGimmick } from '../../game/Boss';
import { BOSS_NAME, bossTip } from '../foeText';

const glowTip = 'Only its glowing side can be hurt';
const swingTip = 'Your sword can stop its long swing';

it('ROGUEDESCENT-T57 the bar says that the sword can stop the long swing', () => {
  expect(bossTip('knockback', 3, false, 1, false)).toBe(swingTip);
  expect(bossTip('final', 8, false, 1, false)).toBe(swingTip);
});

it('ROGUEDESCENT-T57 the line comes once the glowing side was found', () => {
  expect(bossTip('knockback', 2, false, 1, false)).toBe(glowTip);
  expect(bossTip('knockback', 2, true, 1, false)).toBe(swingTip);
});

it('ROGUEDESCENT-T57 the line goes once a swing was stopped', () => {
  expect(bossTip('knockback', 2, true, 1, true)).toBe(glowTip);
  expect(bossTip('knockback', 3, true, 1, true)).toBe('');
  expect(bossTip('final', 8, true, 1, true)).toBe('');
});

it('ROGUEDESCENT-T57 the glowing side is still explained first', () => {
  for (const gimmick of Object.keys(BOSS_NAME) as BossGimmick[]) {
    expect(bossTip(gimmick, 1, false, 1, false)).toBe(glowTip);
    expect(bossTip(gimmick, 2, false, 1, false)).toBe(glowTip);
  }
});

it('ROGUEDESCENT-T57 the line never promises what the sword cannot do', () => {
  for (const gimmick of Object.keys(BOSS_NAME) as BossGimmick[]) {
    expect(bossTip(gimmick, 2, true, 0, false)).toBe(glowTip);
    expect(bossTip(gimmick, 3, true, 0, false)).toBe('');
    const interruptible = [...attacksFor(gimmick, false), ...attacksFor(gimmick, true)]
      .some((attack) => attack.interruptible);
    if (!interruptible) {
      expect(bossTip(gimmick, 2, true, 1, false)).toBe(glowTip);
      expect(bossTip(gimmick, 3, true, 1, false)).toBe('');
    }
  }
});
