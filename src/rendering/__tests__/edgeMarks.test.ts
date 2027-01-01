import { afterEach, expect, it, vi } from 'vitest';
import { damageEnemy, damagePlayer } from '../../game/Combat';
import { spawnEnemy } from '../../game/Enemy';
import { activeEnemyProjectileCount } from '../../game/EnemyProjectile';
import { createGameState, update } from '../../game/GameState';
import { createIntent } from '../../game/Input';
import { createPlayer } from '../../game/Player';
import { CAMERA, ENEMY_TYPES, PALETTE, POOL, SIM_DT } from '../../utils/constants';
import { EdgeMarks, edgePoint } from '../EdgeMarks';
import { fightLean, viewBox } from '../viewFrame';

class TestElement {
  className = '';
  clientWidth = 390;
  clientHeight = 844;
  children: TestElement[] = [];
  attributes = new Map<string, string>();
  properties = new Map<string, string>();
  style = {
    color: '',
    setProperty: vi.fn((key: string, value: string) => this.properties.set(key, value)),
  };
  classList = {
    contains: (name: string) => this.className.split(' ').includes(name),
    toggle: vi.fn((name: string, enabled: boolean) => {
      const classes = this.className.split(' ').filter((value) => value !== name);
      if (enabled) classes.push(name);
      this.className = classes.join(' ');
    }),
  };

  appendChild(child: TestElement) {
    this.children.push(child);
  }

  setAttribute(key: string, value: string) {
    this.attributes.set(key, value);
  }
}

const ranged = ENEMY_TYPES.ranged;
const offset = ranged.preferredRange * Math.SQRT1_2;

function setup() {
  vi.stubGlobal('document', { createElement: () => new TestElement() });
  const host = new TestElement();
  const marks = new EdgeMarks(host as unknown as HTMLElement);
  const state = createGameState();
  const size = 40;
  const center = size / 2;
  state.room = { tilesX: size, tilesY: size, tileSize: 1, walls: [], solid: new Array<boolean>(size * size).fill(false) };
  state.rooms = [];
  state.player = createPlayer(center, center);
  spawnEnemy(state.enemies, center - offset, center + offset, 3, 'ranged');
  spawnEnemy(state.enemies, center + offset, center - offset, 3, 'ranged');

  const intent = createIntent();
  const pixels = { x: 0, y: 0 };
  const pitch = CAMERA.offsetY / Math.hypot(CAMERA.offsetX, CAMERA.offsetY, CAMERA.offsetZ);
  const draw = (alpha = 1) => {
    const width = host.clientWidth;
    const height = host.clientHeight;
    const { left, right, top, bottom } = viewBox(width, height);
    const lean = height > width ? fightLean(state.player.x, state.player.y, state.enemies) : 0;
    marks.sync(state, alpha, {
      worldToScreenPx(x, y) {
        const across = ((x - center) - (y - center)) * Math.SQRT1_2 - lean;
        const up = -((x - center) + (y - center)) * Math.SQRT1_2 * pitch;
        pixels.x = (across - left) / (right - left) * width;
        pixels.y = (top - up) / (top - bottom) * height;
        return pixels;
      },
    });
  };
  return {
    state, host, draw, center,
    step: () => update(state, intent, SIM_DT),
    visible: () => host.children.filter((mark) => mark.classList.contains('is-visible')),
  };
}

afterEach(() => vi.unstubAllGlobals());

it('ROGUEDESCENT-T45 an arrow points to each cultist outside the picture', () => {
  const { state, host, step, draw, visible } = setup();
  step();
  expect(state.enemies.slice(0, 2).map((e) => e.phase)).toEqual(['telegraph', 'telegraph']);
  draw();

  const [left, right] = host.children;
  expect(host.children).toHaveLength(POOL.enemies);
  expect(visible()).toEqual([left, right]);
  expect(parseFloat(left.properties.get('--x')!)).toBeCloseTo(0);
  expect(parseFloat(right.properties.get('--x')!)).toBeCloseTo(390);
  expect(left.properties.get('--turn')).toBe(`${Math.PI}rad`);
  expect(right.properties.get('--turn')).toBe('0rad');
  for (const mark of visible()) {
    expect(mark.attributes.get('aria-hidden')).toBe('true');
    expect(mark.style.color).toBe(`#${PALETTE.enemyTelegraph.toString(16)}`);
    expect(parseFloat(mark.properties.get('--y')!)).toBeCloseTo(844 * (1 + CAMERA.uprightFrameBiasY) / 2);
    mark.style.setProperty.mockClear();
    mark.classList.toggle.mockClear();
  }
  draw();
  for (const mark of visible()) {
    expect(mark.style.setProperty).not.toHaveBeenCalled();
    expect(mark.classList.toggle).not.toHaveBeenCalled();
  }
});

it('ROGUEDESCENT-T45 the arrow stands at the edge and points to the enemy', () => {
  const point = { x: 0, y: 0, turn: 0 };
  const cases = [
    { foe: [-30, 55], edge: [0, 40], turn: Math.PI - Math.atan(0.5) },
    { foe: [180, 55], edge: [120, 40], turn: Math.atan(0.25) },
    { foe: [60, -20], edge: [50, 0], turn: -Math.atan(2) },
    { foe: [60, 150], edge: [50, 85], turn: Math.atan(6.5) },
    { foe: [40, 150], edge: [40, 85], turn: Math.PI / 2 },
  ];
  for (const { foe, edge, turn } of cases) {
    expect(edgePoint(40, 20, foe[0], foe[1], 120, 85, point)).toBe(true);
    expect(point.x).toBeCloseTo(edge[0]);
    expect(point.y).toBeCloseTo(edge[1]);
    expect(point.turn).toBeCloseTo(turn);
  }
});

it('ROGUEDESCENT-T45 the arrow goes when the warning is over', () => {
  const { host, state, step, draw, visible } = setup();
  const [left, right] = host.children;
  step();
  draw();
  expect(visible()).toEqual([left, right]);

  host.clientWidth = 844;
  host.clientHeight = 390;
  draw();
  expect(visible()).toEqual([]);
  host.clientWidth = 390;
  host.clientHeight = 844;
  draw();
  expect(visible()).toEqual([left, right]);

  const enemy = state.enemies[1];
  damageEnemy(enemy, enemy.health, 0, 0, 0, state);
  draw();
  expect(visible()).toEqual([left]);
  for (let i = 0; i < Math.ceil((ranged.telegraph + ranged.strike) / SIM_DT); i++) step();
  expect(activeEnemyProjectileCount(state.enemyProjectiles)).toBe(1);
  draw();
  expect(visible()).toEqual([]);
});

it('ROGUEDESCENT-T45 an enemy in the picture has no arrow', () => {
  const { state, host, center, step, draw, visible } = setup();
  spawnEnemy(state.enemies, center + offset, center + offset, 3, 'ranged');
  draw();
  expect(visible()).toEqual([]);
  step();
  expect(state.enemies[2].phase).toBe('telegraph');
  draw();
  expect(visible()).toEqual(host.children.slice(0, 2));

  const right = state.enemies[1];
  right.y = right.x; // The two rendered endpoints straddle the screen edge.
  draw(0);
  expect(visible()).toEqual(host.children.slice(0, 2));
  draw(1);
  expect(visible()).toEqual(host.children.slice(0, 1));

  damagePlayer(state.player, state.player.health, state);
  step();
  expect(state.player.alive).toBe(false);
  draw();
  expect(visible()).toEqual([]);
});
