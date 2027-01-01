import { describe, expect, it } from 'vitest';
import { Player, type Seen } from '../../../e2e/play/player';
import { ISO_YAW, SIM_DT } from '../../utils/constants';
import { createGameState, regenerate, update, type GameState } from '../GameState';
import { intent } from './l1-harness';

// The player of `npm run play` decides about 15 times a second. Between two decisions the hero goes on walking.
const DECISION_SEC = 0.065;
const LONGEST_SEC = 20;

/** A floor whose boss has just fallen, with the hero at an offset from the middle of the boss room. */
function afterTheBoss(seed: number, dx: number, dy: number): GameState {
  const s = createGameState();
  regenerate(s, seed);
  for (const room of s.rooms) room.phase = 'cleared';
  for (const enemy of s.enemies) enemy.active = false;
  for (const chest of s.chests) chest.active = false;
  const room = s.rooms[s.bossRoom];
  room.phase = 'active';
  s.activeRoom = s.bossRoom;
  s.boss = null;
  s.bossDefeated = true;
  s.player.x = room.rect.x + room.rect.w / 2 + dx;
  s.player.y = room.rect.y + room.rect.h / 2 + dy;
  return s;
}

const seenBy = (s: GameState): Seen => ({
  seed: s.seed,
  depth: s.run.depth,
  activeRoom: s.activeRoom,
  runOver: s.runOver,
  player: s.player,
  enemies: [],
  shots: [],
  pickups: s.pickups.filter((p) => p.active),
  chests: [],
  rooms: s.rooms.map((r) => r.phase),
  stairs: s.stairs.active ? s.stairs : null,
  boss: null,
});

/** Whether the play script's player gets to the next floor. */
function getsDown(s: GameState): boolean {
  const player = new Player();
  const from = s.seed;
  let owed = 0;
  for (let t = 0; t < LONGEST_SEC; t += DECISION_SEC) {
    const { x, y } = player.decide(seenBy(s)).move;
    // The game turns a direction on the screen into one on the floor, so this turns it the other way
    const moveX = x * Math.cos(ISO_YAW) - y * Math.sin(ISO_YAW);
    const moveY = x * Math.sin(ISO_YAW) + y * Math.cos(ISO_YAW);
    for (owed += DECISION_SEC; owed >= SIM_DT; owed -= SIM_DT) {
      update(s, intent({ moveX, moveY }), SIM_DT);
      if (s.seed !== from) return true;
    }
  }
  return false;
}

describe('The player of the play script', () => {
  it('stands on the open stairs until they take it down, wherever it comes from', () => {
    const stuck: string[] = [];
    for (const seed of [1, 2, 3, 17315990, 1897357478]) {
      for (const dx of [-2.1, -1.3, -0.5, 0, 0.9, 2.2]) {
        for (const dy of [-1.7, -0.8, 0, 0.45, 1.1, 1.9]) {
          if (!getsDown(afterTheBoss(seed, dx, dy))) stuck.push(`seed ${seed} from ${dx}, ${dy}`);
        }
      }
    }
    expect(stuck).toEqual([]);
  });
});
