import { afterEach, expect, it, vi } from 'vitest';
import { createGameState, update } from '../../game/GameState';
import { createIntent } from '../../game/Input';
import { DASH, SIM_DT, TOUCH, TUNING } from '../../utils/constants';
import { Controls } from '../Controls';

function heldControls() {
  const { applyKeys, updateMeleeHeld, updateRanged } = Controls.prototype as unknown as {
    applyKeys(): void;
    updateMeleeHeld(): void;
    updateRanged(): void;
  };
  return {
    pressed: new Set<string>(),
    leftMouseDown: false,
    rightMouseDown: false,
    kHeld: false,
    jHeld: false,
    meleeTouchHeld: false,
    isTouch: false,
    moveTouchAxes: null,
    intent: createIntent(),
    applyKeys,
    updateMeleeHeld,
    updateRanged,
  };
}

function createControls(maxTouchPoints = 0) {
  const element = () => Object.assign(new EventTarget(), {
    className: '',
    style: {},
    classList: { add: vi.fn(), remove: vi.fn(), toggle: vi.fn() },
    append: vi.fn(),
    appendChild: vi.fn((child: EventTarget & { className: string }) => child),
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
  const controls = new Controls();
  const button = (className: string) => target.appendChild.mock.calls
    .map(([child]) => child)
    .find((child) => child.className.split(' ').includes(className))!;
  return { controls, window, document, target, button };
}

function sendKey(target: EventTarget, type: 'keydown' | 'keyup', key: string, repeat = false) {
  target.dispatchEvent(Object.assign(new Event(type), { key, repeat }));
}

function sendMouse(target: EventTarget, type: 'mousedown' | 'mouseup', button: number) {
  target.dispatchEvent(Object.assign(new Event(type), { button, clientX: 100, clientY: 100 }));
}

function sendTouchEnd(target: EventTarget, type: 'touchend' | 'touchcancel') {
  target.dispatchEvent(Object.assign(new Event(type), { targetTouches: [] }));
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

it('ROGUEDESCENT-T54 keys, mouse and touch can all hold the sword button', () => {
  const { controls, window, button } = createControls(2);
  const melee = button('touch-btn-melee');
  const { intent } = controls;

  sendKey(window, 'keydown', 'j');
  expect(intent).toMatchObject({ melee: true, meleeHeld: true });
  intent.melee = false; // The sim consumed the press.
  sendKey(window, 'keydown', 'j', true);
  expect(intent).toMatchObject({ melee: false, meleeHeld: true });
  sendKey(window, 'keyup', 'j');
  expect(intent.meleeHeld).toBe(false);

  sendMouse(window, 'mousedown', 2);
  expect(intent).toMatchObject({ melee: true, meleeHeld: true });
  sendMouse(window, 'mouseup', 0);
  expect(intent.meleeHeld).toBe(true);
  sendMouse(window, 'mouseup', 2);
  expect(intent).toMatchObject({ melee: true, meleeHeld: false });
  intent.melee = false;

  for (const end of ['touchend', 'touchcancel'] as const) {
    melee.dispatchEvent(new Event('touchstart'));
    expect(intent).toMatchObject({ melee: true, meleeHeld: true });
    intent.melee = false;
    sendTouchEnd(melee, end);
    expect(intent).toMatchObject({ melee: false, meleeHeld: false });
  }

  sendKey(window, 'keydown', 'j');
  sendMouse(window, 'mousedown', 2);
  melee.dispatchEvent(new Event('touchstart'));
  sendMouse(window, 'mouseup', 2);
  sendKey(window, 'keyup', 'j');
  expect(intent.meleeHeld).toBe(true);
  sendTouchEnd(melee, 'touchend');
  expect(intent.meleeHeld).toBe(false);

  intent.melee = false;
  sendMouse(melee, 'mousedown', 0);
  expect(intent).toMatchObject({ melee: true, meleeHeld: false });
});

it('ROGUEDESCENT-T54 leaving the game lets go of the sword button', () => {
  const { controls, window, document, button } = createControls(2);
  const melee = button('touch-btn-melee');
  const holdSword = () => {
    sendKey(window, 'keydown', 'j');
    sendMouse(window, 'mousedown', 2);
    melee.dispatchEvent(new Event('touchstart'));
    expect(controls.intent.meleeHeld).toBe(true);
  };

  holdSword();
  window.dispatchEvent(new Event('blur'));
  expect(controls.intent.meleeHeld).toBe(false);

  holdSword();
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  expect(controls.intent.meleeHeld).toBe(false);

  document.hidden = false;
  holdSword();
  sendKey(window, 'keydown', 'Meta');
  sendKey(window, 'keyup', 'Meta');
  expect(controls.intent.meleeHeld).toBe(true); // Right mouse remains down.
  sendMouse(window, 'mouseup', 2);
  expect(controls.intent.meleeHeld).toBe(false); // J and MELEE were cleared.
  sendKey(window, 'keydown', 'j', true);
  expect(controls.intent.meleeHeld).toBe(false);
});

it('ROGUEDESCENT-T54 a held dash button dashes once', () => {
  const { controls, window, button } = createControls(2);
  const dash = button('touch-btn-dash');
  for (const input of ['key', 'touch']) {
    const state = createGameState();
    if (input === 'key') sendKey(window, 'keydown', ' ');
    else dash.dispatchEvent(new Event('touchstart'));

    let dashes = 0;
    for (let step = 0; step <= 2 * Math.ceil(TUNING.dashRecharge / SIM_DT); step++) {
      if (input === 'key' && step > 0) sendKey(window, 'keydown', ' ', true);
      if (input === 'touch' && step > 0) dash.dispatchEvent(new Event('touchmove'));
      update(state, controls.intent, SIM_DT);
      if (state.player.dashTimer === DASH.duration) dashes++;
    }
    expect(dashes).toBe(1);
    expect(state.player.dashCharges).toBe(DASH.baseCharges);

    if (input === 'key') sendKey(window, 'keyup', ' ');
    else sendTouchEnd(dash, 'touchend');
  }
});
