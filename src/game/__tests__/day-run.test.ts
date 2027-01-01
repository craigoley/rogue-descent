import { describe, expect, it } from 'vitest';
import { dayOf, daySeed, startDayRun } from '../DayRun';
import { generateDungeon, isConnected } from '../Dungeon';
import { createGameState, nextFloorSeed, type GameState, type RunConfig } from '../GameState';
import { NO_HEAT } from '../Heat';

/** What a player meets on floor 1: rooms, enemies, chests, altar. */
function floorOf(state: GameState): string {
  return JSON.stringify({
    seed: state.seed,
    spawn: state.spawn,
    solid: state.room.solid,
    rooms: state.rooms,
    chests: state.chests,
    altar: state.altar,
    bossRoom: state.bossRoom,
  });
}

const richConfig = (): RunConfig => ({
  unlocked: new Set(['altar', 'armored-chaser', 'fireRate', 'freeze', 'riposte']),
  runStart: 'freeze',
  heat: { ...NO_HEAT },
});

describe('the dungeon of the day', () => {
  it('ROGUEDESCENT-T34 the dungeon of the day is the same for everyone', () => {
    const plain = createGameState();
    const rich = createGameState(richConfig());
    startDayRun(plain, '2026-03-14');
    startDayRun(rich, '2026-03-14');
    expect(rich.seed).toBe(daySeed('2026-03-14'));
    expect(floorOf(rich)).toBe(floorOf(plain));
    expect(rich.config.day).toBe('2026-03-14');
    expect(rich.config.unlocked.size).toBe(0);
    expect(rich.config.runStart).toBeNull();
    expect(rich.config.heat).toEqual(NO_HEAT);
    expect(rich.run.depth).toBe(1);
  });

  it('ROGUEDESCENT-T34 each day has its own dungeon', () => {
    expect(dayOf(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(dayOf(new Date(2026, 11, 31))).toBe('2026-12-31');
    const seeds = new Set<number>();
    const start = new Date(2026, 0, 1);
    for (let i = 0; i < 800; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      seeds.add(daySeed(dayOf(d)));
    }
    expect(seeds.size).toBe(800);
    const a = createGameState();
    const b = createGameState();
    startDayRun(a, '2026-03-14');
    startDayRun(b, '2026-03-15');
    expect(floorOf(a)).not.toBe(floorOf(b));
  });

  it('ROGUEDESCENT-T34 every floor of the day can be reached', () => {
    const start = new Date(2026, 0, 1);
    for (let i = 0; i < 60; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const day = dayOf(d);
      let seed = daySeed(day);
      for (let depth = 1; depth <= 8; depth++) {
        if (depth > 1) seed = nextFloorSeed(seed, depth);
        const floor = generateDungeon(seed);
        expect(isConnected(floor), `${day} floor ${depth}`).toBe(true);
        expect(floor.bossRoom, `${day} floor ${depth}`).toBeGreaterThanOrEqual(0);
      }
    }
  });
});
