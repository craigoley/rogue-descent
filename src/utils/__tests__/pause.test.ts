import { afterEach, expect, test, vi } from 'vitest';
import { createIntent } from '../../game/Input';
import { dropPresses, simTime, whenPlayerLeaves } from '../pause';

afterEach(() => vi.unstubAllGlobals());

test('ROGUEDESCENT-T7 an open menu gives the fight no time', () => {
  expect(simTime(0.025, true)).toBe(0);
});

test('ROGUEDESCENT-T7 a dash or a swing pressed in a menu is dropped', () => {
  const held = { moveX: 1, moveY: -1, aimX: -1, aimY: 1, ranged: true };
  const intent = { ...createIntent(), ...held, dash: true, melee: true };

  dropPresses(intent);

  expect(intent).toEqual({ ...held, dash: false, melee: false, meleeHeld: false });
});

test('ROGUEDESCENT-T7 without a menu the fight gets the whole frame', () => {
  expect(simTime(0.025, false)).toBe(0.025);
});

function watchDeparture() {
  const pageWindow = new EventTarget();
  const pageDocument = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('window', pageWindow);
  vi.stubGlobal('document', pageDocument);
  const leave = vi.fn();
  whenPlayerLeaves(leave);
  return { pageWindow, pageDocument, leave };
}

test('ROGUEDESCENT-T23 another window and a hidden page both count as leaving', () => {
  const { pageWindow, pageDocument, leave } = watchDeparture();
  pageWindow.dispatchEvent(new Event('blur'));
  expect(leave).toHaveBeenCalledTimes(1);

  pageDocument.hidden = true;
  pageDocument.dispatchEvent(new Event('visibilitychange'));
  expect(leave).toHaveBeenCalledTimes(2);
});

test('ROGUEDESCENT-T23 coming back does not count as leaving', () => {
  const { pageWindow, pageDocument, leave } = watchDeparture();
  pageDocument.hidden = true;
  pageDocument.dispatchEvent(new Event('visibilitychange'));
  expect(leave).toHaveBeenCalledTimes(1);

  pageDocument.hidden = false;
  pageDocument.dispatchEvent(new Event('visibilitychange'));
  pageWindow.dispatchEvent(new Event('focus'));
  expect(leave).toHaveBeenCalledTimes(1);
});
