import { afterEach, expect, it, vi } from 'vitest';
import { AIM, CAMERA, TOUCH } from '../../utils/constants';
import { Controls } from '../Controls';

const KEYS_HINT = 'WASD move · Mouse aim · L-click FIRE · R-click MELEE · Space DASH';

class TestElement extends EventTarget {
  className = '';
  textContent = '';
  style = { left: '', top: '' };
  children: TestElement[] = [];

  classList = {
    contains: (name: string) => this.className.split(' ').includes(name),
    add: (name: string) => {
      if (!this.classList.contains(name)) this.className += ` ${name}`;
    },
    remove: (...names: string[]) => {
      this.className = this.className.split(' ').filter((name) => !names.includes(name)).join(' ');
    },
    toggle: (name: string, enabled: boolean) => {
      if (enabled) this.classList.add(name);
      else this.classList.remove(name);
    },
  };

  append(...children: TestElement[]) {
    this.children.push(...children);
  }

  appendChild(child: TestElement) {
    this.append(child);
  }

  childWithClass(name: string) {
    const child = this.children.find((element) => element.classList.contains(name));
    if (!child) throw new Error(`Missing child with class ${name}`);
    return child;
  }
}

function setupControls(maxTouchPoints: number, finePointer: boolean) {
  vi.useFakeTimers();
  const app = new TestElement();
  const window = Object.assign(new EventTarget(), {
    innerWidth: 800,
    innerHeight: 600,
    matchMedia: (query: string) => ({ matches: query === '(hover: hover) and (pointer: fine)' && finePointer }),
    setTimeout: vi.fn(globalThis.setTimeout),
  });
  const document = Object.assign(new EventTarget(), { body: app, createElement: () => new TestElement() });
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', document);
  vi.stubGlobal('navigator', { maxTouchPoints });

  const controls = new Controls();
  const hint = app.childWithClass('touch-hint');
  const aim = app.childWithClass('touch-aim');

  function pressKey(key: string) {
    window.dispatchEvent(Object.assign(new Event('keydown'), { key, repeat: false }));
  }

  function touch(type: 'touchstart' | 'touchmove' | 'touchend', clientX: number, clientY = 200, identifier = 1) {
    app.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), {
      changedTouches: [{ identifier, clientX, clientY }],
    }));
  }

  return { app, controls, window, hint, aim, pressKey, touch };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('ROGUEDESCENT-T8 a laptop with a touch screen shows the keys and the mouse', () => {
  const { app, hint, aim, window } = setupControls(1, true);
  expect(hint.textContent).toBe(KEYS_HINT);
  expect(hint.classList.contains('is-touch')).toBe(false);
  expect(aim.classList.contains('is-home')).toBe(false);
  expect(app.childWithClass('touch-btn-melee').textContent).toBe('MELEE');
  expect(app.childWithClass('touch-btn-dash').childWithClass('touch-action-label').textContent).toBe('DASH');

  window.innerWidth += 100;
  window.dispatchEvent(new Event('resize'));
  expect(aim.classList.contains('is-home')).toBe(false);
});

it('ROGUEDESCENT-T8 the hint on a laptop with a touch screen fades by itself', () => {
  const { hint } = setupControls(1, true);
  vi.advanceTimersByTime(TOUCH.hintFadeMs - 1);
  expect(hint.classList.contains('is-hidden')).toBe(false);
  vi.advanceTimersByTime(1);
  expect(hint.classList.contains('is-hidden')).toBe(true);
});

it('ROGUEDESCENT-T8 the first key on a tablet brings the hint for the keys', () => {
  const { controls, window, hint, aim, pressKey, touch } = setupControls(1, false);
  window.dispatchEvent(Object.assign(new Event('mousemove'), { clientX: 120, clientY: 100 }));
  pressKey('Escape');
  expect(hint.textContent).toBe('Drag here to MOVE');
  expect(window.setTimeout).not.toHaveBeenCalled();

  touch('touchstart', 100);
  touch('touchend', 100);
  expect(hint.classList.contains('is-hidden')).toBe(true);

  pressKey('ArrowUp');
  expect(controls.intent.moveY).toBe(-1);
  expect(hint.textContent).toBe(KEYS_HINT);
  expect(hint.classList.contains('is-touch')).toBe(false);
  expect(hint.classList.contains('is-hidden')).toBe(false);
  expect(aim.classList.contains('is-home')).toBe(true);
  vi.advanceTimersByTime(TOUCH.hintFadeMs);
  expect(hint.classList.contains('is-hidden')).toBe(true);

  pressKey('J');
  expect(controls.intent.melee).toBe(true);
  expect(hint.classList.contains('is-hidden')).toBe(true);
  expect(window.setTimeout).toHaveBeenCalledOnce();

  for (const [key, intent] of [
    ['W', { moveY: -1 }],
    [' ', { dash: true }],
    ['Spacebar', { dash: true }],
    ['J', { melee: true }],
    ['K', { ranged: true }],
  ] as const) {
    const tablet = setupControls(1, false);
    tablet.pressKey(key);
    expect(tablet.hint.textContent, key).toBe(KEYS_HINT);
    expect(tablet.controls.intent, key).toMatchObject(intent);
    vi.advanceTimersByTime(TOUCH.hintFadeMs);
    expect(tablet.hint.classList.contains('is-hidden'), key).toBe(true);
  }
});

it('ROGUEDESCENT-T8 a phone still shows where to drag', () => {
  const { hint, aim, window, touch } = setupControls(1, false);
  expect(hint.textContent).toBe('Drag here to MOVE');
  expect(hint.classList.contains('is-touch')).toBe(true);
  expect(aim.classList.contains('is-home')).toBe(true);
  vi.advanceTimersByTime(TOUCH.hintFadeMs);
  expect(hint.classList.contains('is-hidden')).toBe(false);

  window.innerWidth += 100;
  window.dispatchEvent(new Event('resize'));
  const homeX = `${window.innerWidth - TOUCH.range - TOUCH.aimHomeMargin}px`;
  expect(aim.style.left).toBe(homeX);
  touch('touchstart', 600);
  touch('touchend', 600);
  expect(aim.classList.contains('is-home')).toBe(true);
  expect(aim.style.left).toBe(homeX);
});

it('ROGUEDESCENT-T8 a computer without a touch screen still shows the keys and the mouse', () => {
  const { hint, aim } = setupControls(0, true);
  expect(hint.textContent).toBe(KEYS_HINT);
  expect(hint.classList.contains('is-touch')).toBe(false);
  expect(aim.classList.contains('is-home')).toBe(false);
});

it('ROGUEDESCENT-T8 a thumb on the screen of a laptop still fires', () => {
  const { controls, aim, touch, window } = setupControls(1, true);
  touch('touchstart', 600);
  expect(controls.aimEngaged).toBe(true);
  expect(controls.intent.ranged).toBe(true);
  expect(aim.classList.contains('is-active')).toBe(true);

  window.dispatchEvent(new Event('resize'));
  expect(aim.style.left).toBe('600px');
  touch('touchmove', 600, 200 - TOUCH.range);
  expect(controls.intent).toMatchObject({ aimX: 0, aimY: -1, ranged: true });

  touch('touchend', 600, 200 - TOUCH.range);
  expect(controls.aimEngaged).toBe(false);
  expect(controls.intent.ranged).toBe(true);
  expect(controls.firePersistRemainingMs).toBe(AIM.firePersistMs);
  expect(aim.classList.contains('is-active')).toBe(false);
  expect(aim.classList.contains('is-home')).toBe(false);
});

it('ROGUEDESCENT-T15 a thumb takes the aim over after a mouse event', () => {
  const { controls, touch, window } = setupControls(1, false);
  window.dispatchEvent(Object.assign(new Event('mousemove'), { clientX: 120, clientY: 100 }));
  expect(controls.hasMouse).toBe(true);

  touch('touchstart', 600);
  expect(controls.hasMouse).toBe(false);
  touch('touchmove', 600, 200 - TOUCH.range);
  expect(controls.intent).toMatchObject({ aimX: 0, aimY: -1, ranged: true });
});

it('ROGUEDESCENT-T15 the last aim of the mouse does not stay', () => {
  const { controls, touch, window } = setupControls(1, false);
  window.dispatchEvent(Object.assign(new Event('mousemove'), { clientX: 120, clientY: 100 }));
  // The frame loop writes the cursor direction into the shared intent.
  controls.intent.aimX = 0.6;
  controls.intent.aimY = 0.8;

  touch('touchstart', 100);
  touch('touchmove', 100 + TOUCH.range);
  expect(controls.hasMouse).toBe(false);
  expect(controls.intent).toMatchObject({ aimX: 0, aimY: 0, moveX: 1, moveY: 0 });
});

it('ROGUEDESCENT-T15 a mouse that moves after a touch aims again', () => {
  const { controls, touch, window } = setupControls(1, true);
  touch('touchstart', 600);
  touch('touchmove', 600, 200 - TOUCH.range);
  touch('touchend', 600, 200 - TOUCH.range);
  expect(controls.hasMouse).toBe(false);

  window.dispatchEvent(Object.assign(new Event('mousemove'), { clientX: 120, clientY: 100 }));
  expect(controls).toMatchObject({ hasMouse: true, mouseX: 120, mouseY: 100 });
});

it('ROGUEDESCENT-T15 a second thumb leaves the aim of the first', () => {
  const { controls, touch } = setupControls(2, false);
  touch('touchstart', 600);
  touch('touchmove', 600, 200 - TOUCH.range);
  expect(controls.intent).toMatchObject({ aimX: 0, aimY: -1, ranged: true });

  touch('touchstart', 100, 200, 2);
  expect(controls.intent).toMatchObject({ aimX: 0, aimY: -1, ranged: true });
  touch('touchmove', 100 + TOUCH.range, 200, 2);
  expect(controls.intent).toMatchObject({ aimX: 0, aimY: -1, moveX: 1, moveY: 0, ranged: true });
});

it('ROGUEDESCENT-T19 the ring rests below the hero on an upright phone', () => {
  const { aim, window } = setupControls(1, false);
  window.innerWidth = 390;
  window.innerHeight = 844;
  window.dispatchEvent(new Event('resize'));

  expect(aim.style.top).toBe('644px');
  const centerY = Number.parseFloat(aim.style.top);
  const heroY = window.innerHeight * (1 + CAMERA.frameBiasY) / 2;
  // style.css places the 76px buttons 28px above the safe area.
  const buttonTop = window.innerHeight - (76 + 28 + 34);
  expect(centerY - TOUCH.range).toBeGreaterThan(heroY);
  expect(centerY + TOUCH.range).toBeLessThan(buttonTop);
});

it('ROGUEDESCENT-T19 the ring returns below the hero when the thumb lifts', () => {
  const { aim, touch, window } = setupControls(1, false);
  window.innerWidth = 390;
  window.innerHeight = 844;
  window.dispatchEvent(new Event('resize'));

  touch('touchstart', 270, 320);
  expect(aim.style.top).toBe('320px');

  touch('touchend', 270, 320);
  expect(aim.classList.contains('is-home')).toBe(true);
  expect(aim.style.top).toBe('644px');
});

it('ROGUEDESCENT-T19 the ring stays where it was on a phone on its side', () => {
  const { aim, window } = setupControls(1, false);
  window.innerWidth = 844;
  window.innerHeight = 390;
  window.dispatchEvent(new Event('resize'));

  expect(aim.style.top).toBe('234px');
});
