import { afterEach, expect, it, vi } from 'vitest';
import { Controls } from '../Controls';

function createControls() {
  const element = () => Object.assign(new EventTarget(), {
    append: vi.fn(),
    appendChild: vi.fn(),
  });
  const window = Object.assign(new EventTarget(), { setTimeout: vi.fn() });
  const document = Object.assign(new EventTarget(), {
    body: element(),
    createElement: element,
  });
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', document);
  vi.stubGlobal('navigator', { maxTouchPoints: 0 });
  return { controls: new Controls(), window };
}

function sendKey(target: EventTarget, type: 'keydown' | 'keyup', key: string, code: string) {
  target.dispatchEvent(Object.assign(new Event(type), { key, code, repeat: false }));
}

afterEach(() => vi.unstubAllGlobals());

it('ROGUEDESCENT-T11 the walking keys work with a Russian layout', () => {
  const { controls, window } = createControls();
  const directions = [
    { key: 'ц', code: 'KeyW', moveX: 0, moveY: -1 },
    { key: 'ф', code: 'KeyA', moveX: -1, moveY: 0 },
    { key: 'ы', code: 'KeyS', moveX: 0, moveY: 1 },
    { key: 'в', code: 'KeyD', moveX: 1, moveY: 0 },
  ];

  for (const { key, code, moveX, moveY } of directions) {
    sendKey(window, 'keydown', key, code);
    expect(controls.intent).toMatchObject({ moveX, moveY });

    sendKey(window, 'keyup', key, code);
    expect(controls.intent).toMatchObject({ moveX: 0, moveY: 0 });
  }
});

it('ROGUEDESCENT-T11 the attack keys work with a Russian layout', () => {
  const { controls, window } = createControls();

  sendKey(window, 'keydown', 'о', 'KeyJ');
  expect(controls.intent).toMatchObject({ melee: true, ranged: false });

  sendKey(window, 'keydown', 'л', 'KeyK');
  expect(controls.intent.ranged).toBe(true);

  sendKey(window, 'keyup', 'о', 'KeyJ');
  expect(controls.intent.ranged).toBe(true);

  sendKey(window, 'keyup', 'л', 'KeyK');
  expect(controls.intent.ranged).toBe(false);
});

it('ROGUEDESCENT-T11 the keys work while an input method is on', () => {
  const { controls, window } = createControls();

  sendKey(window, 'keydown', 'Process', 'KeyW');
  sendKey(window, 'keydown', 'Process', 'KeyK');
  expect(controls.intent).toMatchObject({ moveX: 0, moveY: -1, ranged: true });

  sendKey(window, 'keyup', 'Process', 'KeyW');
  sendKey(window, 'keyup', 'Process', 'KeyK');
  expect(controls.intent).toMatchObject({ moveX: 0, moveY: 0, ranged: false });
});

it('ROGUEDESCENT-T11 a typed letter counts before the place of its key', () => {
  const { controls, window } = createControls();

  sendKey(window, 'keydown', 's', 'KeyD');
  expect(controls.intent).toMatchObject({ moveX: 0, moveY: 1 });

  sendKey(window, 'keyup', 's', 'KeyD');
  expect(controls.intent).toMatchObject({ moveX: 0, moveY: 0 });
});
