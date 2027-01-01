import { expect, it } from 'vitest';
import { spawnEnemy } from '../../game/Enemy';
import { createGameState, startNewRun, update, type GameState } from '../../game/GameState';
import { createIntent } from '../../game/Input';
import { dashMaxCharges } from '../../game/Player';
import { DASH, DESCENT, SIM_DT } from '../../utils/constants';
import { DodgeLesson } from '../dodgeLesson';

const KEY_WORDS = 'SPACE: DASH through attacks to DODGE';
const TOUCH_WORDS = 'DASH through attacks to DODGE';
const LESSON_STEPS = Math.round(3.5 / SIM_DT);

function step(state: GameState, frames = 1): void {
  const intent = createIntent();
  for (let i = 0; i < frames; i++) update(state, intent, SIM_DT);
}

function clearEnemies(state: GameState): void {
  for (const enemy of state.enemies) enemy.active = false;
}

function spawnChaser(state: GameState) {
  const { player, run, activeRoom } = state;
  expect(spawnEnemy(state.enemies, player.x, player.y, run.depth, 'chaser', activeRoom)).toBe(true);
  return state.enemies.find((enemy) => enemy.active)!;
}

function windUp(state: GameState): void {
  const chaser = spawnChaser(state);
  step(state);
  expect(chaser.phase).toBe('telegraph');
}

function enterNextRoom(state: GameState): void {
  const room = state.rooms.findIndex((enc, i) => i !== state.bossRoom && enc.phase === 'idle' && enc.later.length === 0);
  expect(room).toBeGreaterThan(0);
  const { x, y, w, h } = state.rooms[room].rect;
  const { tileSize, tilesX, corridor } = state.room;
  for (let ty = y; ty < y + h; ty++) {
    for (let tx = x; tx < x + w; tx++) {
      if (corridor?.[ty * tilesX + tx]) continue;
      state.player.x = (tx + 0.5) * tileSize;
      state.player.y = (ty + 0.5) * tileSize;
      step(state);
      expect(state.activeRoom).toBe(room);
      clearEnemies(state);
      return;
    }
  }
  throw new Error(`No entry tile in room ${room}`);
}

it('ROGUEDESCENT-T51 the lesson names the key', () => {
  const state = createGameState();
  const lesson = new DodgeLesson();
  windUp(state);

  expect(lesson.next(state, true)).toBe(KEY_WORDS);
  step(state);
  expect(lesson.next(state, false)).toBe(KEY_WORDS);
});

it('ROGUEDESCENT-T51 the lesson comes back until the first dash', () => {
  const state = createGameState();
  const lesson = new DodgeLesson();
  enterNextRoom(state);
  windUp(state);
  expect(lesson.next(state, true)).toBe(KEY_WORDS);
  step(state, LESSON_STEPS + 1);
  expect(lesson.next(state, true)).toBe('');

  clearEnemies(state);
  windUp(state); // A later wind-up in the same room cannot repeat the lesson.
  expect(lesson.next(state, true)).toBe('');

  for (const words of [TOUCH_WORDS, KEY_WORDS, '']) {
    clearEnemies(state);
    step(state);
    expect(state.activeRoom).toBe(-1);
    expect(lesson.next(state, true)).toBe('');
    enterNextRoom(state);
    windUp(state);
    expect(lesson.next(state, words !== TOUCH_WORDS)).toBe(words);
    clearEnemies(state);
    step(state, LESSON_STEPS + 1);
    expect(lesson.next(state, true)).toBe('');
  }

  const nextPage = new DodgeLesson();
  startNewRun(state, state.seed);
  enterNextRoom(state);
  windUp(state);
  expect(nextPage.next(state, true)).toBe(KEY_WORDS);
  clearEnemies(state);
  update(state, { ...createIntent(), dash: true }, SIM_DT);
  step(state, Math.ceil(DASH.duration / SIM_DT));
  expect(state.player.dashTimer).toBe(0);
  expect(state.player.dashCharges).toBeLessThan(dashMaxCharges(state.player));
  expect(nextPage.next(state, true)).toBe(KEY_WORDS);

  step(state, LESSON_STEPS);
  expect(state.player.dashCharges).toBe(dashMaxCharges(state.player));
  expect(state.activeRoom).toBe(-1);
  expect(nextPage.next(state, true)).toBe('');
  enterNextRoom(state);
  windUp(state);
  expect(nextPage.next(state, true)).toBe('');
  startNewRun(state, state.seed);
  expect(nextPage.next(state, true)).toBe('');
  enterNextRoom(state);
  windUp(state);
  expect(nextPage.next(state, true)).toBe('');
});

it('ROGUEDESCENT-T51 a new run takes the lesson away', () => {
  const state = createGameState();
  const lesson = new DodgeLesson();
  windUp(state);
  expect(lesson.next(state, true)).toBe(KEY_WORDS);
  startNewRun(state, state.seed);
  expect(state.time).toBe(0);
  expect(lesson.next(state, true)).toBe('');

  enterNextRoom(state);
  windUp(state);
  expect(lesson.next(state, true)).toBe(KEY_WORDS);
  // Set up a cleared boss and a player ready to take the stairs.
  state.bossDefeated = true;
  state.stairs.x = state.player.x;
  state.stairs.y = state.player.y;
  state.stairs.held = DESCENT.holdSec;
  step(state);
  expect(state.run.depth).toBe(2);
  expect(state.time).toBe(0);
  expect(lesson.next(state, true)).toBe('');
});

it('ROGUEDESCENT-T51 the first wind-up brings the lesson', () => {
  const state = createGameState();
  const lesson = new DodgeLesson();
  update(state, { ...createIntent(), dash: true }, SIM_DT);
  expect(state.player.dashCharges).toBeLessThan(dashMaxCharges(state.player));
  const chaser = spawnChaser(state);
  expect(chaser.phase).toBe('chase');
  expect(lesson.next(state, true)).toBe('');

  step(state);
  expect(chaser.phase).toBe('telegraph');
  expect(lesson.next(state, true)).toBe(KEY_WORDS);
  clearEnemies(state);
  step(state, LESSON_STEPS - 1);
  expect(lesson.next(state, true)).toBe(KEY_WORDS);
  // Paused renders see the same simulation time.
  expect(lesson.next(state, true)).toBe(KEY_WORDS);
  step(state, 2);
  expect(lesson.next(state, true)).toBe('');
});

it('ROGUEDESCENT-T51 a phone keeps the words of the lesson', () => {
  const state = createGameState();
  const lesson = new DodgeLesson();
  windUp(state);
  expect(lesson.next(state, false)).toBe(TOUCH_WORDS);
  step(state);
  expect(lesson.next(state, true)).toBe(TOUCH_WORDS);
});
