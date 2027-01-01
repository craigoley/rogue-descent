import { expect, it } from 'vitest';
import { createGameState, regenerate, startNewRun, update, type GameState } from '../../game/GameState';
import { createIntent } from '../../game/Input';
import type { RoomKind } from '../../game/RoomKinds';
import { SIM_DT } from '../../utils/constants';
import { RoomCall } from '../roomCall';

function enter(kind: RoomKind): GameState {
  const state = createGameState();
  state.run.depth = 3;
  regenerate(state, 777);
  for (const chest of state.chests) chest.active = false;
  enterRoom(state, kind);
  return state;
}

function enterRoom(state: GameState, kind: RoomKind): void {
  const room = state.rooms.findIndex((enc, i) => i !== 0 && i !== state.bossRoom && enc.kind === kind);
  const { x, y, w, h } = state.rooms[room].rect;
  // Enter on the room floor, off any corridor through it.
  for (let ty = y; ty < y + h; ty++) {
    for (let tx = x; tx < x + w; tx++) {
      if (state.room.corridor?.[ty * state.room.tilesX + tx]) continue;
      state.player.x = tx + 0.5;
      state.player.y = ty + 0.5;
      update(state, createIntent(), SIM_DT);
      expect(state.activeRoom).toBe(room);
      return;
    }
  }
  throw new Error(`No entry tile in ${kind}`);
}

function finishEnemies(state: GameState): void {
  for (const enemy of state.enemies) enemy.active = false;
  update(state, createIntent(), SIM_DT);
}

function placeMimicChest(state: GameState, room: number): void {
  const chest = state.chests[0];
  chest.active = true;
  chest.roomIndex = room;
  chest.x = state.player.x;
  chest.y = state.player.y;
  state.chestRng = { next: () => 0, int: (lo) => lo };
}

it('ROGUEDESCENT-T49 a mimic is called by its name', () => {
  const kinds: RoomKind[] = ['brawl', 'nest', 'crossfire', 'champion', 'ambush'];
  for (const kind of kinds) {
    const state = enter(kind);
    const calls = new RoomCall();
    const room = state.activeRoom;
    calls.next(state);
    for (let wave = 0; wave < state.rooms[room].later.length; wave++) {
      finishEnemies(state);
      expect(calls.next(state)).toBe('AMBUSH');
    }
    finishEnemies(state);
    expect(state.activeRoom).toBe(-1);
    expect(calls.next(state)).toBe('');

    placeMimicChest(state, room);
    update(state, createIntent(), SIM_DT);
    expect(state.activeRoom).toBe(room);
    expect(calls.next(state)).toBe('MIMIC');
    expect(calls.next(state)).toBe('');
    finishEnemies(state);
    expect(calls.next(state)).toBe('');
  }

  const state = enter('nest');
  const calls = new RoomCall();
  expect(calls.next(state)).toBe('NEST');
  const room = state.activeRoom;
  placeMimicChest(state, room);
  finishEnemies(state);
  expect(state.activeRoom).toBe(room);
  expect(state.chests[0].mimicFighting).toBe(true);
  expect(calls.next(state)).toBe('MIMIC');
  expect(calls.next(state)).toBe('');
});

it('ROGUEDESCENT-T49 the other rooms keep their calls', () => {
  const specialCalls = [['nest', 'NEST'], ['crossfire', 'CROSSFIRE'], ['champion', 'CHAMPION']] as const;
  for (const [kind, word] of specialCalls) {
    const state = enter(kind);
    const calls = new RoomCall();
    expect(calls.next(state)).toBe(word);
    expect(calls.next(state)).toBe('');
  }

  const state = enter('ambush');
  const calls = new RoomCall();
  expect(calls.next(state)).toBe('');
  finishEnemies(state);
  expect(calls.next(state)).toBe('AMBUSH');
  expect(calls.next(state)).toBe('');
  expect(new RoomCall().next(enter('brawl'))).toBe('');
});

it('a chest left behind on restart does not replace the next room call', () => {
  const state = createGameState();
  const calls = new RoomCall();
  startNewRun(state, 4);
  enterRoom(state, 'champion');
  expect(calls.next(state)).toBe('CHAMPION');

  // With seed 4, opening the champion room's chest first releases a mimic.
  // Seed 2 places one chest and deals a champion room at the same index.
  const chest = state.chests[1];
  expect(chest.roomIndex).toBe(state.activeRoom);
  state.player.x = chest.x;
  state.player.y = chest.y;
  finishEnemies(state);
  expect(calls.next(state)).toBe('MIMIC');

  state.player.health = 1;
  const intent = createIntent();
  for (let step = 0; step < 120 && state.player.alive; step++) update(state, intent, SIM_DT);
  expect(state.player.alive).toBe(false);

  startNewRun(state, 2);
  expect(calls.next(state)).toBe('');
  enterRoom(state, 'champion');
  expect(state.activeRoom).toBe(chest.roomIndex);
  expect(calls.next(state)).toBe('CHAMPION');
});
