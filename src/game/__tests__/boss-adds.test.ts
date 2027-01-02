/**
 * Boss gimmick #2 — ADDS (Phase 8). Pins the contract:
 *   - SUMMON spawns a FINITE wave of weak adds in a line (pierce-friendly),
 *     tagged to the boss room, deterministically.
 *   - GATED re-summon: no new wave while one is alive (no instant respawn / drip).
 *   - The adds boss summons in its only phase or in phase 2 of a two-phase fight.
 *     The positioning boss never summons.
 *   - THE KEY GATING TEST: the boss's DEATH clears the room EVEN WITH adds alive
 *     (adds despawn) and opens descent — adds aren't a kill-everything grind, and
 *     despawned adds aren't counted as kills / don't roll drops.
 *   - Pool capacity: boss + wave <= POOL.enemies; summon respects a full pool.
 */
import { describe, expect, it } from 'vitest';
import { createGameState, startNewRun, update, consumeBossSummon, type GameState } from '../GameState';
import { createIntent } from '../Input';
import { spawnEnemy, roomEnemyCount, activeEnemyCount } from '../Enemy';
import { createBossState, updateBoss } from '../Boss';
import { damageEnemy } from '../Combat';
import { bossGimmickForDepth, bossPhasesForDepth } from '../Difficulty';
import { BOSS, DESCENT, ENEMY_TYPES, POOL, ROOM_KINDS, SIM_DT } from '../../utils/constants';
import { placeInRoom as enterRoom } from './l1-harness';

const DT = SIM_DT;
const idle = createIntent;
const SCRATCH = { x: 0, y: 0 };

/** A state with one boss spawned at (bx,by), tagged to bossRoom, with companion
 *  state for `depth`. Pool otherwise empty. */
function withBoss(depth: number, bx = 20, by = 20): { s: GameState; e: GameState['enemies'][number] } {
  const s = createGameState();
  for (const en of s.enemies) en.active = false;
  s.bossRoom = 1;
  spawnEnemy(s.enemies, bx, by, depth, 'boss', s.bossRoom);
  const slot = s.enemies.findIndex((en) => en.active && en.type === 'boss');
  s.boss = createBossState(slot, depth);
  return { s, e: s.enemies[slot] };
}

/** Force the boss into a SUMMON strike this tick (adds gimmick, phase 2, the
 *  SUMMON entry of [SLAM, SUMMON]) with the player along +x for a known line.
 *  Drives the FULL signal path: updateBoss RECORDS the request, then
 *  consumeBossSummon performs the spawn (exactly as `update` does). */
function fireSummon(s: GameState, e: GameState['enemies'][number]): void {
  const boss = s.boss!;
  boss.gimmick = 'adds';
  boss.outerPhase = 2;
  boss.attackCursor = 1; // index 1 of [SLAM, SUMMON] -> SUMMON
  e.health = boss.maxHealth;
  e.phase = 'strike';
  e.struck = false;
  e.timer = 1;
  s.player.x = e.x + 5;
  s.player.y = e.y;
  const dx = s.player.x - e.x;
  const dy = s.player.y - e.y;
  updateBoss(e, s, DT, dx, dy, Math.hypot(dx, dy), SCRATCH);
  consumeBossSummon(s); // the spawn side-effect (GameState owns it)
}

const addsOf = (s: GameState) => s.enemies.filter((e) => e.active && e.type === 'bossadd');

describe('SUMMON — finite, line-shaped, deterministic wave', () => {
  it('spawns exactly BOSS.summon.count adds, tagged to the boss room', () => {
    const { s, e } = withBoss(4);
    fireSummon(s, e);
    const adds = addsOf(s);
    expect(adds).toHaveLength(BOSS.summon.count);
    expect(adds.every((a) => a.roomIndex === s.bossRoom)).toBe(true);
    expect(adds.every((a) => a.type === 'bossadd')).toBe(true);
  });

  it('places the wave in a LINE on the boss->player axis (pierce-friendly), deterministic', () => {
    const { s, e } = withBoss(4, 20, 20); // player at +x -> line runs along +x
    fireSummon(s, e);
    const adds = addsOf(s).sort((a, b) => a.x - b.x);
    for (let k = 0; k < adds.length; k++) {
      expect(adds[k].x).toBeCloseTo(20 + BOSS.summon.lineOffset + k * BOSS.summon.lineSpacing, 9);
      expect(adds[k].y).toBeCloseTo(20, 9); // colinear -> one pierce shot can skewer them
    }
  });
});

describe('SUMMON signal — boss records intent, GameState performs the spawn', () => {
  it('updateBoss RECORDS pendingSummon without spawning; consume spawns + clears it', () => {
    const { s, e } = withBoss(4);
    s.boss!.gimmick = 'adds';
    s.boss!.outerPhase = 2;
    s.boss!.attackCursor = 1; // SUMMON
    e.health = s.boss!.maxHealth;
    e.phase = 'strike';
    e.struck = false;
    e.timer = 1;
    s.player.x = e.x + 5;
    s.player.y = e.y;
    updateBoss(e, s, DT, 5, 0, 5, SCRATCH);

    // The strike only RECORDED intent — Boss spawned nothing (no spawnEnemy import).
    expect(s.boss!.pendingSummon).not.toBeNull();
    expect(s.boss!.pendingSummon!.count).toBe(BOSS.summon.count);
    expect(addsOf(s)).toHaveLength(0);

    // GameState consumes the request: spawns the wave, then clears it.
    consumeBossSummon(s);
    expect(addsOf(s)).toHaveLength(BOSS.summon.count);
    expect(s.boss!.pendingSummon).toBeNull();
  });

  it('the gated guard records NO request while a wave is alive', () => {
    const { s, e } = withBoss(4);
    fireSummon(s, e); // a wave of 3 is now alive
    expect(addsOf(s)).toHaveLength(BOSS.summon.count);
    // A second SUMMON strike while the wave lives must not even record a request.
    s.boss!.attackCursor = 1;
    e.phase = 'strike';
    e.struck = false;
    e.timer = 1;
    updateBoss(e, s, DT, 5, 0, 5, SCRATCH);
    expect(s.boss!.pendingSummon).toBeNull();
  });
});

describe('GATED re-summon — never more than one wave alive', () => {
  it('a second summon while the wave lives is a no-op', () => {
    const { s, e } = withBoss(4);
    fireSummon(s, e);
    expect(addsOf(s)).toHaveLength(BOSS.summon.count);
    fireSummon(s, e); // wave still alive -> gated
    expect(addsOf(s)).toHaveLength(BOSS.summon.count); // NOT doubled
  });

  it('re-summons once the previous wave is cleared', () => {
    const { s, e } = withBoss(4);
    fireSummon(s, e);
    for (const a of addsOf(s)) a.active = false; // player cleared the wave
    fireSummon(s, e);
    expect(addsOf(s)).toHaveLength(BOSS.summon.count); // a fresh wave
  });
});

describe('Summon gating by gimmick and phase', () => {
  it.each([2, 5])('the adds boss on depth %i uses the correct phase-1 table', (depth) => {
    const { s, e } = withBoss(depth);
    expect(s.boss!.gimmick).toBe('adds');
    expect(s.boss!.phases).toBe(depth === 2 ? 1 : 2);
    s.player.x = e.x + 3;
    s.player.y = e.y;
    for (let i = 0; i < 600; i++) {
      s.player.health = 100;
      const dx = s.player.x - e.x;
      const dy = s.player.y - e.y;
      updateBoss(e, s, DT, dx, dy, Math.hypot(dx, dy), SCRATCH);
      consumeBossSummon(s);
    }
    expect(s.boss!.outerPhase).toBe(1);
    expect(addsOf(s)).toHaveLength(depth === 2 ? BOSS.summon.count : 0);
  });

  it('a POSITIONING boss never summons (no SUMMON in its table)', () => {
    const { s, e } = withBoss(4); // depth 4: positioning, two-phase (depth 3 is now knockback)
    expect(s.boss!.gimmick).toBe('positioning');
    s.boss!.outerPhase = 2; // even in phase 2
    e.phase = 'strike';
    e.struck = false;
    e.timer = 1;
    s.player.x = e.x + 5;
    s.player.y = e.y;
    updateBoss(e, s, DT, 5, 0, 5, SCRATCH);
    expect(s.boss!.pendingSummon).toBeNull(); // no request recorded
    consumeBossSummon(s);
    expect(addsOf(s)).toHaveLength(0);
  });

  it('standalone bosses default to the depth rotation and phase counts', () => {
    expect(bossGimmickForDepth(1)).toBe('positioning');
    expect(bossGimmickForDepth(2)).toBe('adds');
    expect(bossPhasesForDepth(2)).toBe(1);
    expect(bossGimmickForDepth(3)).toBe('knockback');
    expect(bossGimmickForDepth(4)).toBe('positioning');
    expect(bossGimmickForDepth(5)).toBe('adds');
    expect(bossPhasesForDepth(5)).toBe(2);
  });
});

describe('Pool capacity', () => {
  it('boss + a full wave fits in POOL.enemies', () => {
    expect(1 + BOSS.summon.count).toBeLessThanOrEqual(POOL.enemies);
  });

  it('summon respects a full pool (spawnEnemy false handled, no overflow/throw)', () => {
    const { s, e } = withBoss(4);
    // Fill every remaining slot so the summon can spawn at most a couple.
    let guard = 0;
    while (activeEnemyCount(s.enemies) < POOL.enemies && guard++ < POOL.enemies) {
      spawnEnemy(s.enemies, 1, 1, 1, 'chaser', 99); // foreign filler
    }
    expect(activeEnemyCount(s.enemies)).toBe(POOL.enemies);
    expect(() => fireSummon(s, e)).not.toThrow();
    expect(activeEnemyCount(s.enemies)).toBe(POOL.enemies); // never exceeds the pool
  });
});

/** Place the player on a guaranteed ROOM-BODY (non-corridor) cell of room `i`. */
function placeInRoom(s: GameState, i: number): void {
  const r = s.rooms[i].rect;
  const room = s.room;
  for (let ty = r.y; ty < r.y + r.h; ty++) {
    for (let tx = r.x; tx < r.x + r.w; tx++) {
      if (room.corridor?.[ty * room.tilesX + tx]) continue;
      s.player.x = (tx + 0.5) * room.tileSize;
      s.player.y = (ty + 0.5) * room.tileSize;
      return;
    }
  }
  s.player.x = (r.x + r.w / 2) * room.tileSize;
  s.player.y = (r.y + r.h / 2) * room.tileSize;
}

describe('KEY GATING — boss death clears the room even with adds alive', () => {
  it('despawns the wave on boss death, clears the room, opens descent; adds not counted', () => {
    const s = createGameState();
    const bossRoom = s.bossRoom;
    for (let i = 1; i < s.rooms.length; i++) if (i !== bossRoom) s.rooms[i].phase = 'cleared';

    // Activate the boss room (spawns the boss via the real encounter path).
    placeInRoom(s, bossRoom);
    update(s, idle(), DT);
    expect(s.boss).not.toBeNull();
    const bossE = s.enemies[s.boss!.slot];

    // Simulate a live summoned wave (3 adds tagged to the boss room).
    for (let k = 0; k < BOSS.summon.count; k++) {
      expect(spawnEnemy(s.enemies, bossE.x + 2 + k, bossE.y, s.run.depth, 'bossadd', bossRoom)).toBe(true);
    }
    expect(roomEnemyCount(s.enemies, bossRoom)).toBe(1 + BOSS.summon.count); // boss + adds
    expect(s.rooms[bossRoom].phase).toBe('active'); // not cleared while boss lives

    // Park the player away so the clear frame doesn't auto-descend; record tallies.
    s.player.x = s.spawn.x;
    s.player.y = s.spawn.y;
    const kills0 = s.run.kills;
    const pickups0 = activePickups(s);

    // Kill the boss outright (vulnerable-side hit so the shield doesn't block).
    s.boss!.vulnerableAngle = 0; // weak side faces +x; hit from +x => kbDir (-1,0)
    damageEnemy(bossE, bossE.health, -1, 0, 0, s);
    expect(bossE.active).toBe(false);
    s.hitstopTimer = 0; // skip the impact freeze so this frame runs the despawn (not testing hitstop)

    update(s, idle(), DT); // boss-death frame: despawn adds -> room clears

    expect(addsOf(s)).toHaveLength(0); // wave despawned
    expect(s.boss).toBeNull();
    expect(roomEnemyCount(s.enemies, bossRoom)).toBe(0);
    expect(s.rooms[bossRoom].phase).toBe('cleared'); // cleared on BOSS death
    expect(s.stairs.active).toBe(true); // descent opens (all rooms cleared)
    expect(s.stairs.roomIndex).toBe(bossRoom);

    update(s, idle(), DT); // a follow-up frame to surface any deferred counting
    // The 3 despawned adds were NOT counted as kills and rolled NO drops.
    expect(s.run.kills).toBe(kills0);
    expect(activePickups(s)).toBe(pickups0);

    // Drain the brief boss-death celebration hit-stop before stepping on the stairs.
    while (s.hitstopTimer > 0) update(s, idle(), DT);
    // And stepping on the pinned stairs descends.
    s.player.x = s.stairs.x;
    s.player.y = s.stairs.y;
    s.stairs.held = DESCENT.holdSec;
    update(s, idle(), DT);
    expect(s.run.depth).toBe(2);
  });
});

const activePickups = (s: GameState): number => s.pickups.filter((p) => p.active).length;

/** The boss room of a seed, entered for real, so the boss stands in its middle. */
function bossFight(seed: number): { s: GameState; e: GameState['enemies'][number] } {
  const s = createGameState();
  startNewRun(s, seed);
  enterRoom(s, s.bossRoom);
  update(s, idle(), DT);
  return { s, e: s.enemies[s.boss!.slot] };
}

/** Let the boss call: record the request from where the boss and the hero stand, then step. */
function callFrom(s: GameState, e: GameState['enemies'][number], px: number, py: number): void {
  for (const a of addsOf(s)) a.active = false;
  s.player.x = px;
  s.player.y = py;
  s.player.health = 1e6;
  const d = Math.hypot(px - e.x, py - e.y);
  const [ux, uy] = d > 0 ? [(px - e.x) / d, (py - e.y) / d] : [1, 0];
  s.boss!.pendingSummon = { count: BOSS.summon.count, originX: e.x, originY: e.y, axisX: ux, axisY: uy };
  update(s, idle(), DT);
}

describe('ROGUEDESCENT-T71 the skulls a boss calls', () => {
  it('ROGUEDESCENT-T71 no skull appears beside the hero', () => {
    const reach = ENEMY_TYPES.chaser.attackRange;
    for (const seed of [1, 2, 3]) {
      for (const nearWall of [false, true]) {
        const { s, e } = bossFight(seed);
        const r = s.rooms[s.bossRoom].rect;
        const ts = s.room.tileSize;
        if (nearWall) {
          e.x = r.x * ts + 1;
          e.y = r.y * ts + 1;
        }
        let called = 0;
        for (let ty = r.y; ty < r.y + r.h; ty++) {
          for (let tx = r.x; tx < r.x + r.w; tx++) {
            const px = (tx + 0.5) * ts;
            const py = (ty + 0.5) * ts;
            callFrom(s, e, px, py);
            for (let step = 0; step < 2; step++) {
              const adds = addsOf(s);
              if (step === 0 && adds.length > 0) called++;
              for (const a of adds) expect(Math.hypot(a.x - s.player.x, a.y - s.player.y)).toBeGreaterThanOrEqual(reach);
              update(s, idle(), DT);
            }
          }
        }
        expect(called).toBeGreaterThan(0);
      }
    }
  });

  it('ROGUEDESCENT-T71 a skull near the hero waits a moment', () => {
    const { s, e } = withBoss(4);
    fireSummon(s, e); // hero 5 tiles away: the skulls stand 3.2, 2.3 and 1.4 tiles from the hero
    const adds = addsOf(s).sort((a, b) => a.x - b.x);
    expect(adds).toHaveLength(BOSS.summon.count);
    const [far, mid, close] = adds;
    expect(far.phase).not.toBe('recover');
    for (const a of [mid, close]) {
      expect(a.phase).toBe('recover');
      expect(a.timer).toBe(ROOM_KINDS.waveArrive);
      const before = a.health;
      damageEnemy(a, 1, -1, 0, 0, s);
      expect(a.health).toBeLessThan(before);
    }
  });

  it('ROGUEDESCENT-T71 skulls called from afar come in a line', () => {
    const { s, e } = withBoss(4, 20, 20);
    s.player.x = e.x + 9;
    s.player.y = e.y;
    s.boss!.pendingSummon = { count: BOSS.summon.count, originX: e.x, originY: e.y, axisX: 1, axisY: 0 };
    consumeBossSummon(s);
    const adds = addsOf(s).sort((a, b) => a.x - b.x);
    expect(adds).toHaveLength(BOSS.summon.count);
    adds.forEach((a, k) => {
      expect(a.x).toBeCloseTo(20 + BOSS.summon.lineOffset + k * BOSS.summon.lineSpacing, 9);
      expect(a.y).toBeCloseTo(20, 9);
      expect(a.phase).not.toBe('recover');
    });
  });
});
