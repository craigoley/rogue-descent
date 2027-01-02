import { describe, expect, it } from 'vitest';
import { createGameState, update, regenerate, type GameState } from '../GameState';
import { createPlayer } from '../Player';
import { createIntent } from '../Input';
import type { RoomState } from '../Room';
import { spawnEnemy, updateEnemies, type Enemy } from '../Enemy';
import { damageEnemy } from '../Combat';
import { swarmerCountForDepth, enemiesPerRoomForDepth } from '../Difficulty';
import { ENEMY_TYPES, ISO_YAW, MELEE, SIM_DT, DIFFICULTY, type EnemyType } from '../../utils/constants';

const DT = SIM_DT;
const idle = createIntent;

/** Large OPEN room (solid border, empty interior) — room enough to test flocking
 *  and lunges at range (the hand-authored TEST_ROOM is too small). */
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

/** Big open arena, encounter system off, player at centre. */
function arena(): GameState {
  const s = createGameState();
  s.room = openRoom(40);
  s.spawn = { x: 20, y: 20 };
  s.player = createPlayer(20, 20);
  for (const e of s.enemies) e.active = false;
  s.rooms = [];
  s.activeRoom = -1;
  return s;
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  Math.hypot(a.x - b.x, a.y - b.y);

describe('Swarmer — FLOCK separation (surrounds, does not stack)', () => {
  it('a swarmer pair keeps more separation than a chaser pair (which does not come closer)', () => {
    // Two enemies starting close together (within the swarmer sepRadius), both
    // chasing the same far player. Chasers funnel onto the same line but their soft
    // bodies keep them from coming closer; swarmers push off each other and stay spread.
    const run = (type: EnemyType): number => {
      const s = arena();
      spawnEnemy(s.enemies, 28, 19.7, 1, type);
      spawnEnemy(s.enemies, 28, 20.3, 1, type);
      const [a, b] = s.enemies.filter((e) => e.active);
      for (let k = 0; k < 30; k++) updateEnemies(s, DT);
      return dist(a, b);
    };
    const sep0 = 0.6;
    const swarmSep = run('swarmer');
    const chaseSep = run('chaser');
    expect(swarmSep).toBeGreaterThan(chaseSep); // flocking holds them apart
    expect(swarmSep).toBeGreaterThan(sep0 * 0.8); // didn't collapse into one point
    expect(chaseSep).toBeGreaterThanOrEqual(sep0); // chasers did not come closer
  });
});

describe('Swarmer — LUNGE (moving wind-up), distinct from the chaser telegraph', () => {
  it('moves DURING its telegraph; the chaser stands still during its telegraph', () => {
    // Swarmer: enters telegraph within lungeRange, then drifts at the player.
    const ss = arena();
    spawnEnemy(ss.enemies, 20 + ENEMY_TYPES.swarmer.lungeRange - 0.2, 20, 1, 'swarmer');
    const sw = ss.enemies.find((e) => e.active)!;
    updateEnemies(ss, DT); // chase -> telegraph (no move on the transition frame)
    expect(sw.phase).toBe('telegraph');
    const sx = sw.x;
    for (let k = 0; k < 5; k++) updateEnemies(ss, DT); // still within the wind-up
    expect(Math.abs(sw.x - sx)).toBeGreaterThan(0.05); // MOVED during the wind-up

    // Chaser: enters telegraph and stays put.
    const cs = arena();
    spawnEnemy(cs.enemies, 20 + ENEMY_TYPES.chaser.attackRange * 0.5, 20, 1, 'chaser');
    const ch = cs.enemies.find((e) => e.active)!;
    updateEnemies(cs, DT); // chase -> telegraph
    expect(ch.phase).toBe('telegraph');
    const cx = ch.x;
    for (let k = 0; k < 5; k++) updateEnemies(cs, DT); // chaser telegraph is 0.55s
    expect(Math.abs(ch.x - cx)).toBeLessThan(1e-9); // stood still
  });
});

describe('Swarmer — lunge deals damage (dart closes the gap)', () => {
  it('damages a stationary player during the dart (not just the first frame)', () => {
    const s = arena();
    const startHp = s.player.health;
    // Place the swarmer just inside lungeRange so it enters telegraph immediately.
    spawnEnemy(s.enemies, 20 + ENEMY_TYPES.swarmer.lungeRange - 0.1, 20, 1, 'swarmer');
    const sw = s.enemies.find((e) => e.active)!;
    // Run through telegraph + full strike window.
    for (let k = 0; k < 60; k++) updateEnemies(s, DT);
    expect(sw.struck).toBe(true);
    expect(s.player.health).toBeLessThan(startHp);
  });
});

describe.each([
  { depth: 2, biteDamage: 8.96 },
  { depth: 8, biteDamage: 14.72 },
])('Swarmer — time to dodge on floor $depth', ({ depth, biteDamage }) => {
  const reactionSteps = Math.round(0.3 / DT);

  function approach() {
    const s = arena();
    s.run.depth = depth;
    spawnEnemy(s.enemies, s.player.x + 5, s.player.y, s.run.depth, 'swarmer');
    const beetle = s.enemies.find((e) => e.active)!;
    const intent = idle();
    const startHp = s.player.health;
    for (let k = 0; k < 60 && beetle.phase === 'chase'; k++) update(s, intent, DT);
    expect(beetle.phase).toBe('telegraph');
    return { s, beetle, intent, startHp };
  }

  function finishLunge({ s, beetle, intent }: ReturnType<typeof approach>): void {
    for (let k = 0; k < 60 && beetle.phase !== 'recover'; k++) update(s, intent, DT);
    expect(beetle.phase).toBe('recover');
  }

  it('ROGUEDESCENT-T47 walking away from a crouching beetle is in time', () => {
    const fight = approach();
    const { s, beetle, intent, startHp } = fight;
    for (let k = 0; k < reactionSteps; k++) update(s, intent, DT);
    expect(beetle.phase).toBe('telegraph');

    // Up-left on screen is straight away from the beetle on the floor (-X).
    intent.moveX = -1;
    intent.moveY = -1;
    finishLunge(fight);
    expect(s.player.health).toBe(startHp);
  });

  describe.each([
    { direction: 'away', axis: -1 },
    { direction: 'through', axis: 1 },
  ])('dash $direction', ({ axis }) => {
    it('ROGUEDESCENT-T47 a dash after the crouch avoids the bite', () => {
      const fight = approach();
      const { s, beetle, intent, startHp } = fight;
      for (let k = 0; k < reactionSteps; k++) update(s, intent, DT);
      expect(beetle.phase).toBe('telegraph');

      intent.moveX = axis;
      intent.moveY = axis;
      intent.dash = true;
      update(s, intent, DT);
      expect(s.player.dashTimer).toBeGreaterThan(0);
      expect(s.player.dashDirX).toBeCloseTo(axis);
      expect(s.player.dashDirY).toBeCloseTo(0);
      // Release movement so the dash itself has to carry the hero clear.
      intent.moveX = 0;
      intent.moveY = 0;
      finishLunge(fight);
      expect((s.player.x - beetle.x) * axis).toBeGreaterThan(0);
      expect(s.player.health).toBe(startHp);
    });
  });

  it('ROGUEDESCENT-T47 a beetle still bites a hero who stands still', () => {
    const fight = approach();
    finishLunge(fight);
    expect(fight.s.player.health).toBeCloseTo(fight.startHp - biteDamage);
  });

  it('ROGUEDESCENT-T47 a beetle keeps coming while it winds up', () => {
    const { s, beetle, intent } = approach();
    expect(beetle.timer).toBeCloseTo(0.4);
    const startDistance = dist(beetle, s.player);
    for (let k = 0; k < reactionSteps; k++) update(s, intent, DT);
    expect(beetle.phase).toBe('telegraph');
    expect(startDistance - dist(beetle, s.player)).toBeCloseTo(beetle.moveSpeed * 0.35 * 0.3);
  });
});

describe('Swarmer — fragile up close', () => {
  it('has less HP than the chaser and dies in fewer hits', () => {
    expect(ENEMY_TYPES.swarmer.maxHealth).toBeLessThan(ENEMY_TYPES.chaser.maxHealth);
    const hits = (type: EnemyType): number => {
      const s = arena();
      spawnEnemy(s.enemies, 22, 20, 1, type);
      const e = s.enemies.find((x) => x.active)!;
      let n = 0;
      while (e.active && n < 50) {
        damageEnemy(e, 13, 1, 0, 0, s); // a ranged-damage hit
        n++;
      }
      return n;
    };
    expect(hits('swarmer')).toBeLessThan(hits('chaser'));
  });
});

describe('Swarmer — light (KNOCKBACK launches it far)', () => {
  it('the same impulse launches a swarmer harder than a chaser', () => {
    const s = arena();
    spawnEnemy(s.enemies, 22, 20, 1, 'swarmer');
    spawnEnemy(s.enemies, 18, 20, 1, 'chaser');
    const sw = s.enemies.find((e) => e.active && e.type === 'swarmer')!;
    const ch = s.enemies.find((e) => e.active && e.type === 'chaser')!;
    const force = 7;
    damageEnemy(sw, 0, 1, 0, force, s); // amount 0 -> stays alive, just knockback
    damageEnemy(ch, 0, 1, 0, force, s);
    expect(sw.kbVx).toBeCloseTo(force * ENEMY_TYPES.swarmer.knockbackMult, 9);
    expect(ch.kbVx).toBeCloseTo(force * ENEMY_TYPES.chaser.knockbackMult, 9);
    expect(sw.kbVx).toBeGreaterThan(ch.kbVx);
  });
});

describe('Swarmer — 7c depth scaling applies', () => {
  it('a depth-5 swarmer is scaled by the difficulty curve', () => {
    const s = arena();
    spawnEnemy(s.enemies, 24, 20, 5, 'swarmer');
    const e = s.enemies.find((x) => x.active)!;
    const S = ENEMY_TYPES.swarmer;
    // healthMult/speedMult/damageMult at depth 5 are exercised by the ranged
    // suite; here just confirm swarmer rides the same path (scaled > base).
    expect(e.health).toBeGreaterThan(S.maxHealth);
    expect(e.moveSpeed).toBeGreaterThan(S.moveSpeed);
    expect(e.attackDamage).toBeGreaterThan(S.attackDamage);
  });
});

describe('Swarmer spawn mix — substitute, deterministic, depth-gated', () => {
  it('no swarmers below swarmerMinDepth; at least one at/after it', () => {
    expect(swarmerCountForDepth(1)).toBe(0);
    expect(swarmerCountForDepth(DIFFICULTY.swarmerMinDepth - 1)).toBe(0);
    expect(swarmerCountForDepth(DIFFICULTY.swarmerMinDepth)).toBeGreaterThanOrEqual(1);
  });

  it('always leaves at least one chaser across depths', () => {
    for (let d = 1; d <= 14; d++) {
      const specials = swarmerCountForDepth(d) + 0; // ranged handled in its own suite
      expect(specials).toBeLessThan(enemiesPerRoomForDepth(d)); // never all-swarmer
    }
  });

  /** Activate this floor's first idle room at `depth` and return the live enemies. */
  function activateRoomEnemies(s: GameState, depth: number): GameState['enemies'] {
    s.run.depth = depth;
    regenerate(s, s.seed);
    const i = s.rooms.findIndex((r, idx) => idx > 0 && r.phase === 'idle');
    const r = s.rooms[i].rect;
    const ts = s.room.tileSize;
    s.player.x = (r.x + r.w / 2) * ts;
    s.player.y = (r.y + r.h / 2) * ts;
    update(s, idle(), DT);
    return s.enemies.filter((e) => e.active);
  }

  it('spawned swarmer count matches the curve; substitute keeps the total + a chaser', () => {
    const depth = 6;
    const live = activateRoomEnemies(createGameState(), depth);
    const swarmers = live.filter((e) => e.type === 'swarmer').length;
    const chasers = live.filter((e) => e.type === 'chaser').length;
    expect(live.length).toBe(enemiesPerRoomForDepth(depth)); // substitute: total unchanged
    expect(swarmers).toBe(swarmerCountForDepth(depth));
    expect(swarmers).toBeGreaterThanOrEqual(1);
    expect(chasers).toBeGreaterThanOrEqual(1);
    expect(live[0].type).toBe('chaser'); // chasers-first: slot 0 stays a chaser
  });

  it('depth below swarmerMinDepth has no swarmers', () => {
    const live = activateRoomEnemies(createGameState(), DIFFICULTY.swarmerMinDepth - 1);
    expect(live.some((e) => e.type === 'swarmer')).toBe(false);
  });

  it('same seed + depth => identical type mix (deterministic)', () => {
    const a = activateRoomEnemies(createGameState(), 7);
    const b = activateRoomEnemies(createGameState(), 7);
    expect(a.map((e) => e.type)).toEqual(b.map((e) => e.type));
  });
});

describe('Enemies have soft bodies', () => {
  it('ROGUEDESCENT-T66 two ghouls from one side end up beside each other', () => {
    const s = arena();
    spawnEnemy(s.enemies, 24, 20, 1, 'chaser'); // the first arrives and winds up
    spawnEnemy(s.enemies, 27, 20, 1, 'chaser'); // the second walks up the same line
    const [a, b] = s.enemies.filter((e) => e.active);
    let apart = -1;
    for (let k = 0; k < 400 && apart < 0; k++) {
      updateEnemies(s, DT);
      if (b.phase === 'strike') apart = dist(a, b);
    }
    expect(apart).toBeGreaterThanOrEqual(0.6);
  });

  it('ROGUEDESCENT-T66 enemies on one point slide apart', () => {
    const run = (): number[] => {
      const s = arena();
      spawnEnemy(s.enemies, 26, 20, 1, 'chaser');
      spawnEnemy(s.enemies, 26, 20, 1, 'chaser');
      const [a, b] = s.enemies.filter((e) => e.active);
      for (let k = 0; k < 0.5 / DT; k++) updateEnemies(s, DT);
      return [a.x, a.y, b.x, b.y];
    };
    const first = run();
    expect(run()).toEqual(first); // the same every time
    expect(Math.hypot(first[0] - first[2], first[1] - first[3])).toBeGreaterThanOrEqual(0.6);
  });

  it('ROGUEDESCENT-T66 a crowd does not move an ogre that winds up', () => {
    const s = arena();
    spawnEnemy(s.enemies, 21.5, 20, 1, 'bruiser');
    spawnEnemy(s.enemies, 21.6, 20.2, 1, 'chaser');
    spawnEnemy(s.enemies, 21.4, 19.8, 1, 'chaser');
    const ogre = s.enemies.find((e) => e.active && e.type === 'bruiser')!;
    updateEnemies(s, DT); // chase -> telegraph
    expect(ogre.phase).toBe('telegraph');
    const { x, y } = ogre;
    for (let k = 0; k < 10; k++) updateEnemies(s, DT);
    expect(ogre.phase).toBe('telegraph');
    expect(ogre.x).toBe(x);
    expect(ogre.y).toBe(y);
  });

  it('ROGUEDESCENT-T66 a crowd does not move an ogre through the last step of its leap', () => {
    const s = arena();
    spawnEnemy(s.enemies, 21.5, 20, 1, 'bruiser');
    spawnEnemy(s.enemies, 21.6, 20.2, 1, 'chaser');
    spawnEnemy(s.enemies, 21.4, 19.8, 1, 'chaser');
    const ogre = s.enemies.find((e) => e.active && e.type === 'bruiser')!;
    s.player.health = 1e6;
    updateEnemies(s, DT); // chase -> telegraph
    const others = s.enemies.filter((e) => e.active && e !== ogre);
    let steps = 0;
    for (; ogre.phase !== 'recover' && steps < 200; steps++) {
      // Hold the others on top of the ogre so a push would show on any step.
      others[0].x = ogre.x + 0.1;
      others[0].y = ogre.y + 0.1;
      others[1].x = ogre.x + 0.1;
      others[1].y = ogre.y + 0.2;
      const before = { x: ogre.x, y: ogre.y };
      const wasStrike = ogre.phase === 'strike';
      updateEnemies(s, DT);
      if (wasStrike) {
        // Every leap step, including the one that ends it, goes straight along the marked line.
        const step = ENEMY_TYPES.bruiser.lungeSpeed * DT;
        expect(ogre.x - before.x).toBeCloseTo(ogre.lungeDirX * step, 9);
        expect(ogre.y - before.y).toBeCloseTo(ogre.lungeDirY * step, 9);
      }
    }
    expect(ogre.phase).toBe('recover');
  });

  it('ROGUEDESCENT-T66 a ghoul behind another still gets to strike', () => {
    const s = arena();
    spawnEnemy(s.enemies, 21.3, 20, 1, 'chaser');
    spawnEnemy(s.enemies, 26, 20, 1, 'chaser');
    const [a, b] = s.enemies.filter((e) => e.active);
    let struckA = false;
    let struckB = false;
    for (let k = 0; k < 600; k++) {
      s.player.health = 1e6; // the question is only whether each gets its blow
      updateEnemies(s, DT);
      struckA ||= a.struck;
      struckB ||= b.struck;
    }
    expect(struckA).toBe(true);
    expect(struckB).toBe(true);
  });

  describe('a full room', () => {
    /** World direction -> the screen axes that isoRotate turns back into it. */
    const screen = (wx: number, wy: number) => ({
      x: wx * Math.cos(ISO_YAW) - wy * Math.sin(ISO_YAW),
      y: wx * Math.sin(ISO_YAW) + wy * Math.cos(ISO_YAW),
    });

    /** A scripted hero clears the first room of a floor with ONE weapon, Heat off. It may
     *  restore the hero's health: the question is whether the room can end. */
    function clear(depth: number, weapon: 'sword' | 'bow'): { cleared: boolean; inside: boolean } {
      const s = createGameState();
      s.run.depth = depth;
      regenerate(s, s.seed);
      const i = s.rooms.findIndex((r) => r.phase === 'idle' && r.spawns.length > 0);
      const r = s.rooms[i].rect;
      const ts = s.room.tileSize;
      const cx = (r.x + r.w / 2) * ts;
      const cy = (r.y + r.h / 2) * ts;
      s.player.x = cx;
      s.player.y = cy;
      update(s, idle(), DT);
      expect(s.rooms[i].phase).toBe('active');
      let inside = true;
      for (let f = 0; f < 120 / DT && s.rooms[i].phase === 'active'; f++) {
        s.player.health = 1e6;
        let near: Enemy | undefined;
        for (const e of s.enemies) {
          if (!e.active) continue;
          if (!near || dist(e, s.player) < dist(near, s.player)) near = e;
        }
        const it = idle();
        if (near) {
          const gap = weapon === 'sword' ? MELEE.range * 0.5 : 4;
          let ux = cx - near.x;
          let uy = cy - near.y;
          const ul = Math.hypot(ux, uy) || 1;
          ux /= ul;
          uy /= ul;
          // The bow waits where it stands and walks up to a far enemy; the sword goes to it.
          if (weapon === 'sword' || dist(near, s.player) > 8) {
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
        for (const e of s.enemies) {
          if (!e.active) continue;
          if (e.x < r.x * ts || e.x > (r.x + r.w) * ts || e.y < r.y * ts || e.y > (r.y + r.h) * ts) inside = false;
        }
      }
      return { cleared: s.rooms[i].phase === 'cleared', inside };
    }

    it('ROGUEDESCENT-T66 a full room can still be won', () => {
      for (const depth of [1, 8]) {
        for (const weapon of ['sword', 'bow'] as const) {
          const got = clear(depth, weapon);
          expect(got.cleared, `depth ${depth}, ${weapon} alone`).toBe(true);
          expect(got.inside, `depth ${depth}, ${weapon} alone: every enemy stays inside`).toBe(true);
        }
      }
    });
  });
});
