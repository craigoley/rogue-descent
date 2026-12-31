/**
 * META LAYER 3 — HEAT. The L1 guards for player-authored challenge:
 *   - ⭐ POWER-NEUTRAL, INVERTED: Heat hardens the WORLD, never the player.
 *   - base (NO_HEAT) = today (the regression floor) — every other test runs at base.
 *   - each modifier scales its TARGETED enemy value; Crowd clamps to the caps.
 *   - deterministic given (seed, heat).
 * Pure sim, Node-testable. The heatStatMults / heatExtraEnemies / heatTotal helpers are
 * unit-pinned too (the maths Heat threads in).
 */
import { describe, expect, it } from 'vitest';
import { createGameState, regenerate, update, type GameState, type RunConfig } from '../GameState';
import { createIntent } from '../Input';
import { activeEnemyCount, guards, spawnEnemy, updateEnemies, type Enemy } from '../Enemy';
import { createPlayer } from '../Player';
import { damageEnemy, meleeAttack } from '../Combat';
import { fireProjectile, updateProjectiles } from '../Projectile';
import type { RoomState } from '../Room';
import { damageMultForDepth } from '../Difficulty';
import { enemiesPerRoomForDepth } from '../Difficulty';
import {
  NO_HEAT,
  heatExtraEnemies,
  heatStatMults,
  heatTotal,
  HEAT_MODS,
  normalizeHeat,
  type HeatConfig,
} from '../Heat';
import { ENEMY_COMMON, ENEMY_TYPES, HEAT, ISO_YAW, MELEE, POOL, SIM_DT } from '../../utils/constants';

const DT = SIM_DT;
const idle = createIntent;
const cfg = (heat: HeatConfig): RunConfig => ({ unlocked: new Set<string>(), runStart: null, heat });
const MAX_HEAT: HeatConfig = { hardLabor: 3, swiftDeath: 3, thickSkin: 3, crowd: 2, shortFuse: 0, shieldWall: 0 };

/** Put the player at the centre of encounter room `i` (world units) + update once so it
 *  activates and its enemies spawn. Returns the first active (non-boss) enemy. */
function activateRoom(s: GameState, i: number): GameState['enemies'][number] | undefined {
  const r = s.rooms[i].rect;
  s.player.x = (r.x + r.w / 2) * s.room.tileSize;
  s.player.y = (r.y + r.h / 2) * s.room.tileSize;
  update(s, idle(), DT);
  return s.enemies.find((e) => e.active && e.type !== 'boss');
}
const firstIdle = (s: GameState): number => s.rooms.findIndex((e) => e.phase === 'idle' && e.spawns.length > 0);

describe('Heat helpers (pure maths)', () => {
  it('NO_HEAT is identity: mults all 1, extra enemies 0, total 0', () => {
    expect(heatStatMults(NO_HEAT)).toEqual({ health: 1, damage: 1, speed: 1 });
    expect(heatExtraEnemies(NO_HEAT)).toBe(0);
    expect(heatTotal(NO_HEAT)).toBe(0);
  });

  it('each rank scales its targeted factor (and only it)', () => {
    expect(heatStatMults({ ...NO_HEAT, thickSkin: 2 })).toEqual({ health: 1 + 2 * HEAT.thickSkinPerRank, damage: 1, speed: 1 });
    expect(heatStatMults({ ...NO_HEAT, hardLabor: 3 })).toEqual({ health: 1, damage: 1 + 3 * HEAT.hardLaborPerRank, speed: 1 });
    expect(heatStatMults({ ...NO_HEAT, swiftDeath: 1 })).toEqual({ health: 1, damage: 1, speed: 1 + HEAT.swiftDeathPerRank });
    expect(heatExtraEnemies({ ...NO_HEAT, crowd: 2 })).toBe(2 * HEAT.crowdPerRank);
  });

  it('heatTotal sums rank × cost; normalizeHeat clamps out-of-range / corrupt ranks', () => {
    expect(heatTotal(MAX_HEAT)).toBe(3 * HEAT.heatPerRankStat * 3 + 2 * HEAT.heatPerRankCrowd);
    expect(normalizeHeat({ hardLabor: 99, swiftDeath: -5, thickSkin: 1.9, crowd: 7 })).toEqual({
      hardLabor: HEAT.maxRankStat,
      swiftDeath: 0,
      thickSkin: 1,
      crowd: HEAT.maxRankCrowd,
      shortFuse: 0,
      shieldWall: 0,
    });
    expect(normalizeHeat(null)).toEqual(NO_HEAT);
  });
});

describe('Heat — the L1 sim guards', () => {
  it('⭐ POWER-NEUTRAL (inverted): Heat leaves the PLAYER byte-identical; only enemies harden', () => {
    const base = createGameState(cfg(NO_HEAT));
    const hot = createGameState(cfg(MAX_HEAT));
    // The player is UNTOUCHED by Heat (createPlayer never reads config) — same floor
    // (same default seed) → byte-identical player. If Heat ever touched a player stat,
    // this reds.
    expect(hot.player).toEqual(base.player);

    // ...but the SAME room's enemy is harder under Heat (health/damage/speed all up).
    const i = firstIdle(base);
    const be = activateRoom(base, i)!;
    const he = activateRoom(hot, i)!;
    expect(he.health).toBeGreaterThan(be.health);
    expect(he.attackDamage).toBeGreaterThan(be.attackDamage);
    expect(he.moveSpeed).toBeGreaterThan(be.moveSpeed);
  });

  it('each modifier scales ONLY its targeted enemy value (vs base)', () => {
    const i = firstIdle(createGameState(cfg(NO_HEAT)));
    const base = activateRoom(createGameState(cfg(NO_HEAT)), i)!;

    const thick = activateRoom(createGameState(cfg({ ...NO_HEAT, thickSkin: 3 })), i)!;
    expect(thick.health).toBeCloseTo(base.health * (1 + 3 * HEAT.thickSkinPerRank), 6);
    expect(thick.attackDamage).toBeCloseTo(base.attackDamage, 6); // damage unchanged
    expect(thick.moveSpeed).toBeCloseTo(base.moveSpeed, 6); // speed unchanged

    const hard = activateRoom(createGameState(cfg({ ...NO_HEAT, hardLabor: 2 })), i)!;
    expect(hard.attackDamage).toBeCloseTo(base.attackDamage * (1 + 2 * HEAT.hardLaborPerRank), 6);
    expect(hard.health).toBeCloseTo(base.health, 6);

    const swift = activateRoom(createGameState(cfg({ ...NO_HEAT, swiftDeath: 1 })), i)!;
    expect(swift.moveSpeed).toBeCloseTo(base.moveSpeed * (1 + HEAT.swiftDeathPerRank), 6);
  });

  it('CROWD adds enemies, clamped to the clarity cap + the shared pool', () => {
    const i = firstIdle(createGameState(cfg(NO_HEAT)));
    const baseCount = (() => {
      const s = createGameState(cfg(NO_HEAT));
      activateRoom(s, i);
      return activeEnemyCount(s.enemies);
    })();
    const crowdState = createGameState(cfg({ ...NO_HEAT, crowd: 2 }));
    activateRoom(crowdState, i);
    const crowdCount = activeEnemyCount(crowdState.enemies);
    expect(crowdCount).toBeGreaterThan(baseCount); // more enemies
    expect(crowdCount).toBeLessThanOrEqual(HEAT.maxEnemiesPerRoom); // clarity cap
    expect(crowdCount).toBeLessThanOrEqual(POOL.enemies); // no pool exhaustion
  });

  it('deterministic given (seed, heat): same seed + same Heat → identical enemy stats', () => {
    // Two runs on the SAME seed + SAME Heat config (default-seed createGameState, like
    // the power-neutral test) reproduce byte-identically.
    const a = createGameState(cfg(MAX_HEAT));
    const b = createGameState(cfg(MAX_HEAT));
    const i = firstIdle(a);
    const ea = activateRoom(a, i)!;
    const eb = activateRoom(b, i)!;
    expect(eb.health).toBe(ea.health);
    expect(eb.attackDamage).toBe(ea.attackDamage);
    expect(eb.moveSpeed).toBe(ea.moveSpeed);
    expect(activeEnemyCount(b.enemies)).toBe(activeEnemyCount(a.enemies));
  });

  it('the CROWD clarity cap NEVER nerfs the base count at deep depths (the regression floor holds)', () => {
    // At depth 11+ enemiesPerRoomForDepth already hits POOL.enemies (8) — ABOVE the
    // clarity cap (7). NO_HEAT must still spawn the full base count (8, not 7), and the
    // mix must keep >= 1 chaser. (Regression: an unconditional min(7,...) cut 8→7.)
    const deep = createGameState(cfg(NO_HEAT));
    deep.run.depth = 12;
    regenerate(deep, deep.seed); // rebuild encounters at depth 12
    const i = firstIdle(deep);
    activateRoom(deep, i);
    expect(activeEnemyCount(deep.enemies)).toBe(enemiesPerRoomForDepth(12)); // == base, not capped to 7
    expect(deep.enemies.some((e) => e.active && e.type === 'chaser')).toBe(true); // >= 1 chaser

    // Crowd at deep depth can't exceed the pool (already at the ceiling).
    const deepHot = createGameState(cfg({ ...NO_HEAT, crowd: 2 }));
    deepHot.run.depth = 12;
    regenerate(deepHot, deepHot.seed);
    activateRoom(deepHot, firstIdle(deepHot));
    expect(activeEnemyCount(deepHot.enemies)).toBeLessThanOrEqual(POOL.enemies);
  });
});

// ---------------------------------------------------------------------------------------
// Short Fuse + Shield Wall — two options that change HOW the enemies fight.
// ---------------------------------------------------------------------------------------
const FUSE: HeatConfig = { ...NO_HEAT, shortFuse: 1 };
const WALL: HeatConfig = { ...NO_HEAT, shieldWall: 1 };
const BOTH: HeatConfig = { ...NO_HEAT, shortFuse: 1, shieldWall: 1 };

function openRoom(tiles = 40): RoomState {
  const solid = new Array<boolean>(tiles * tiles).fill(false);
  for (let t = 0; t < tiles; t++) {
    solid[t] = true;
    solid[(tiles - 1) * tiles + t] = true;
    solid[t * tiles] = true;
    solid[t * tiles + tiles - 1] = true;
  }
  return { tilesX: tiles, tilesY: tiles, tileSize: 1, walls: [], solid };
}
/** An open arena with the encounter system off, the hero at the centre, and `heat` on. */
function arena(heat: HeatConfig): GameState {
  const s = createGameState(cfg(heat));
  s.room = openRoom(40);
  s.spawn = { x: 20, y: 20 };
  s.player = createPlayer(20, 20);
  for (const e of s.enemies) e.active = false;
  s.rooms = [];
  s.activeRoom = -1;
  return s;
}
function put(s: GameState, x: number, y: number, type: Enemy['type'] = 'chaser', depth = 1): Enemy {
  spawnEnemy(s.enemies, x, y, depth, type, -1, heatStatMults(s.config.heat));
  return s.enemies.filter((e) => e.active).pop()!;
}
/** Health `share` of what its kind has on depth 1 with no Thick Skin. */
const kindHealth = (type: Enemy['type'], share: number): number => ENEMY_TYPES[type].maxHealth * share;
function stepEnemies(s: GameState, seconds: number): void {
  for (let t = 0; t < seconds; t += DT) updateEnemies(s, DT);
}
const SHOT = ENEMY_COMMON.flash;

describe('Short Fuse', () => {
  it('ROGUEDESCENT-T33 a nearly dead enemy lights up and bursts', () => {
    // Just above the line: nothing happens.
    const calm = arena(FUSE);
    const c = put(calm, 24, 20);
    c.health = kindHealth('chaser', HEAT.fuseBelow) + 0.5;
    stepEnemies(calm, 0.2);
    expect(c.fuse).toBe(0);

    // At the line: it lights up, runs at the hero and does not strike on its own.
    const near = arena(FUSE);
    const e = put(near, 24, 20);
    e.health = kindHealth('chaser', HEAT.fuseBelow);
    const hp = near.player.health;
    updateEnemies(near, DT);
    expect(e.fuse).toBeGreaterThan(0);
    expect(e.phase).toBe('chase');
    const before = Math.hypot(e.x - 20, e.y - 20);
    stepEnemies(near, 0.3);
    expect(Math.hypot(e.x - 20, e.y - 20)).toBeLessThan(before);
    expect(near.player.health).toBe(hp);
    expect(e.active).toBe(true);

    // At the end of the fuse it bursts: the hero near it takes the burst, the enemy is gone.
    stepEnemies(near, HEAT.fuseSec);
    expect(e.active).toBe(false);
    expect(near.player.health).toBeCloseTo(hp - HEAT.fuseDamage * damageMultForDepth(1), 6);
    expect(near.run.lastHitBy).toBe('burst');

    // A hero who is far from it is not hurt.
    const far = arena(FUSE);
    const f = put(far, 32, 20);
    f.health = kindHealth('chaser', HEAT.fuseBelow);
    stepEnemies(far, HEAT.fuseSec + 0.1);
    expect(f.active).toBe(false);
    expect(far.player.health).toBe(hp);
  });

  it('ROGUEDESCENT-T33 a burst can be dodged or prevented', () => {
    // A dash at the right time (its i-frames) takes the burst for nothing.
    const dash = arena(FUSE);
    const d = put(dash, 24, 20);
    d.health = kindHealth('chaser', HEAT.fuseBelow);
    const hp = dash.player.health;
    stepEnemies(dash, HEAT.fuseSec - 3 * DT);
    expect(d.active).toBe(true);
    dash.player.iframeTimer = 1;
    stepEnemies(dash, 6 * DT);
    expect(d.active).toBe(false);
    expect(dash.player.health).toBe(hp);

    // Finishing it first prevents it.
    const kill = arena(FUSE);
    const k = put(kill, 24, 20);
    k.health = kindHealth('chaser', HEAT.fuseBelow);
    stepEnemies(kill, 0.5);
    expect(k.fuse).toBeGreaterThan(0);
    damageEnemy(k, 9999, 1, 0, 0, kill);
    expect(k.active).toBe(false);
    stepEnemies(kill, 2 * HEAT.fuseSec);
    expect(kill.player.health).toBe(hp);
    expect(kill.run.lastHitBy).toBeNull();

    // A stun holds the fuse.
    const stun = arena(FUSE);
    const z = put(stun, 24, 20);
    z.health = kindHealth('chaser', HEAT.fuseBelow);
    updateEnemies(stun, DT);
    const left = z.fuse;
    z.stunTimer = 1;
    stepEnemies(stun, 0.5);
    expect(z.fuse).toBe(left);
  });

  it('ROGUEDESCENT-T33 the boss ignores both options', () => {
    const s = arena(BOTH);
    const boss = put(s, 24, 20, 'boss');
    const add = put(s, 25, 22, 'bossadd');
    boss.health = 1;
    add.health = 0.1;
    stepEnemies(s, 0.5);
    expect(boss.fuse).toBe(0);
    expect(add.fuse).toBe(0);
    expect(guards(boss, BOTH)).toBe(false);
    expect(guards(add, BOTH)).toBe(false);
    // Bolts reach them as before.
    const shot = arena(BOTH);
    const b = put(shot, 26, 20, 'bossadd');
    const full = b.health;
    fireProjectile(shot.projectiles, 20, 20, 1, 0);
    for (let k = 0; k < 40; k++) updateProjectiles(shot, DT);
    expect(b.health).toBeLessThan(full);
    expect(b.blockTimer).toBe(0);
  });
});

describe('Shield Wall', () => {
  /** Fire one bolt from the hero along +x and let it fly. */
  function shoot(s: GameState): void {
    fireProjectile(s.projectiles, 20, 20, 1, 0);
    for (let k = 0; k < 60; k++) updateProjectiles(s, DT);
  }

  it('ROGUEDESCENT-T33 a walking enemy stops bolts until it attacks', () => {
    for (const type of ['chaser', 'armored', 'bruiser'] as const) {
      const s = arena(WALL);
      const e = put(s, 26, 20, type);
      const full = e.health;
      expect(guards(e, WALL)).toBe(true);
      shoot(s);
      expect(e.health).toBe(full); // stopped
      expect(e.blockTimer).toBe(SHOT);
      expect(e.blocks).toBe(1);
      // a second bolt while the flash still runs is counted too (the audio hears it).
      e.blockTimer = SHOT / 2;
      shoot(s);
      expect(e.blocks).toBe(2);
      expect(s.projectiles.every((p) => !p.active)).toBe(true);
      expect(s.particles.some((p) => p.active)).toBe(true); // the sparks

      // Winding up, it is open: the same bolt hurts it.
      e.phase = 'telegraph';
      e.blockTimer = 0;
      expect(guards(e, WALL)).toBe(false);
      shoot(s);
      expect(e.health).toBeLessThan(full);
      expect(e.blockTimer).toBe(0);
    }

    // PIERCE does not get past it, and a stopped bolt starts nothing.
    const s = arena(WALL);
    s.player.pierceLevel = 3;
    s.player.burnLevel = 1;
    s.player.freezeLevel = 1;
    s.player.chainLevel = 1;
    const front = put(s, 24, 20);
    const back = put(s, 28, 20, 'ranged');
    shoot(s);
    expect(back.health).toBe(ENEMY_TYPES.ranged.maxHealth);
    expect(front.burnTimer).toBe(0);
    expect(front.slowTimer).toBe(0);

    // Lit or stunned, it does not guard; the ranged kind and the swarmer never do.
    const lit = put(s, 30, 24);
    lit.fuse = 1;
    expect(guards(lit, WALL)).toBe(false);
    lit.fuse = 0;
    lit.stunTimer = 1;
    expect(guards(lit, WALL)).toBe(false);
    expect(guards(back, WALL)).toBe(false);
    expect(guards(put(s, 30, 26, 'swarmer'), WALL)).toBe(false);
  });

  it('ROGUEDESCENT-T33 the sword gets past the shields', () => {
    for (const type of ['chaser', 'armored', 'bruiser'] as const) {
      const s = arena(WALL);
      const e = put(s, 20 + MELEE.range * 0.5, 20, type);
      const full = e.health;
      expect(guards(e, WALL)).toBe(true);
      meleeAttack(s, 1, 0);
      expect(e.health).toBeLessThan(full);
    }
  });

  it('ROGUEDESCENT-T33 without the options nothing changes', () => {
    const s = arena(NO_HEAT);
    const e = put(s, 26, 20);
    e.health = kindHealth('chaser', 0.1);
    const near = e.health;
    expect(guards(e, NO_HEAT)).toBe(false);
    stepEnemies(s, 0.5);
    expect(e.fuse).toBe(0); // no light
    // A bolt hurts a walking enemy as before.
    const t = arena(NO_HEAT);
    const w = put(t, 26, 20);
    const full = w.health;
    fireProjectile(t.projectiles, 20, 20, 1, 0);
    for (let k = 0; k < 60; k++) updateProjectiles(t, DT);
    expect(w.health).toBeLessThan(full);
    expect(w.blockTimer).toBe(0);
    expect(near).toBeGreaterThan(0);
    // The same room, with and without the options off, spawns the same enemies.
    const a = createGameState(cfg(NO_HEAT));
    const b = createGameState(cfg({ ...NO_HEAT }));
    const i = firstIdle(a);
    activateRoom(a, i);
    activateRoom(b, i);
    expect(b.enemies.map((x) => [x.type, x.health, x.fuse, x.blockTimer])).toEqual(
      a.enemies.map((x) => [x.type, x.health, x.fuse, x.blockTimer]),
    );
  });
});

describe('the Heat card with six options', () => {
  it('ROGUEDESCENT-T33 each new option is worth 2 Heat', () => {
    expect(HEAT_MODS.map((m) => m.id)).toEqual(['hardLabor', 'swiftDeath', 'thickSkin', 'crowd', 'shortFuse', 'shieldWall']);
    for (const id of ['shortFuse', 'shieldWall'] as const) {
      const mod = HEAT_MODS.find((m) => m.id === id)!;
      expect(mod.maxRank).toBe(1);
      expect(mod.heatPerRank).toBe(2);
      expect(heatTotal({ ...NO_HEAT, [id]: 1 })).toBe(2);
      expect(normalizeHeat({ [id]: 7 })[id]).toBe(1);
      expect(normalizeHeat({ [id]: -3 })[id]).toBe(0);
    }
    expect(heatTotal(BOTH)).toBe(4);
  });

  it('ROGUEDESCENT-T33 the four older options stay the same', () => {
    expect(heatStatMults(MAX_HEAT)).toEqual({
      health: 1 + 3 * HEAT.thickSkinPerRank,
      damage: 1 + 3 * HEAT.hardLaborPerRank,
      speed: 1 + 3 * HEAT.swiftDeathPerRank,
    });
    expect(heatTotal(MAX_HEAT)).toBe(3 * HEAT.heatPerRankStat * 3 + 2 * HEAT.heatPerRankCrowd);
    // The new options change no number.
    const both = { ...MAX_HEAT, shortFuse: 1, shieldWall: 1 };
    expect(heatStatMults(both)).toEqual(heatStatMults(MAX_HEAT));
    expect(heatExtraEnemies(both)).toBe(heatExtraEnemies(MAX_HEAT));
    const i = firstIdle(createGameState(cfg(MAX_HEAT)));
    const x = activateRoom(createGameState(cfg(MAX_HEAT)), i)!;
    const y = activateRoom(createGameState(cfg(both)), i)!;
    expect([y.health, y.attackDamage, y.moveSpeed]).toEqual([x.health, x.attackDamage, x.moveSpeed]);
  });

  it('ROGUEDESCENT-T33 an older save keeps its heat', () => {
    const old = { hardLabor: 2, swiftDeath: 1, thickSkin: 3, crowd: 1 };
    const got = normalizeHeat(old);
    expect(got).toEqual({ ...old, shortFuse: 0, shieldWall: 0 });
    expect(heatTotal(got)).toBe(2 + 1 + 3 + 2);
  });
});

describe('a room with both options', () => {
  /** World direction -> the screen axes that isoRotate turns back into it. */
  const screen = (wx: number, wy: number) => ({
    x: wx * Math.cos(ISO_YAW) - wy * Math.sin(ISO_YAW),
    y: wx * Math.sin(ISO_YAW) + wy * Math.cos(ISO_YAW),
  });
  /** A scripted hero clears the first room of a floor with ONE weapon. The script may restore
   *  the hero's health: the question is only whether the room can end. */
  function clear(depth: number, weapon: 'sword' | 'bow'): boolean {
    const s = createGameState(cfg(BOTH));
    s.run.depth = depth;
    regenerate(s, s.seed);
    const i = firstIdle(s);
    placeInRoomCentre(s, i);
    update(s, idle(), DT);
    expect(s.rooms[i].phase).toBe('active');
    const r = s.rooms[i].rect;
    const cx = (r.x + r.w / 2) * s.room.tileSize;
    const cy = (r.y + r.h / 2) * s.room.tileSize;
    for (let f = 0; f < 120 / DT && s.rooms[i].phase === 'active'; f++) {
      s.player.health = 1e6; // restored: only the end of the room is asked
      let near: Enemy | undefined;
      for (const e of s.enemies) {
        if (!e.active) continue;
        if (!near || Math.hypot(e.x - s.player.x, e.y - s.player.y) < Math.hypot(near.x - s.player.x, near.y - s.player.y)) near = e;
      }
      const it = idle();
      if (near) {
        const gap = weapon === 'sword' ? MELEE.range * 0.5 : 4;
        let ux = cx - near.x;
        let uy = cy - near.y;
        const ul = Math.hypot(ux, uy) || 1;
        ux /= ul;
        uy /= ul;
        // The bow waits where it stands (a shield only opens when its owner attacks), and walks
        // up to a far enemy; the sword goes to the enemy.
        const far = Math.hypot(near.x - s.player.x, near.y - s.player.y) > 8;
        if (weapon === 'sword' || far) {
          s.player.x = near.x + ux * gap;
          s.player.y = near.y + uy * gap;
        }
        const aim = screen(near.x - s.player.x, near.y - s.player.y);
        it.aimX = aim.x;
        it.aimY = aim.y;
        if (weapon === 'sword') it.melee = true;
        else it.ranged = true;
      }
      update(s, it, DT);
    }
    return s.rooms[i].phase !== 'active';
  }
  function placeInRoomCentre(s: GameState, i: number): void {
    const r = s.rooms[i].rect;
    s.player.x = (r.x + r.w / 2) * s.room.tileSize;
    s.player.y = (r.y + r.h / 2) * s.room.tileSize;
  }

  it('ROGUEDESCENT-T33 a room with both options can be won', () => {
    for (const depth of [1, 8]) {
      for (const weapon of ['sword', 'bow'] as const) {
        expect(clear(depth, weapon), `depth ${depth}, ${weapon} alone`).toBe(true);
      }
    }
  });
});
