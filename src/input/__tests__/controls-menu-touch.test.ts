import { afterEach, expect, it, vi } from 'vitest';
import { TOUCH } from '../../utils/constants';
import { Controls } from '../Controls';

interface TestTouchEvent {
  target: object;
  changedTouches: { identifier: number; clientX: number; clientY: number }[];
  preventDefault: () => void;
}

function setupControls() {
  const listeners = new Map<string, (event: TestTouchEvent) => void>();
  vi.stubGlobal('window', { innerWidth: 360, innerHeight: 640, addEventListener() {} });
  vi.stubGlobal('navigator', { maxTouchPoints: 1 });
  vi.stubGlobal('document', {
    createElement: () => ({
      style: {},
      classList: { add() {}, remove() {}, toggle() {} },
      append() {},
      appendChild() {},
      addEventListener() {},
    }),
  });
  const app = {
    addEventListener(type: string, listener: (event: TestTouchEvent) => void) {
      listeners.set(type, listener);
    },
    append() {},
    appendChild() {},
  };
  const controls = new Controls(app as unknown as HTMLElement);

  function touch(type: 'touchstart' | 'touchmove' | 'touchend', target: object, x: number, y: number) {
    const listener = listeners.get(type);
    if (!listener) throw new Error(`Missing ${type} listener`);
    const preventDefault = vi.fn();
    listener({ target, changedTouches: [{ identifier: 1, clientX: x, clientY: y }], preventDefault });
    return preventDefault;
  }

  return { controls, touch };
}

function targetWithin(ancestor: string) {
  const element = {};
  return {
    closest(selector: string) {
      return selector.split(',').some((part) => part.trim() === ancestor) ? element : null;
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

it('ROGUEDESCENT-T6 a tap on the settings neither fires nor starts a stick', () => {
  const { controls, touch } = setupControls();
  const settingsTargets = [
    { label: 'gear on the right', x: 330, target: targetWithin('button') },
    { label: 'settings row on the left', x: 165, target: targetWithin('button') },
    { label: 'panel heading on the left', x: 165, target: targetWithin('.hud-settings-panel') },
  ];

  for (const { label, x, target } of settingsTargets) {
    const preventDefault = touch('touchstart', target, x, 100);
    expect(controls.intent.ranged, label).toBe(false);
    expect(controls.aimEngaged, label).toBe(false);
    expect(preventDefault, label).toHaveBeenCalledOnce();

    touch('touchmove', target, x, 100 + TOUCH.range);
    expect(controls.intent, label).toMatchObject({ moveX: 0, moveY: 0, aimX: 0, aimY: 0 });

    touch('touchend', target, x, 100 + TOUCH.range);
    expect(controls.firePersistRemainingMs, label).toBe(0);
  }
});

it('ROGUEDESCENT-T6 a thumb on the right half of the scene still fires', () => {
  const { controls, touch } = setupControls();
  const scene = { closest: () => null };

  touch('touchstart', scene, 270, 320);
  expect(controls.aimEngaged).toBe(true);
  expect(controls.intent.ranged).toBe(true);

  touch('touchmove', scene, 270, 320 - TOUCH.range);
  expect(controls.intent).toMatchObject({ moveX: 0, moveY: 0, aimX: 0, aimY: -1, ranged: true });
});

it('ROGUEDESCENT-T6 a thumb dragged on the left half of the scene still walks', () => {
  const { controls, touch } = setupControls();
  const scene = {};

  touch('touchstart', scene, 90, 320);
  touch('touchmove', scene, 90 + TOUCH.range, 320);
  expect(controls.intent).toMatchObject({ moveX: 1, moveY: 0, ranged: false });

  touch('touchend', scene, 90 + TOUCH.range, 320);
  expect(controls.intent).toMatchObject({ moveX: 0, moveY: 0 });
});
