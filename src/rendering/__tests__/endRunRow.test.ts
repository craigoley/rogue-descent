import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createGameState, endRun } from '../../game/GameState';
import { HUD_UI } from '../../utils/constants';
import { canEndRun, EndRunRow } from '../EndRunRow';

class ButtonStub extends EventTarget {
  className = '';
  textContent = '';
  style = { display: '' };
  classList = {
    add: (name: string) => {
      if (!this.className.split(' ').includes(name)) this.className += ` ${name}`;
    },
    contains: (name: string) => this.className.split(' ').includes(name),
    remove: (name: string) => {
      this.className = this.className.split(' ').filter((part) => part !== name).join(' ');
    },
  };
}

function setup() {
  vi.stubGlobal('document', { createElement: () => new ButtonStub() });
  const panel = { children: [] as ButtonStub[], appendChild(child: ButtonStub) { this.children.push(child); } };
  const onEnd = vi.fn();
  const row = new EndRunRow(panel as unknown as HTMLElement, onEnd);
  const button = row.button as unknown as ButtonStub;
  const tap = (): void => void button.dispatchEvent(new Event('pointerdown', { cancelable: true }));
  return { row, button, panel, onEnd, tap };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('ROGUEDESCENT-T63 the pause offers to end a run that is under way', () => {
  const state = createGameState();
  expect(canEndRun(state)).toBe(false);
  state.run.kills = 1;
  expect(canEndRun(state)).toBe(true);

  const deeper = createGameState();
  deeper.run.depth = 2;
  expect(canEndRun(deeper)).toBe(true);
  deeper.run.depth = 5;
  expect(canEndRun(deeper)).toBe(true);

  const won = createGameState();
  won.run.depth = 3;
  won.runWon = true;
  expect(canEndRun(won)).toBe(false);
  endRun(deeper);
  expect(canEndRun(deeper)).toBe(false);

  const { row, button, panel } = setup();
  expect(panel.children).toEqual([button]);
  expect(button.className).toBe('hud-settings-row');
  expect(button.style.display).toBe('none');
  row.show(true);
  expect(button.style.display).toBe('');
  expect(button.textContent).toBe('End this run');
  row.show(false);
  expect(button.style.display).toBe('none');
});

it('ROGUEDESCENT-T63 one press or a double tap ends nothing', () => {
  const { row, button, onEnd, tap } = setup();
  row.show(true);
  tap();
  expect(onEnd).not.toHaveBeenCalled();
  expect(button.textContent).toBe('Sure? Press again');
  expect(button.classList.contains('is-armed')).toBe(true);

  // A double tap: the second press comes too soon.
  vi.advanceTimersByTime(HUD_UI.endRunSettleMs - 1);
  tap();
  expect(onEnd).not.toHaveBeenCalled();
  expect(button.textContent).toBe('Sure? Press again');

  // A held Enter repeats: its click is stopped.
  const repeat = new Event('keydown', { cancelable: true });
  Object.assign(repeat, { repeat: true });
  button.dispatchEvent(repeat);
  expect(repeat.defaultPrevented).toBe(true);
  const first = new Event('keydown', { cancelable: true });
  Object.assign(first, { repeat: false });
  button.dispatchEvent(first);
  expect(first.defaultPrevented).toBe(false);

  // Opening the pause anew asks from the start.
  vi.advanceTimersByTime(HUD_UI.endRunSettleMs);
  row.show(true);
  expect(button.textContent).toBe('End this run');
  expect(button.classList.contains('is-armed')).toBe(false);
  tap();
  expect(onEnd).not.toHaveBeenCalled();

  // A second press after the settle time ends the run, once.
  vi.advanceTimersByTime(HUD_UI.endRunSettleMs);
  tap();
  expect(onEnd).toHaveBeenCalledTimes(1);
});

it('ROGUEDESCENT-T63 a run without a kill has nothing to end', () => {
  const { row, button } = setup();
  const state = createGameState();
  row.show(canEndRun(state));
  expect(button.style.display).toBe('none');
  state.run.kills = 1;
  row.show(canEndRun(state));
  expect(button.style.display).toBe('');
  state.run.kills = 0;
  state.run.depth = 2;
  row.show(canEndRun(state));
  expect(button.style.display).toBe('');
});
