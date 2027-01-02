import { expect, it } from 'vitest';
import { DASH, DESCENT, SIM_DT } from '../../utils/constants';
import { arrivalOf, createGameState, nextFloorSeed, resumeRun, startNewRun, update, type GameState, type RunArrival } from '../GameState';
import { normalizeHeat } from '../Heat';
import { createIntent } from '../Input';

const build: RunArrival['player'] = {
  meleeLevel: 3,
  rangedLevel: 2,
  pierceLevel: 1,
  knockbackLevel: 2,
  extraChargeLevel: 2,
  fasterRecharge: true,
  dashStrike: true,
  riposte: true,
  lifestealLevel: 1,
  burnLevel: 3,
  chainLevel: 1,
  critLevel: 2,
  freezeLevel: 3,
  fireRateLevel: 1,
  hpLevel: 2,
  drLevel: 3,
  health: 57.5,
};

function takeStairs(game: GameState): void {
  // Begin just after the boss is beaten, with the hero standing at the exit.
  game.bossDefeated = true;
  game.stairs.x = game.player.x;
  game.stairs.y = game.player.y;
  const depth = game.run.depth;
  const idle = createIntent();
  for (let step = 0; step <= Math.ceil(DESCENT.holdSec / SIM_DT) && game.run.depth === depth; step++) {
    update(game, idle, SIM_DT);
  }
  expect(game.run.depth).toBe(depth + 1);
}

it('ROGUEDESCENT-T58 a resumed run stands on the same floor with the same powers', () => {
  const config = {
    unlocked: new Set(['altar', 'freeze', 'fireRate']),
    runStart: 'freeze',
    heat: normalizeHeat({ hardLabor: 2, crowd: 1, shieldWall: 1 }),
  };
  const game = createGameState();
  const firstSeed = 4242;
  startNewRun(game, firstSeed, config);
  Object.assign(game.player, build);
  Object.assign(game.run, { kills: 27, cleanBossKill: true, wildfireKills: 4, leanFirstDelivered: true, lastHitBy: 'ranged' });
  takeStairs(game);
  takeStairs(game);
  expect(game.run.depth).toBe(3);
  expect(game.seed).toBe(nextFloorSeed(nextFloorSeed(firstSeed, 2), 3));
  expect(game.altar.roomIndex).toBeGreaterThan(0);
  expect(game.chests.some((chest) => chest.active)).toBe(true);

  const arrival = arrivalOf(game);
  const diskArrival: RunArrival = JSON.parse(JSON.stringify(arrival));
  const resumed = createGameState();
  resumed.runOver = true;
  resumed.runWon = true;
  resumeRun(resumed, diskArrival);

  expect(resumed).toMatchObject({
    seed: game.seed,
    config,
    run: { ...game.run, lastHitBy: null },
    room: game.room,
    rooms: game.rooms,
    bossRoom: game.bossRoom,
    altar: game.altar,
    runOver: false,
    runWon: false,
    player: { ...build, ...game.spawn },
  });
  expect(resumed.chests.filter((chest) => chest.active)).toEqual(game.chests.filter((chest) => chest.active));
  expect(resumed.config.unlocked).toEqual(config.unlocked);
  expect(resumed.config.heat).toEqual(config.heat);
  expect(resumed.run.bosses).toEqual(game.run.bosses);
  for (const stream of ['dropRng', 'combatRng', 'chestRng'] as const) {
    const next = Array.from({ length: 3 }, () => game[stream].next());
    expect(Array.from({ length: 3 }, () => resumed[stream].next())).toEqual(next);
  }
  game.config.heat.crowd = 0;
  game.player.health = 1;
  game.run.bosses.reverse();
  expect(arrival).toEqual(diskArrival);
  diskArrival.config.unlocked.length = 0;
  diskArrival.config.heat.crowd = 0;
  diskArrival.bosses.reverse();
  expect(arrivalOf(resumed)).toEqual(arrival);
});

it('ROGUEDESCENT-T58 the stairs still carry every power', () => {
  const game = createGameState();
  Object.assign(game.player, build, { dashCharges: 0 });
  takeStairs(game);
  expect(game.player).toMatchObject({
    ...build,
    ...game.spawn,
    dashCharges: DASH.baseCharges + DASH.extraChargeBonus * build.extraChargeLevel,
  });
});
