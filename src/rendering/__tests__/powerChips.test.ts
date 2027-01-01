import { afterEach, expect, it, vi } from 'vitest';
import { createGameState, startNewRun } from '../../game/GameState';
import { applyPickup } from '../../game/Pickup';
import { HUD_UI } from '../../utils/constants';
import { PowerChips } from '../PowerChips';

class TestElement {
  className = '';
  textContent = '';
  children: TestElement[] = [];
  style = { setProperty: vi.fn() };
  classList = {
    contains: (name: string) => this.className.split(' ').includes(name),
    toggle: (name: string, enabled: boolean) => {
      const classes = this.className.split(' ').filter((value) => value !== name);
      if (enabled) classes.push(name);
      this.className = classes.join(' ');
    },
  };

  appendChild(child: TestElement) {
    this.children.push(child);
  }
}

const DASH_POWERS = ['fasterRecharge', 'dashStrike', 'riposte'] as const;

function setup() {
  vi.stubGlobal('document', { createElement: () => new TestElement() });
  const host = new TestElement();
  const chips = new PowerChips(host as unknown as HTMLElement);
  const [row] = host.children;
  const state = createGameState();
  return {
    state,
    row,
    lit: () => row.children.filter((chip) => chip.classList.contains('is-on')),
    draw: (now = 100, reduceMotion = false) => chips.update(state.player, now, reduceMotion),
  };
}

afterEach(() => vi.unstubAllGlobals());

it('ROGUEDESCENT-T42 the three powers of the dash have a chip', () => {
  const { state, lit, draw } = setup();
  for (const kind of [...DASH_POWERS, 'extraCharge', 'health'] as const) applyPickup(state.player, kind);
  draw();
  expect(lit().map((chip) => chip.children[0].textContent)).toEqual(['FAST DASH', 'DASH STRIKE', 'RIPOSTE']);
  expect(lit().map((chip) => chip.className.split(' ')[1])).toEqual(['is-fast-dash', 'is-dash-strike', 'is-riposte']);
  draw(100 + HUD_UI.chipFlareMs);
  expect(lit()).toHaveLength(3);
});

it('ROGUEDESCENT-T42 a power without levels shows no pips', () => {
  const { state, lit, draw } = setup();
  for (const kind of DASH_POWERS) applyPickup(state.player, kind);
  draw();
  expect(lit().map((chip) => chip.children.map((child) => child.className))).toEqual([
    ['hud-chip-label'], ['hud-chip-label'], ['hud-chip-label'],
  ]);
});

it('ROGUEDESCENT-T42 many powers make the row tight', () => {
  const { state, row, lit, draw } = setup();
  for (const kind of ['melee', 'ranged', 'pierce', 'knockback', 'lifesteal', 'burn'] as const) {
    applyPickup(state.player, kind);
  }
  applyPickup(state.player, 'extraCharge');
  draw();
  expect(lit()).toHaveLength(6);
  expect(row.classList.contains('is-tight')).toBe(false);
  applyPickup(state.player, 'riposte');
  draw(101);
  expect(lit()).toHaveLength(7);
  expect(row.classList.contains('is-tight')).toBe(true);
});

it('ROGUEDESCENT-T42 a chip still shows its level and flares', () => {
  const { state, lit, draw } = setup();
  applyPickup(state.player, 'melee');
  draw(100);
  const [chip] = lit();
  const pips = chip.children[1].children;
  const filled = () => pips.map((pip) => pip.classList.contains('is-filled'));
  expect(filled()).toEqual([true, false, false]);
  expect(chip.classList.contains('is-flaring')).toBe(true);
  expect(chip.classList.contains('is-flaring-scale')).toBe(true);

  const afterFlare = 100 + HUD_UI.chipFlareMs;
  draw(afterFlare);
  expect(chip.classList.contains('is-flaring')).toBe(false);
  expect(chip.classList.contains('is-flaring-scale')).toBe(false);
  applyPickup(state.player, 'melee');
  draw(afterFlare + 1);
  expect(filled()).toEqual([true, true, false]);
  expect(chip.classList.contains('is-flaring')).toBe(true);
});

it('ROGUEDESCENT-T42 a chip stays calm with reduce motion', () => {
  const { state, lit, draw } = setup();
  applyPickup(state.player, 'burn');
  draw(100, true);
  const [chip] = lit();
  expect(chip.classList.contains('is-flaring')).toBe(true);
  expect(chip.classList.contains('is-flaring-scale')).toBe(false);
  draw(100 + HUD_UI.chipFlareMs, true);
  expect(chip.classList.contains('is-flaring')).toBe(false);
});

it('ROGUEDESCENT-T42 a new run starts without lit chips', () => {
  const { state, row, lit, draw } = setup();
  draw();
  expect(lit()).toEqual([]);
  for (const kind of ['melee', 'ranged', 'pierce', 'knockback', ...DASH_POWERS] as const) {
    applyPickup(state.player, kind);
  }
  draw(101);
  expect(lit()).toHaveLength(7);
  expect(row.classList.contains('is-tight')).toBe(true);
  startNewRun(state, state.seed + 1);
  draw(102);
  expect(lit()).toEqual([]);
  expect(row.classList.contains('is-tight')).toBe(false);
  expect(row.children.some((chip) => chip.classList.contains('is-flaring'))).toBe(false);
});
