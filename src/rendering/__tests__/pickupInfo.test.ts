import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGameState, regenerate } from '../../game/GameState';
import { spawnPickup, updatePickups, type Pickup } from '../../game/Pickup';
import { HUD_UI, SIM_DT } from '../../utils/constants';
import { openChoice, PickupInfo } from '../PickupInfo';
import { POWER_TEXT } from '../powerText';

const pick = (over: Partial<Pickup>): Pickup =>
  ({ active: true, x: 0, y: 0, kind: 'burn', pairId: 3, collected: false, spawnGrace: 0, ...over }) as Pickup;

describe('openChoice', () => {
  it('orders the two picks as they stand on the turned screen', () => {
    // Screen-right is +x and -y.
    const left = pick({ x: 4, y: 6, kind: 'burn' });
    const right = pick({ x: 6, y: 4, kind: 'crit' });
    expect(openChoice([right, left])).toEqual([left, right]);
    expect(openChoice([left, right])).toEqual([left, right]);
  });

  it('is closed once one of the two is taken', () => {
    expect(openChoice([pick({ active: false }), pick({ x: 2 })])).toBeNull();
  });

  it('does not pair picks of different choices, or single drops', () => {
    expect(openChoice([pick({ pairId: 1 }), pick({ pairId: 2 })])).toBeNull();
    expect(openChoice([pick({ pairId: -1 }), pick({ pairId: -1 })])).toBeNull();
  });
});

describe('POWER_TEXT', () => {
  it('fits a card on a small phone: a short name and one short sentence', () => {
    for (const { name, what } of Object.values(POWER_TEXT)) {
      expect(name.length).toBeLessThanOrEqual(11);
      expect(what.length).toBeLessThanOrEqual(36);
    }
  });
});

class TestElement {
  className = '';
  classList = {
    contains: (name: string) => this.className.split(' ').includes(name),
    toggle: (name: string, enabled: boolean) => {
      const classes = this.className.split(' ').filter((value) => value !== name);
      if (enabled) classes.push(name);
      this.className = classes.join(' ');
    },
  };
  children: TestElement[] = [];
  textContent = '';
  style = { display: '', visibility: '', setProperty: vi.fn() };
  setAttribute = vi.fn();

  append(...children: TestElement[]) {
    this.children.push(...children);
  }

  appendChild(child: TestElement) {
    this.append(child);
  }
}

function setupPickupInfo() {
  vi.stubGlobal('document', { createElement: () => new TestElement() });
  const app = new TestElement();
  const info = new PickupInfo(app as unknown as HTMLElement);
  const [root] = app.children;
  const state = createGameState();
  const chest = state.chests.find((chest) => chest.active)!;
  const x = chest.x;
  const y = chest.y;
  const room = chest.roomIndex;
  Object.assign(state.player, { x, y });

  function offerChoice() {
    spawnPickup(state.pickups, x + 1, y, 'ranged', room, 1);
    spawnPickup(state.pickups, x - 1, y, 'burn', room, 1);
  }

  function collectPower(now: number, slotTaken: boolean) {
    spawnPickup(state.pickups, x, y, 'crit', room);
    info.update(state, now - 1, slotTaken);
    updatePickups(state, SIM_DT);
    info.update(state, now, slotTaken);
  }

  return { state, root, offerChoice, collectPower, update: (now: number, slotTaken = false) => info.update(state, now, slotTaken) };
}

afterEach(() => vi.unstubAllGlobals());

it('ROGUEDESCENT-T29 the words about a power make room for the boss bar', () => {
  const { root, collectPower } = setupPickupInfo();
  collectPower(100, true);
  expect(root.classList.contains('is-visible')).toBe(true);
  expect(root.classList.contains('is-lower')).toBe(true);
  expect(root.children[0].children[0].textContent).toBe('CRIT');
});

it('ROGUEDESCENT-T29 words that moved down stay there until they go', () => {
  const { root, collectPower, offerChoice, update } = setupPickupInfo();
  collectPower(100, false);
  expect(root.classList.contains('is-lower')).toBe(false);
  update(101, true);
  expect(root.classList.contains('is-lower')).toBe(true);
  update(102);
  expect(root.classList.contains('is-lower')).toBe(true);
  expect(root.classList.contains('is-visible')).toBe(true);

  offerChoice();
  update(103);
  expect(root.classList.contains('is-lower')).toBe(false);
  expect(root.classList.contains('is-visible')).toBe(true);
  expect(root.children[0].children[0].textContent).toBe('BURN');
});

it('ROGUEDESCENT-T29 the cards of a choice stay in its room', () => {
  const { state, root, offerChoice, update } = setupPickupInfo();
  const { x, y } = state.player;
  offerChoice();
  update(100, true);
  expect(root.classList.contains('is-visible')).toBe(true);
  expect(root.classList.contains('is-lower')).toBe(true);

  Object.assign(state.player, state.spawn);
  update(101);
  expect(root.classList.contains('is-visible')).toBe(false);
  expect(state.pickups.filter((pickup) => pickup.active).map((pickup) => pickup.kind)).toEqual(['ranged', 'burn']);

  Object.assign(state.player, { x, y });
  update(102);
  expect(root.classList.contains('is-visible')).toBe(true);
  expect(root.classList.contains('is-lower')).toBe(false);
});

it('ROGUEDESCENT-T29 a new floor starts without the old line', () => {
  const { state, root, collectPower, update } = setupPickupInfo();
  collectPower(100, false);
  expect(root.classList.contains('is-visible')).toBe(true);

  regenerate(state, state.seed + 1);
  update(101);
  expect(root.classList.contains('is-visible')).toBe(false);
  expect(root.style.visibility).toBe('hidden');

  const { x, y } = state.player;
  spawnPickup(state.pickups, x, y, 'burn', 0);
  update(102);
  updatePickups(state, SIM_DT);
  update(103);
  expect(root.classList.contains('is-visible')).toBe(true);
  expect(root.style.visibility).toBe('');
  expect(root.children[0].children[0].textContent).toBe('BURN');
});

it('ROGUEDESCENT-T29 a choice in this room still shows both powers', () => {
  const { root, offerChoice, update } = setupPickupInfo();
  offerChoice();
  update(100);
  expect(root.classList.contains('is-visible')).toBe(true);
  expect(root.children.map((card) => card.style.display)).toEqual(['', '']);
  expect(root.children.map((card) => card.children.map((line) => line.textContent))).toEqual([
    ['BURN', 'Your hits set enemies on fire'],
    ['RANGED', 'One more bolt with every shot'],
  ]);
});

it('ROGUEDESCENT-T29 the line about a power still stays at the top for its time', () => {
  const { root, collectPower, update } = setupPickupInfo();
  collectPower(100, false);
  expect(root.children[1].style.display).toBe('none');
  update(100 + HUD_UI.pickupNewsMs - 1);
  expect(root.classList.contains('is-visible')).toBe(true);
  expect(root.classList.contains('is-lower')).toBe(false);
  update(100 + HUD_UI.pickupNewsMs);
  expect(root.classList.contains('is-visible')).toBe(false);
});
