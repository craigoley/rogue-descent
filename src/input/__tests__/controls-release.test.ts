import { afterEach, expect, it, vi } from 'vitest';
import { createIntent } from '../../game/Input';
import { TOUCH } from '../../utils/constants';
import { Controls } from '../Controls';

function heldControls() {
  const { applyKeys, updateRanged } = Controls.prototype as unknown as {
    applyKeys(): void;
    updateRanged(): void;
  };
  return {
    pressed: new Set<string>(),
    leftMouseDown: false,
    kHeld: false,
    isTouch: false,
    moveTouchAxes: null,
    intent: createIntent(),
    applyKeys,
    updateRanged,
  };
}

function createControls(maxTouchPoints = 0) {
  const element = () => Object.assign(new EventTarget(), {
    style: {},
    classList: { add: vi.fn(), remove: vi.fn(), toggle: vi.fn() },
    append: vi.fn(),
    appendChild: vi.fn(),
  });
  const target = element();
  const window = Object.assign(new EventTarget(), {
    innerWidth: 800,
    innerHeight: 600,
    setTimeout: vi.fn(),
  });
  const document = Object.assign(new EventTarget(), {
    body: target,
    hidden: false,
    createElement: element,
  });
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', document);
  vi.stubGlobal('navigator', { maxTouchPoints });
  return { controls: new Controls(), window, document, target };
}

function sendKey(target: EventTarget, type: 'keydown' | 'keyup', key: string) {
  target.dispatchEvent(Object.assign(new Event(type), { key, repeat: false }));
}

afterEach(() => vi.unstubAllGlobals());

it('ROGUEDESCENT-T2 releaseKeys stops the walk of a held key', () => {
  const held = heldControls();
  held.pressed.add('w').add('d');
  held.applyKeys();
  expect(held.intent).toMatchObject({ moveX: 1, moveY: -1 });

  Controls.prototype.releaseKeys.call(held);

  expect(held.pressed.size).toBe(0);
  expect(held.intent).toMatchObject({ moveX: 0, moveY: 0 });
});

it('ROGUEDESCENT-T2 releaseKeys stops the fire of a held button', () => {
  const held = heldControls();
  held.leftMouseDown = true;
  held.kHeld = true;
  held.updateRanged();
  expect(held.intent.ranged).toBe(true);

  Controls.prototype.releaseKeys.call(held);

  expect(held.intent.ranged).toBe(false);
});

it('ROGUEDESCENT-T2 a held key walks until its keyup', () => {
  const { controls, window } = createControls();
  sendKey(window, 'keydown', 'w');
  sendKey(window, 'keydown', 'd');
  expect(controls.intent).toMatchObject({ moveX: 1, moveY: -1 });

  sendKey(window, 'keyup', 'd');
  expect(controls.intent).toMatchObject({ moveX: 0, moveY: -1 });

  sendKey(window, 'keyup', 'w');
  expect(controls.intent).toMatchObject({ moveX: 0, moveY: 0 });
});

it('releases desktop input on window blur', () => {
  const { controls, window } = createControls();
  sendKey(window, 'keydown', 'w');
  window.dispatchEvent(Object.assign(new Event('mousedown'), { button: 0 }));
  expect(controls.intent).toMatchObject({ moveY: -1, ranged: true });

  window.dispatchEvent(new Event('blur'));

  expect(controls.intent).toMatchObject({ moveY: 0, ranged: false });
});

it('releases desktop input when the document becomes hidden', () => {
  const { controls, window, document } = createControls();
  sendKey(window, 'keydown', 'w');
  sendKey(window, 'keydown', 'k');

  document.dispatchEvent(new Event('visibilitychange'));
  expect(controls.intent).toMatchObject({ moveY: -1, ranged: true });

  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  expect(controls.intent).toMatchObject({ moveY: 0, ranged: false });
});

it('keeps active touch sticks and pending actions on blur', () => {
  const { controls, window, target } = createControls(2);
  const move = { identifier: 1, clientX: 100, clientY: 200 };
  const aim = { identifier: 2, clientX: 600, clientY: 200 };
  target.dispatchEvent(Object.assign(new Event('touchstart'), { changedTouches: [move, aim] }));
  target.dispatchEvent(Object.assign(new Event('touchmove'), {
    changedTouches: [
      { ...move, clientX: move.clientX + TOUCH.range },
      { ...aim, clientY: aim.clientY - TOUCH.range },
    ],
  }));
  sendKey(window, 'keydown', 'w');
  sendKey(window, 'keydown', ' ');
  sendKey(window, 'keydown', 'j');
  expect(controls.intent).toMatchObject({ moveX: 0, moveY: -1, dash: true, melee: true });

  window.dispatchEvent(new Event('blur'));

  expect(controls.aimEngaged).toBe(true);
  expect(controls.intent).toMatchObject({
    moveX: 1, moveY: 0, aimX: 0, aimY: -1, ranged: true, dash: true, melee: true,
  });

  target.dispatchEvent(Object.assign(new Event('touchcancel'), { changedTouches: [move, aim] }));
  window.dispatchEvent(new Event('blur'));
  expect(controls.aimEngaged).toBe(false);
  expect(controls.intent).toMatchObject({ moveX: 0, moveY: 0, ranged: true });
});

it('ROGUEDESCENT-T22 the walk stops when Command comes up', () => {
  const { controls, window } = createControls();
  sendKey(window, 'keydown', 'w');
  sendKey(window, 'keydown', 'Meta');
  expect(controls.intent).toMatchObject({ moveX: 0, moveY: -1 });

  sendKey(window, 'keyup', 'Meta');

  expect(controls.intent).toMatchObject({ moveX: 0, moveY: 0 });
});

it('ROGUEDESCENT-T22 the fire of K stops when Command comes up', () => {
  const { controls, window } = createControls();
  sendKey(window, 'keydown', 'k');
  sendKey(window, 'keydown', 'Meta');
  expect(controls.intent.ranged).toBe(true);

  sendKey(window, 'keyup', 'Meta');

  expect(controls.intent.ranged).toBe(false);
});

it('ROGUEDESCENT-T22 a held mouse button fires on after Command', () => {
  const { controls, window } = createControls();
  window.dispatchEvent(Object.assign(new Event('mousedown'), { button: 0 }));
  sendKey(window, 'keydown', 'Meta');
  expect(controls.intent.ranged).toBe(true);

  sendKey(window, 'keyup', 'Meta');
  expect(controls.intent.ranged).toBe(true);

  window.dispatchEvent(Object.assign(new Event('mouseup'), { button: 0 }));
  expect(controls.intent.ranged).toBe(false);
});

it('ROGUEDESCENT-T22 Shift does not stop the walk', () => {
  const { controls, window } = createControls();
  sendKey(window, 'keydown', 'w');
  sendKey(window, 'keydown', 'Shift');
  expect(controls.intent).toMatchObject({ moveX: 0, moveY: -1 });

  sendKey(window, 'keyup', 'Shift');
  expect(controls.intent).toMatchObject({ moveX: 0, moveY: -1 });

  sendKey(window, 'keyup', 'w');
  expect(controls.intent).toMatchObject({ moveX: 0, moveY: 0 });
});
