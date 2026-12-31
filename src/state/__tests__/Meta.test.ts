/**
 * META-progression persistence + the pure unlock rules (meta PR1). Mirrors Best.test's
 * localStorage-stub idiom (the node env has none). Pins:
 *   - round-trip: saveMeta → loadMeta is faithful.
 *   - graceful default: absent / corrupt / Safari-private storage → base default, no throw.
 *   - the pure unlock rule: beat the boss → 'freeze' unlocks (idempotent); newlyUnlocked.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyRunResult, defaultMeta, loadMeta, newlyUnlocked, resetMeta, saveMeta, shouldOfferHeat, shouldOfferLean, unlockProgress, UNLOCKS } from '../Meta';
import { HEAT } from '../../utils/constants';

/** Minimal in-memory localStorage stub (node env has none). */
function installStorage(): Map<string, string> {
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string): string | null => (m.has(k) ? (m.get(k) as string) : null),
    setItem: (k: string, v: string): void => void m.set(k, String(v)),
    removeItem: (k: string): void => void m.delete(k),
    clear: (): void => m.clear(),
  });
  return m;
}
function installThrowingStorage(): void {
  const boom = (): never => {
    throw new Error('storage disabled');
  };
  vi.stubGlobal('localStorage', { getItem: boom, setItem: boom, removeItem: boom, clear: boom });
}
function refuseStorageWrites() {
  return vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
    throw new DOMException('storage full', 'QuotaExceededError');
  });
}
afterEach(() => vi.unstubAllGlobals());

describe('Meta — persistence', () => {
  it('defaults to a clean slate when storage is empty', () => {
    installStorage();
    const m = loadMeta();
    expect(m.unlocked).toEqual([]);
    expect(m.stats).toEqual({ deepestDepth: 0, bossKills: 0, cleanBossKills: 0, wildfireKills: 0, highestHeatWin: 0 });
    expect(m.runStart).toBeNull();
    expect(m.heat).toEqual({ hardLabor: 0, swiftDeath: 0, thickSkin: 0, crowd: 0, shortFuse: 0, shieldWall: 0 });
  });

  it('round-trips save → load', () => {
    installStorage();
    const m = { ...defaultMeta(), unlocked: ['freeze'], stats: { deepestDepth: 5, bossKills: 2, cleanBossKills: 0, wildfireKills: 12, highestHeatWin: 0 } };
    saveMeta(m);
    const back = loadMeta();
    expect(back.unlocked).toEqual(['freeze']);
    expect(back.stats).toEqual({ deepestDepth: 5, bossKills: 2, cleanBossKills: 0, wildfireKills: 12, highestHeatWin: 0 });
  });

  it('corrupt JSON → base default (never throws)', () => {
    const store = installStorage();
    store.set('rogue-descent:meta', '{ this is not json');
    expect(loadMeta()).toEqual(defaultMeta());
  });

  it('Safari-private storage → base default; save never throws', () => {
    installThrowingStorage();
    expect(loadMeta()).toEqual(defaultMeta());
    expect(() => saveMeta(defaultMeta())).not.toThrow();
  });

  it('reset clears progress to the default', () => {
    installStorage();
    saveMeta({ ...defaultMeta(), unlocked: ['freeze'] });
    const fresh = resetMeta();
    expect(fresh).toEqual(defaultMeta());
    expect(loadMeta().unlocked).toEqual([]);
  });

  it('ROGUEDESCENT-T13 an unlock stays when the storage is blocked', async () => {
    vi.resetModules();
    const meta = await import('../Meta');
    installThrowingStorage();

    const outcome = { depth: 1, bossDefeated: true, wildfireKills: 0, heat: 0, reachedWinDepth: false };
    const earned = meta.applyRunResult(meta.loadMeta(), outcome);
    meta.saveMeta(earned);
    earned.unlocked.length = 0;

    const nextRun = meta.loadMeta();
    expect(nextRun.unlocked).toEqual(['freeze']);
    expect(meta.shouldOfferLean(nextRun)).toBe(true);
    nextRun.unlocked.length = 0;
    expect(meta.loadMeta().unlocked).toEqual(['freeze']);
  });

  it('ROGUEDESCENT-T13 an unlock stays when the storage is full', async () => {
    vi.resetModules();
    const meta = await import('../Meta');
    installStorage();

    const firstRun = { depth: 1, bossDefeated: true, wildfireKills: 0, heat: 0, reachedWinDepth: false };
    meta.saveMeta(meta.applyRunResult(meta.loadMeta(), firstRun));
    const olderSave = localStorage.getItem('rogue-descent:meta');
    refuseStorageWrites();

    meta.saveMeta(meta.applyRunResult(meta.loadMeta(), { ...firstRun, depth: 3 }));
    expect(localStorage.getItem('rogue-descent:meta')).toBe(olderSave);
    expect(meta.loadMeta().unlocked).toEqual(['armored-chaser', 'freeze']);
  });

  it('ROGUEDESCENT-T13 the next save that works holds everything earned', async () => {
    vi.resetModules();
    const meta = await import('../Meta');
    installStorage();
    const refused = refuseStorageWrites();

    const firstRun = { depth: 1, bossDefeated: true, wildfireKills: 10, heat: 0, reachedWinDepth: false };
    meta.saveMeta(meta.applyRunResult(meta.loadMeta(), firstRun));
    const secondRun = { ...firstRun, depth: 3, wildfireKills: 12 };
    meta.saveMeta(meta.applyRunResult(meta.loadMeta(), secondRun));

    refused.mockRestore();
    const thirdRun = { ...firstRun, bossDefeated: false, wildfireKills: 8 };
    meta.saveMeta(meta.applyRunResult(meta.loadMeta(), thirdRun));

    vi.resetModules();
    const reopened = await import('../Meta');
    const saved = reopened.loadMeta();
    expect(saved.unlocked).toEqual(['armored-chaser', 'fireRate', 'freeze']);
    expect(saved.stats).toEqual({ deepestDepth: 3, bossKills: 2, cleanBossKills: 0, wildfireKills: 30, highestHeatWin: 0 });
    expect(meta.loadMeta()).toEqual(saved);
    const cleared = reopened.resetMeta();
    expect(meta.loadMeta()).toEqual(cleared);
  });

  it('ROGUEDESCENT-T13 a save that worked is read from the storage', async () => {
    vi.resetModules();
    const meta = await import('../Meta');
    installStorage();

    const outcome = { depth: 1, bossDefeated: true, wildfireKills: 0, heat: 0, reachedWinDepth: false };
    const firstSave = meta.applyRunResult(meta.loadMeta(), outcome);
    meta.saveMeta(firstSave);
    expect(meta.loadMeta()).toEqual(firstSave);

    const otherTabSave = meta.applyRunResult(firstSave, { ...outcome, depth: 3 });
    localStorage.setItem('rogue-descent:meta', JSON.stringify(otherTabSave));
    expect(meta.loadMeta()).toEqual(otherTabSave);
  });

  it('ROGUEDESCENT-T13 a first start with blocked storage has nothing unlocked', async () => {
    vi.resetModules();
    const meta = await import('../Meta');
    installThrowingStorage();

    expect(meta.loadMeta()).toEqual(meta.defaultMeta());
  });
});

describe('Meta — unlock rules (pure, no I/O)', () => {
  // Depths are kept BELOW the armored-chaser threshold (3) where a test isolates the
  // boss→freeze rule, so the depth-3 milestone doesn't muddy the assertion.
  it('beating the boss unlocks freeze + counts the kill; depth tracks the max', () => {
    const after = applyRunResult(defaultMeta(), { depth: 1, bossDefeated: true, wildfireKills: 0, heat: 0, reachedWinDepth: false });
    expect(after.unlocked).toContain('freeze');
    expect(after.unlocked).not.toContain('armored-chaser'); // depth 1 < 3
    expect(after.stats.bossKills).toBe(1);
    expect(after.stats.deepestDepth).toBe(1);
  });

  it('hasWon: false by default, set true ONLY on a win (won), then monotonic; a death-at-8 does NOT set it', () => {
    expect(defaultMeta().hasWon).toBe(false);
    // reaching/dying at the win-depth without winning does not set hasWon
    const died = applyRunResult(defaultMeta(), { depth: 8, bossDefeated: false, wildfireKills: 0, heat: 3, reachedWinDepth: true });
    expect(died.hasWon).toBe(false);
    // a true WIN sets it
    const won = applyRunResult(defaultMeta(), { depth: 8, bossDefeated: true, wildfireKills: 0, heat: 3, reachedWinDepth: true, won: true });
    expect(won.hasWon).toBe(true);
    // monotonic: a later non-win run keeps hasWon
    const after = applyRunResult(won, { depth: 2, bossDefeated: false, wildfireKills: 0, heat: 0, reachedWinDepth: false });
    expect(after.hasWon).toBe(true);
  });

  it('a run with NO boss kill (shallow, no wildfire) unlocks nothing', () => {
    const after = applyRunResult(defaultMeta(), { depth: 2, bossDefeated: false, wildfireKills: 0, heat: 0, reachedWinDepth: false });
    expect(after.unlocked).toEqual([]);
    expect(after.stats.deepestDepth).toBe(2);
  });

  it('is idempotent — re-beating the boss keeps freeze unlocked once', () => {
    const a = applyRunResult(defaultMeta(), { depth: 1, bossDefeated: true, wildfireKills: 0, heat: 0, reachedWinDepth: false });
    const b = applyRunResult(a, { depth: 1, bossDefeated: true, wildfireKills: 0, heat: 0, reachedWinDepth: false });
    expect(b.unlocked).toEqual(['freeze']); // not duplicated
    expect(b.stats.bossKills).toBe(2); // still counted
  });

  it('newlyUnlocked reports the diff (for the run-end toast)', () => {
    const before = defaultMeta();
    const after = applyRunResult(before, { depth: 1, bossDefeated: true, wildfireKills: 0, heat: 0, reachedWinDepth: false });
    expect(newlyUnlocked(before, after)).toEqual(['freeze']);
    // No new unlock the second time → empty diff.
    expect(newlyUnlocked(after, applyRunResult(after, { depth: 1, bossDefeated: true, wildfireKills: 0, heat: 0, reachedWinDepth: false }))).toEqual([]);
  });
});

describe('Meta — PR2 milestones (enemy + track dimensions)', () => {
  it('⭐ reaching depth 3 (cumulative) unlocks the ARMORED CHASER; depth 2 does not', () => {
    expect(applyRunResult(defaultMeta(), { depth: 2, bossDefeated: false, wildfireKills: 0, heat: 0, reachedWinDepth: false }).unlocked).not.toContain(
      'armored-chaser',
    );
    expect(applyRunResult(defaultMeta(), { depth: 3, bossDefeated: false, wildfireKills: 0, heat: 0, reachedWinDepth: false }).unlocked).toContain(
      'armored-chaser',
    );
    // Cumulative: a later SHALLOW run keeps it (deepestDepth is the max).
    const deep = applyRunResult(defaultMeta(), { depth: 3, bossDefeated: false, wildfireKills: 0, heat: 0, reachedWinDepth: false });
    expect(applyRunResult(deep, { depth: 1, bossDefeated: false, wildfireKills: 0, heat: 0, reachedWinDepth: false }).unlocked).toContain('armored-chaser');
  });

  it('⭐ 30 CUMULATIVE wildfire kills unlocks FIRE RATE — accrued across runs, not one lucky run', () => {
    // 29 in a single run → not yet.
    const r1 = applyRunResult(defaultMeta(), { depth: 1, bossDefeated: false, wildfireKills: 29, heat: 0, reachedWinDepth: false });
    expect(r1.stats.wildfireKills).toBe(29);
    expect(r1.unlocked).not.toContain('fireRate');
    // +1 next run → crosses 30 cumulatively → unlocked.
    const r2 = applyRunResult(r1, { depth: 1, bossDefeated: false, wildfireKills: 1, heat: 0, reachedWinDepth: false });
    expect(r2.stats.wildfireKills).toBe(30);
    expect(r2.unlocked).toContain('fireRate');
  });

  it('the milestone fn maps a full stats set → the correct unlock set', () => {
    // Boss + depth 5 + 40 wildfire → the corresponding milestones unlock together.
    const all = applyRunResult(defaultMeta(), { depth: 5, bossDefeated: true, wildfireKills: 40, heat: 0, reachedWinDepth: false });
    expect([...all.unlocked].sort()).toEqual(['altar', 'armored-chaser', 'fireRate', 'freeze']);
    // Nothing achieved → empty.
    const none = applyRunResult(defaultMeta(), { depth: 1, bossDefeated: false, wildfireKills: 0, heat: 0, reachedWinDepth: false });
    expect(none.unlocked).toEqual([]);
  });

  it('the catalog covers all three dimensions (one entry per unlockable)', () => {
    expect(UNLOCKS.map((u) => u.id).sort()).toEqual(['altar', 'armored-chaser', 'fireRate', 'fireRate', 'freeze', 'riposte']); // fireRate has 2 paths (milestone + Heat)
  });
});

it('ROGUEDESCENT-T32 reaching floor 5 opens the altar', () => {
  installStorage();
  const outcome = { depth: 4, bossDefeated: false, wildfireKills: 0, heat: 0, reachedWinDepth: false };
  const before = applyRunResult(defaultMeta(), outcome);
  expect(unlockProgress(before).find((row) => row.id === 'altar')).toMatchObject({
    label: 'The Altar', hint: 'Reach depth 5', unlocked: false, current: 4, target: 5, binary: false,
  });
  const after = applyRunResult(before, { ...outcome, depth: 5 });
  expect(newlyUnlocked(before, after)).toEqual(['altar']);
  saveMeta(after);
  expect(loadMeta().unlocked).toContain('altar');
});

describe('Meta — unlockProgress (the surface helper, pure)', () => {
  const byId = (rows: ReturnType<typeof unlockProgress>, id: string) => rows.find((r) => r.id === id)!;

  it('base meta → everything LOCKED, current 0, correct targets', () => {
    const rows = unlockProgress(defaultMeta());
    expect(rows.every((r) => !r.unlocked)).toBe(true);
    expect(rows.every((r) => r.current === 0)).toBe(true);
    expect(byId(rows, 'freeze').target).toBe(1);
    expect(byId(rows, 'armored-chaser').target).toBe(3);
    expect(byId(rows, 'fireRate').target).toBe(30);
    expect(byId(rows, 'freeze').binary).toBe(true);
    expect(byId(rows, 'fireRate').binary).toBe(false);
    // Each row carries its label + description + hint (the catalog copy).
    expect(byId(rows, 'fireRate').label).toBe('Fire Rate');
    expect(byId(rows, 'armored-chaser').hint).toMatch(/depth 3/i);
  });

  it('partial progress → in-progress counts shown, still locked', () => {
    // deepestDepth 2, wildfire 12, no boss — and nothing persisted as unlocked.
    const meta = { ...defaultMeta(), stats: { deepestDepth: 2, bossKills: 0, cleanBossKills: 0, wildfireKills: 12, highestHeatWin: 0 } };
    const rows = unlockProgress(meta);
    expect(byId(rows, 'armored-chaser')).toMatchObject({ unlocked: false, current: 2, target: 3 });
    expect(byId(rows, 'fireRate')).toMatchObject({ unlocked: false, current: 12, target: 30 });
    expect(byId(rows, 'freeze')).toMatchObject({ unlocked: false, current: 0, target: 1 });
  });

  it('reflects the PERSISTED unlocked set (✓ for earned ones)', () => {
    // A real run-end meta: clean boss win + depth 5 + 40 wildfire.
    const meta = applyRunResult(defaultMeta(), {
      depth: 5, bossDefeated: true, cleanBossKill: true, wildfireKills: 40, heat: 0, reachedWinDepth: false,
    });
    expect(unlockProgress(meta).every((r) => r.unlocked)).toBe(true);
  });

  it('current CLAMPS to target (a counted bar never overshoots)', () => {
    const meta = { ...defaultMeta(), stats: { deepestDepth: 9, bossKills: 4, cleanBossKills: 0, wildfireKills: 45, highestHeatWin: 0 } };
    const rows = unlockProgress(meta);
    expect(byId(rows, 'fireRate').current).toBe(30); // 45 clamped to 30
    expect(byId(rows, 'armored-chaser').current).toBe(3); // 9 clamped to 3
    expect(byId(rows, 'freeze').current).toBe(1); // 4 clamped to 1
  });
});

describe('Meta — shouldOfferLean (the L2 run-start card gate, pure)', () => {
  it('a fresh save (nothing unlocked) SUPPRESSES the lean card → today exactly', () => {
    expect(shouldOfferLean(defaultMeta())).toBe(false);
  });

  it('once ANYTHING is unlocked, the lean ritual appears', () => {
    expect(shouldOfferLean({ ...defaultMeta(), unlocked: ['freeze'] })).toBe(true);
  });
});

describe('Meta — L3 HEAT (the reward + the post-win gate, pure)', () => {
  const win = (heat: number, reached: boolean) => ({
    depth: reached ? HEAT.unlockDepth : 1,
    bossDefeated: false,
    wildfireKills: 0,
    heat,
    reachedWinDepth: reached,
  });

  it('a WIN (reached W) records the Heat it was won at; a non-win records nothing', () => {
    const a = applyRunResult(defaultMeta(), win(5, true));
    expect(a.stats.highestHeatWin).toBe(5); // reached W at Heat 5 → recorded
    const b = applyRunResult(defaultMeta(), win(9, false));
    expect(b.stats.highestHeatWin).toBe(0); // did NOT reach W → nothing, even at high Heat
    const c = applyRunResult(a, win(2, true));
    expect(c.stats.highestHeatWin).toBe(5); // monotonic max — a lower-heat win never lowers it
  });

  it('fireRate unlocks via the HEAT path at highestHeatWin >= the threshold (the L3→L1 loop)', () => {
    const below = applyRunResult(defaultMeta(), win(HEAT.fireRateRewardHeat - 1, true));
    expect(below.unlocked).not.toContain('fireRate'); // not yet (and no wildfire kills)
    const at = applyRunResult(defaultMeta(), win(HEAT.fireRateRewardHeat, true));
    expect(at.unlocked).toContain('fireRate'); // the Heat win unlocked it (alternate path)
  });

  it('shouldOfferHeat is SUPPRESSED until the first win (deepestDepth >= W)', () => {
    expect(shouldOfferHeat(defaultMeta())).toBe(false); // fresh → no Heat card
    const stats = (d: number) => ({ ...defaultMeta(), stats: { ...defaultMeta().stats, deepestDepth: d } });
    expect(shouldOfferHeat(stats(HEAT.unlockDepth - 1))).toBe(false);
    expect(shouldOfferHeat(stats(HEAT.unlockDepth))).toBe(true);
  });
});
