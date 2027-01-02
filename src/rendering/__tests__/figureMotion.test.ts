import { describe, expect, it } from 'vitest';
import { spawnEnemy } from '../../game/Enemy';
import { createGameState, update } from '../../game/GameState';
import { createIntent } from '../../game/Input';
import { createPlayer } from '../../game/Player';
import { FIGURE, MELEE, RANGED, TUNING, type EnemyType } from '../../utils/constants';
import { advanceGait, attackPose, heroFacing, legSwing, newGait, posesFor, resetGait, type Pose } from '../figureMotion';

const pose = (): Pose => ({ armL: 0, armR: 0, lean: 0 });
const DT = 1 / 60;

it('ROGUEDESCENT-T55 the hero looks where the sword goes', () => {
  const player = createPlayer(0, 0);
  player.swingX = -1;
  player.meleeCdTimer = MELEE.cooldown;
  const intent = createIntent();
  const out = { x: 0, y: 0 };

  expect(heroFacing(player, intent, out)).toEqual({ x: -1, y: 0 });
  player.meleeCdTimer = DT; // the arm is recovering after the floor arc fades
  expect(heroFacing(player, intent, out)).toEqual({ x: -1, y: 0 });
  const aimed = heroFacing(player, { ...intent, aimX: 1, aimY: 1 }, out);
  expect(aimed.x).toBeCloseTo(1);
  expect(aimed.y).toBeCloseTo(0);
  player.meleeCdTimer = 0;
  expect(heroFacing(player, intent, out)).toEqual({ x: 0, y: 1 });
});

it('ROGUEDESCENT-T65 the hero looks where the bolt goes', () => {
  const game = createGameState();
  for (const enemy of game.enemies) enemy.active = false;
  const player = game.player;
  const idle = createIntent();
  const out = { x: 0, y: 0 };
  update(game, { ...idle, moveX: 1, moveY: 1 }, DT);
  update(game, idle, DT);
  spawnEnemy(game.enemies, player.x + 4, player.y + 1);
  update(game, { ...idle, ranged: true }, DT);

  expect(heroFacing(player, idle, out)).toEqual({
    x: expect.closeTo(4 / Math.sqrt(17)), y: expect.closeTo(1 / Math.sqrt(17)),
  });
  expect(heroFacing(player, { ...idle, aimX: 1, aimY: -1 }, out)).toEqual({
    x: expect.closeTo(0), y: expect.closeTo(-1),
  });
  player.swingX = -1;
  player.meleeCdTimer = DT;
  expect(heroFacing(player, idle, out)).toEqual({ x: -1, y: 0 });

  const recoverySteps = Math.ceil(RANGED.cooldown / DT) + Math.ceil(TUNING.hitstop / DT) + 1;
  for (let i = 0; i < recoverySteps; i++) update(game, idle, DT);
  expect(player.rangedCdTimer).toBe(0);
  expect(heroFacing(player, idle, out)).toEqual({ x: player.facingX, y: player.facingY });
});

describe('attackPose', () => {
  const kinds = Object.keys(FIGURE.poses) as EnemyType[];

  it('each phase starts where the one before it ended, for every kind', () => {
    for (const kind of kinds) {
      const p = posesFor(kind);
      const at = (phase: 'chase' | 'telegraph' | 'strike' | 'recover', t: number) => attackPose(pose(), p, phase, t);
      for (const joint of ['armL', 'armR', 'lean'] as const) {
        expect(at('telegraph', 0)[joint]).toBeCloseTo(at('chase', 0)[joint]);
        expect(at('strike', 0)[joint]).toBeCloseTo(at('telegraph', 1)[joint]);
        expect(at('recover', 0)[joint]).toBeCloseTo(at('strike', 1)[joint]);
        expect(at('recover', 1)[joint]).toBeCloseTo(at('chase', 0)[joint]);
      }
    }
  });

  it('every kind leans back for its wind-up and forward for its blow', () => {
    for (const kind of kinds) {
      expect(attackPose(pose(), posesFor(kind), 'telegraph', 1).lean).toBeLessThan(0);
      expect(attackPose(pose(), posesFor(kind), 'strike', 1).lean).toBeGreaterThan(0);
    }
  });

  it('holds the end pose when a phase runs over its time', () => {
    const p = posesFor('bruiser');
    expect(attackPose(pose(), p, 'telegraph', 1.4)).toEqual(attackPose(pose(), p, 'telegraph', 1));
  });
});

describe('advanceGait', () => {
  /** Walk `n` frames at `speed` toward `heading` (world), facing +x. */
  const walk = (speed: number, heading: number, n = 60) => {
    const g = newGait();
    for (let i = 1; i <= n; i++) {
      const d = speed * DT * i;
      advanceGait(g, Math.cos(heading) * d, Math.sin(heading) * d, 0, DT);
    }
    return g;
  };

  it('takes steps while moving and stands still when not', () => {
    const g = walk(3, 0, 20);
    expect(g.amount).toBeGreaterThan(0.8);
    expect(Math.abs(legSwing(g))).toBeGreaterThan(0);
    for (let i = 0; i < 60; i++) advanceGait(g, g.x, g.y, 0, DT);
    expect(legSwing(g)).toBeCloseTo(0, 3);
  });

  it('walks backward, hips straight, when it backs away from what it faces', () => {
    const g = walk(3, Math.PI);
    expect(g.forward).toBe(-1);
    expect(g.turn).toBeCloseTo(0, 5);
  });

  it('never turns the hips past a quarter turn', () => {
    for (let a = 0; a < Math.PI * 2; a += 0.1) expect(Math.abs(walk(3, a).turn)).toBeLessThanOrEqual(Math.PI / 2 + 1e-9);
  });

  it('does not run on the spot when the figure is moved to a new place', () => {
    const g = walk(3, 0);
    advanceGait(g, 40, 40, 0, DT);
    expect(g.amount).toBe(0);
    resetGait(g, 5, 5);
    advanceGait(g, 5, 5, 0, DT);
    expect(legSwing(g)).toBeCloseTo(0, 10);
  });
});
