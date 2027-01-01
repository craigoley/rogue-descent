import { afterEach, expect, it, vi } from 'vitest';
import { startDayRun } from '../../game/DayRun';
import { BASE_RUN_CONFIG, createGameState, startNewRun, update, type GameState } from '../../game/GameState';
import { idle, placeInRoom, runFrames } from '../../game/__tests__/l1-harness';
import { ALTAR, BOSS_DEATH, DESCENT, MINIMAP, SIM_DT } from '../../utils/constants';
import { Minimap } from '../Minimap';

const GOLD = '#ffb300';
const PINK = '#ffa9e3';
const EDGE = '#2a2114';

type Paint = {
  method: 'fillRect' | 'strokeRect' | 'fill' | 'stroke';
  color: string;
  args: number[];
};

function canvasContext() {
  const paints: Paint[] = [];
  let arc: number[] = [];
  return {
    paints,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    scale: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    drawImage: vi.fn(),
    clearRect: vi.fn(() => { paints.length = 0; }),
    fillRect(...args: number[]) { paints.push({ method: 'fillRect', color: this.fillStyle, args }); },
    strokeRect(...args: number[]) { paints.push({ method: 'strokeRect', color: this.strokeStyle, args }); },
    beginPath() { arc = []; },
    arc(...args: number[]) { arc = args; },
    fill() { paints.push({ method: 'fill', color: this.fillStyle, args: arc }); },
    stroke() { paints.push({ method: 'stroke', color: this.strokeStyle, args: arc }); },
  };
}

function mountMap() {
  const visible = canvasContext();
  const background = canvasContext();
  const createElement = vi.fn()
    .mockReturnValueOnce({ style: {}, getContext: () => visible })
    .mockReturnValueOnce({ style: {}, getContext: () => background });
  vi.stubGlobal('document', { createElement });
  vi.stubGlobal('window', { devicePixelRatio: 1 });
  const map = new Minimap({ appendChild: vi.fn() } as unknown as HTMLElement);
  return {
    visible,
    background,
    draw(state: GameState) {
      map.update(state, 1);
      return visible.paints.slice();
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

function mapPoint(state: GameState, point: { x: number; y: number }) {
  const { tileSize, tilesX, tilesY } = state.room;
  const scale = (MINIMAP.size - 2 * MINIMAP.padding) * Math.SQRT2 / (tilesX + tilesY);
  return [(point.x / tileSize - tilesX / 2) * scale, (point.y / tileSize - tilesY / 2) * scale];
}

function chestSquare(state: GameState, chest: GameState['chests'][number], color = GOLD, method: Paint['method'] = 'fillRect') {
  const [x, y] = mapPoint(state, chest);
  const size = MINIMAP.chestMarkSize;
  return { method, color, args: [expect.closeTo(x - size / 2), expect.closeTo(y - size / 2), size, size] };
}

function circle(state: GameState, point: { x: number; y: number }, radius: number) {
  return [...mapPoint(state, point).map((coordinate) => expect.closeTo(coordinate)), radius, 0, Math.PI * 2];
}

function enterRoom(state: GameState, room: number): void {
  placeInRoom(state, room);
  update(state, idle(), SIM_DT);
  expect(state.activeRoom).toBe(room);
}

function defeatRoom(state: GameState, room: number): void {
  for (let wave = 0; wave <= state.rooms[room].later.length; wave++) {
    for (const enemy of state.enemies) enemy.active = false;
    update(state, idle(), SIM_DT);
  }
  expect(state.rooms[room].phase).toBe('cleared');
}

function openChest(state: GameState, chest: GameState['chests'][number]): void {
  enterRoom(state, chest.roomIndex);
  defeatRoom(state, chest.roomIndex);
  expect(chest.opened).toBe(false);
  Object.assign(state.player, { x: chest.x, y: chest.y });
  update(state, idle(), SIM_DT);
  expect(chest.opened).toBe(true);
}

function altarFloor(): GameState {
  const state = createGameState({ ...BASE_RUN_CONFIG, unlocked: new Set(['altar']) });
  enterRoom(state, state.bossRoom);
  defeatRoom(state, state.bossRoom);
  Object.assign(state.player, { x: state.stairs.x, y: state.stairs.y });
  const frames = Math.ceil(DESCENT.holdSec / SIM_DT) + Math.ceil(BOSS_DEATH.hitstop / SIM_DT) + 1;
  runFrames(state, idle, frames, (s) => s.run.depth === 2);
  expect(state.run.depth).toBe(2);
  expect(state.altar.roomIndex).toBeGreaterThanOrEqual(0);
  return state;
}

it('ROGUEDESCENT-T50 the map marks each shut chest', () => {
  const map = mountMap();
  for (const [seed, chestCount, mimic] of [[1, 2, false], [2, 1, true]] as const) {
    const state = createGameState();
    startNewRun(state, seed);
    const chests = state.chests.filter((chest) => chest.active);
    expect(chests).toHaveLength(chestCount);
    const arrival = map.draw(state);
    expect(map.visible.rotate).toHaveBeenLastCalledWith(Math.PI / 4);
    expect(arrival.filter((paint) => paint.color === GOLD)).toEqual(chests.map((chest) => chestSquare(state, chest)));
    expect(arrival.filter((paint) => paint.color === EDGE)).toEqual(
      chests.map((chest) => chestSquare(state, chest, EDGE, 'strokeRect')),
    );

    openChest(state, chests[0]);
    expect(chests[0].mimicFighting).toBe(mimic);
    expect(map.draw(state).filter((paint) => paint.color === GOLD)).toEqual(
      chests.slice(1).map((chest) => chestSquare(state, chest)),
    );
  }
});

it('ROGUEDESCENT-T50 the map marks the altar until it has traded', () => {
  const state = altarFloor();
  const { altar, player } = state;
  const map = mountMap();
  const mark = { method: 'stroke', color: PINK, args: circle(state, altar, MINIMAP.altarMarkRadius) };
  expect(map.draw(state).filter((paint) => paint.color === PINK)).toEqual([mark]);
  expect(map.visible.paints).toContainEqual({ ...mark, color: EDGE });

  player.pierceLevel = 2;
  enterRoom(state, altar.roomIndex);
  defeatRoom(state, altar.roomIndex);
  Object.assign(player, { x: altar.x - 2 * ALTAR.radius, y: altar.y });
  update(state, idle(), SIM_DT);
  Object.assign(player, { x: altar.x, y: altar.y });
  const holdFrames = Math.ceil(ALTAR.holdSec / SIM_DT);
  runFrames(state, idle, holdFrames - 1);
  expect(altar.got).toBeNull();
  expect(map.draw(state)).toContainEqual(mark);

  update(state, idle(), SIM_DT);
  expect(altar.got).not.toBeNull();
  expect(map.draw(state).filter((paint) => paint.method === 'stroke')).toEqual([]);
});

it('ROGUEDESCENT-T50 a new try at the same seed marks its chests again', () => {
  const state = createGameState();
  const day = '2027-01-01';
  startDayRun(state, day);
  const map = mountMap();
  const seed = state.seed;
  const initialMarks = map.draw(state).filter((paint) => paint.color === GOLD);
  expect(initialMarks.length).toBeGreaterThan(0);

  openChest(state, state.chests.find((chest) => chest.active)!);
  expect(map.draw(state).filter((paint) => paint.color === GOLD)).toHaveLength(initialMarks.length - 1);

  startDayRun(state, day);
  expect(state.seed).toBe(seed);
  expect(map.draw(state).filter((paint) => paint.color === GOLD)).toEqual(initialMarks);
  expect(map.background.clearRect).toHaveBeenCalledTimes(1);
});

it('ROGUEDESCENT-T50 no altar means no altar mark', () => {
  const state = createGameState();
  expect(state.altar.roomIndex).toBe(-1);
  expect(mountMap().draw(state).filter((paint) => paint.method === 'stroke')).toEqual([]);
});

it('ROGUEDESCENT-T50 the rooms on the map keep their colours', () => {
  const state = createGameState();
  const room = state.chests.find((chest) => chest.active)!.roomIndex;
  const map = mountMap();
  const amber = 'rgba(255, 204, 51, 0.28)';
  const teal = 'rgba(51, 255, 204, 0.18)';
  const crimson = 'rgba(200, 40, 55, 0.5)';
  const violet = 'rgba(180, 100, 255, 0.55)';

  enterRoom(state, room);
  const active = map.draw(state);
  expect(active.map((paint) => paint.color)).toContain(amber);
  expect(active.map((paint) => paint.color)).toContain(crimson);
  expect(active.findIndex((paint) => paint.color === amber)).toBeLessThan(active.findIndex((paint) => paint.color === GOLD));
  const activeRect = active.find((paint) => paint.color === amber)!.args;
  const bossRect = active.find((paint) => paint.color === crimson)!.args;

  defeatRoom(state, room);
  expect(map.draw(state)).toContainEqual({ method: 'fillRect', color: teal, args: activeRect });

  enterRoom(state, state.bossRoom);
  defeatRoom(state, state.bossRoom);
  const afterBoss = map.draw(state);
  expect(afterBoss).toContainEqual({ method: 'fillRect', color: violet, args: bossRect });
  expect(afterBoss.map((paint) => paint.color)).not.toContain(crimson);
});

it('ROGUEDESCENT-T50 the hero stays on top of the map', () => {
  const state = altarFloor();
  const { x, y } = state.altar;
  Object.assign(state.player, { x, y });
  const paints = mountMap().draw(state);
  expect(paints.some((paint) => paint.color === GOLD)).toBe(true);
  expect(paints).toContainEqual({ method: 'stroke', color: PINK, args: circle(state, { x, y }, MINIMAP.altarMarkRadius) });
  expect(paints.at(-1)).toEqual({ method: 'fill', color: MINIMAP.colors.player, args: circle(state, { x, y }, MINIMAP.dotRadius) });
});
