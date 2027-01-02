import { afterEach, expect, it, vi } from 'vitest';
import { spawnEnemy } from '../../game/Enemy';
import { createGameState, update } from '../../game/GameState';
import { AIM, CAMERA, RANGED, SIM_DT, TOUCH, TUNING } from '../../utils/constants';
import { Controls } from '../Controls';

const KEYS_HINT = 'WASD move · Mouse aim · L-click FIRE · R-click MELEE · Space DASH';
const KEYS_ONLY_HINT = 'WASD move and aim · K FIRE · J MELEE · Space DASH';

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

  function pressKey(key: string, repeat = false) {
    window.dispatchEvent(Object.assign(new Event('keydown'), { key, repeat }));
  }

  function releaseKey(key: string) {
    window.dispatchEvent(Object.assign(new Event('keyup'), { key }));
  }

  function mouse(type: 'mousemove' | 'mousedown' | 'mouseup', clientX: number, clientY: number, button = 0) {
    window.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { clientX, clientY, button }));
  }

  function touch(type: 'touchstart' | 'touchmove' | 'touchend', clientX: number, clientY = 200, identifier = 1) {
    app.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), {
      changedTouches: [{ identifier, clientX, clientY }],
    }));
  }

  return { app, controls, window, hint, aim, pressKey, releaseKey, mouse, touch };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('ROGUEDESCENT-T51 the controls tell keys from fingers', () => {
  expect(setupControls(0, true).controls.keysLead).toBe(true);
  expect(setupControls(1, true).controls.keysLead).toBe(true);

  const { controls, pressKey } = setupControls(1, false);
  expect(controls.keysLead).toBe(false);
  pressKey('Escape');
  expect(controls.keysLead).toBe(false);
  pressKey('ArrowUp');
  expect(controls.keysLead).toBe(true);
  vi.advanceTimersByTime(TOUCH.hintFadeMs);
  expect(controls.keysLead).toBe(true);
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

it('ROGUEDESCENT-T52 a pause brings the hint back', () => {
  const { controls, hint } = setupControls(0, true);
  vi.advanceTimersByTime(TOUCH.hintFadeMs);
  expect(hint.classList.contains('is-hidden')).toBe(true);

  controls.holdHint(true);
  expect(hint.classList.contains('is-held')).toBe(true);
  expect(hint.classList.contains('is-hidden')).toBe(true);
  expect(hint.textContent).toBe(KEYS_HINT);

  controls.holdHint(false);
  expect(hint.classList.contains('is-held')).toBe(false);
  expect(hint.classList.contains('is-hidden')).toBe(true);
});

it('ROGUEDESCENT-T52 a pause shows the hint that fits the player', () => {
  const { controls, hint, pressKey } = setupControls(1, false);
  pressKey('ArrowUp');
  vi.advanceTimersByTime(TOUCH.hintFadeMs);
  pressKey('Escape');

  controls.holdHint(true);
  expect(hint.classList.contains('is-held')).toBe(true);
  expect(hint.classList.contains('is-hidden')).toBe(true);
  expect(hint.classList.contains('is-touch')).toBe(false);
  expect(hint.textContent).toBe(KEYS_ONLY_HINT);
});

it('ROGUEDESCENT-T52 a pause does not move the fade', () => {
  const { controls, hint } = setupControls(1, true);
  vi.advanceTimersByTime(1);
  controls.holdHint(true);
  vi.advanceTimersByTime(TOUCH.hintFadeMs - 2);
  controls.holdHint(false);
  expect(hint.classList.contains('is-held')).toBe(false);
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
  expect(hint.textContent).toBe(KEYS_ONLY_HINT);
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
    expect(tablet.hint.textContent, key).toBe(KEYS_ONLY_HINT);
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

it('ROGUEDESCENT-T26 the keys take the aim from a mouse that rests', () => {
  for (const key of ['J', 'K']) {
    const { controls, mouse, pressKey, releaseKey } = setupControls(0, true);
    const game = createGameState();
    for (const enemy of game.enemies) enemy.active = false;

    pressKey('D');
    update(game, controls.intent, SIM_DT);
    releaseKey('D');
    const { x, y, facingX, facingY } = game.player;

    mouse('mousemove', 120, 100);
    // The frame loop writes the cursor direction. Here it points away from D.
    Object.assign(controls.intent, { aimX: -0.8, aimY: 0.6 });
    vi.advanceTimersByTime(1500);
    pressKey(key);
    expect(controls.hasMouse, key).toBe(false);
    expect(controls.intent, key).toMatchObject({ aimX: 0, aimY: 0, moveX: 0, moveY: 0 });

    if (key === 'J') {
      spawnEnemy(game.enemies, x + facingX, y + facingY);
      const enemy = game.enemies.find((enemy) => enemy.active)!;
      const health = enemy.health;
      update(game, controls.intent, SIM_DT);
      expect(enemy.health).toBe(health - TUNING.meleeDamage);
    } else {
      update(game, controls.intent, SIM_DT);
      const shot = game.projectiles.find((shot) => shot.active)!;
      expect(shot.vx).toBeCloseTo(facingX * RANGED.speed);
      expect(shot.vy).toBeCloseTo(facingY * RANGED.speed);
    }
  }
});

it('ROGUEDESCENT-T26 the mouse takes the aim back when it is used', () => {
  const { controls, mouse, pressKey, releaseKey } = setupControls(0, true);
  mouse('mousemove', 120, 100);
  vi.advanceTimersByTime(AIM.mouseRestMs);
  pressKey('J');
  releaseKey('J');
  expect(controls.hasMouse).toBe(false);

  mouse('mousemove', 120, 100);
  expect(controls.hasMouse).toBe(false);
  mouse('mousemove', 120, 101);
  expect(controls).toMatchObject({ hasMouse: true, mouseX: 120, mouseY: 101 });

  for (const button of [0, 2]) {
    vi.advanceTimersByTime(AIM.mouseRestMs);
    pressKey('J');
    releaseKey('J');
    expect(controls.hasMouse, `before button ${button}`).toBe(false);
    controls.intent.melee = false;
    mouse('mousedown', 150, 140, button);
    expect(controls, `button ${button}`).toMatchObject({ hasMouse: true, mouseX: 150, mouseY: 140 });
    expect(controls.intent).toMatchObject({ ranged: button === 0, melee: button === 2 });
    mouse('mouseup', 150, 140, button);
  }
});

it('ROGUEDESCENT-T26 the first key on a tablet names the keys that fight', () => {
  const { hint, pressKey } = setupControls(1, false);
  pressKey('W');
  expect(hint.textContent).toBe(KEYS_ONLY_HINT);
  expect(hint.classList.contains('is-hidden')).toBe(false);
});

it('ROGUEDESCENT-T26 a computer names the keys that fight when no button was used', () => {
  const { hint, mouse, pressKey, window } = setupControls(0, true);
  mouse('mousemove', 120, 100);
  pressKey('W');
  expect(hint.textContent).toBe(KEYS_HINT);
  vi.advanceTimersByTime(TOUCH.hintFadeMs);
  expect(hint.classList.contains('is-hidden')).toBe(true);
  pressKey('W', true);
  pressKey(' ');
  expect(hint.classList.contains('is-hidden')).toBe(true);

  pressKey('ArrowUp');
  expect(hint.textContent).toBe(KEYS_ONLY_HINT);
  vi.advanceTimersByTime(TOUCH.hintFadeMs - 1);
  expect(hint.classList.contains('is-hidden')).toBe(false);
  vi.advanceTimersByTime(1);
  expect(hint.classList.contains('is-hidden')).toBe(true);
  pressKey('D');
  expect(hint.classList.contains('is-hidden')).toBe(true);
  expect(window.setTimeout).toHaveBeenCalledTimes(2);
});

it('ROGUEDESCENT-T26 no second hint for a player who already attacks', () => {
  for (const attack of [0, 2, 1, 'J', 'K', 'menu click']) {
    const { hint, mouse, pressKey, window } = setupControls(0, true);
    if (typeof attack === 'number') {
      mouse('mousedown', 120, 100, attack);
      mouse('mouseup', 120, 100, attack);
    } else if (attack === 'menu click') {
      window.dispatchEvent(Object.assign(new Event('pointerdown', { cancelable: true }), { pointerType: 'mouse' }));
    } else {
      pressKey(attack);
    }
    vi.advanceTimersByTime(TOUCH.hintFadeMs);
    pressKey('W');
    expect(hint.textContent, String(attack)).toBe(KEYS_HINT);
    expect(hint.classList.contains('is-hidden'), String(attack)).toBe(true);
    expect(window.setTimeout).toHaveBeenCalledOnce();
  }
});

it('ROGUEDESCENT-T26 a mouse in use keeps the aim', () => {
  const { controls, mouse, pressKey, releaseKey } = setupControls(0, true);
  mouse('mousemove', 120, 100);
  Object.assign(controls.intent, { aimX: 0.6, aimY: 0.8 });

  pressKey('J');
  vi.advanceTimersByTime(AIM.mouseRestMs);
  pressKey('J', true);
  expect(controls.hasMouse).toBe(true);
  releaseKey('J');

  for (const event of ['mousemove', 'mousedown', 'mouseup'] as const) {
    vi.advanceTimersByTime(AIM.mouseRestMs);
    mouse(event, 120, 100, 2);
    vi.advanceTimersByTime(1499);
    pressKey('K');
    expect(controls.hasMouse, event).toBe(true);
    expect(controls.intent, event).toMatchObject({ aimX: 0.6, aimY: 0.8 });
    releaseKey('K');
  }
});

it('ROGUEDESCENT-T26 a held mouse button keeps the aim', () => {
  const { controls, mouse, pressKey } = setupControls(0, true);
  mouse('mousemove', 120, 100);
  mouse('mousedown', 120, 100);
  Object.assign(controls.intent, { aimX: 0.6, aimY: 0.8 });
  vi.advanceTimersByTime(AIM.mouseRestMs);

  pressKey('J');
  expect(controls.hasMouse).toBe(true);
  expect(controls.intent).toMatchObject({ aimX: 0.6, aimY: 0.8, melee: true, ranged: true });
});

it('ROGUEDESCENT-T26 a key leaves the aim of a thumb alone', () => {
  const { controls, mouse, pressKey, touch } = setupControls(1, false);
  mouse('mousemove', 120, 100);
  touch('touchstart', 600);
  touch('touchmove', 600, 200 - TOUCH.range);
  vi.advanceTimersByTime(AIM.mouseRestMs);

  pressKey('J');
  expect(controls.hasMouse).toBe(false);
  expect(controls.intent).toMatchObject({ aimX: 0, aimY: -1, melee: true, ranged: true });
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

it('ROGUEDESCENT-T67 a long drag keeps its direction', () => {
  const { controls, touch } = setupControls(1, false);
  // 120 px right and 40 px down: 18 degrees below the horizontal, not 34.
  touch('touchstart', 90, 320);
  touch('touchmove', 90 + 120, 320 + 40);
  const move = controls.intent;
  expect(Math.atan2(move.moveY, move.moveX)).toBeCloseTo(Math.atan2(40, 120), 9);

  touch('touchstart', 500, 320, 2);
  touch('touchmove', 500 + 180, 320 + 60, 2);
  expect(Math.atan2(controls.intent.aimY, controls.intent.aimX)).toBeCloseTo(Math.atan2(60, 180), 9);
});

it('ROGUEDESCENT-T67 the way back is short after a long drag', () => {
  const { controls, touch } = setupControls(1, false);
  touch('touchstart', 90, 320);
  touch('touchmove', 90 + 300, 320);
  expect(controls.intent.moveX).toBe(1);

  // 300 px out, the middle trails to 240; a little more than the radius back it turns.
  touch('touchmove', 240 - TOUCH.range - 5, 320);
  expect(controls.intent.moveX).toBeLessThan(0);
});

it('ROGUEDESCENT-T67 a thumb at rest neither walks nor aims', () => {
  const { controls, touch } = setupControls(1, false);
  touch('touchstart', 90, 320);
  touch('touchmove', 91, 321);
  expect(controls.intent).toMatchObject({ moveX: 0, moveY: 0 });

  touch('touchstart', 500, 320, 2);
  touch('touchmove', 501, 319, 2);
  expect(controls.intent).toMatchObject({ aimX: 0, aimY: 0, ranged: true });
});

it('ROGUEDESCENT-T67 the hero stops when the thumb comes back to the middle', () => {
  const { controls, touch } = setupControls(1, false);
  touch('touchstart', 90, 320);
  touch('touchmove', 90 + TOUCH.range, 320);
  expect(controls.intent.moveX).toBe(1);

  touch('touchmove', 90 + 2, 320);
  expect(controls.intent).toMatchObject({ moveX: 0, moveY: 0 });
});

it('ROGUEDESCENT-T67 the ring comes along with the thumb', () => {
  const { app, touch } = setupControls(1, false);
  const ring = app.childWithClass('touch-stick-base');
  touch('touchstart', 90, 320);
  touch('touchmove', 90 + TOUCH.range, 320);
  expect(ring.style.left).toBe('90px');

  touch('touchmove', 90 + TOUCH.range + 100, 320);
  expect(ring.style.left).toBe('190px');
  expect(ring.style.top).toBe('320px');
});
