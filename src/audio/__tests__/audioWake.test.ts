import { afterEach, expect, it, vi } from 'vitest';
import { AudioEngine } from '../AudioEngine';

function setup() {
  const pageWindow = new EventTarget();
  const pageDocument = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const master = { gain: { value: 1 }, connect: vi.fn() };
  const limiter = {
    threshold: { value: 0 },
    knee: { value: 0 },
    ratio: { value: 0 },
    attack: { value: 0 },
    release: { value: 0 },
    connect: vi.fn(),
  };
  master.connect.mockReturnValue(limiter);

  const ctx = {
    state: 'suspended' as AudioContextState,
    destination: {},
    createGain: vi.fn(() => master),
    createDynamicsCompressor: () => limiter,
    resume: vi.fn(() => {
      ctx.state = 'running';
      return Promise.resolve();
    }),
  };
  vi.stubGlobal('AudioContext', class {
    constructor() {
      return ctx;
    }
  });
  vi.stubGlobal('window', pageWindow);
  vi.stubGlobal('document', pageDocument);

  const engine = new AudioEngine();
  engine.init();
  return { engine, ctx, master, pageWindow, pageDocument };
}

afterEach(() => vi.unstubAllGlobals());

it('ROGUEDESCENT-T3 a tap brings the sound back after the phone took it away', () => {
  const { engine, ctx, pageWindow } = setup();
  engine.init();
  expect(ctx.createGain).toHaveBeenCalledTimes(1);
  expect(ctx.resume).not.toHaveBeenCalled();

  // A touch may lack activation until the finger lifts.
  ctx.resume.mockRejectedValueOnce(new Error('Activation required'));
  pageWindow.dispatchEvent(new Event('pointerdown'));
  expect(ctx.resume).toHaveBeenCalledTimes(1);
  expect(ctx.state).toBe('suspended');
  pageWindow.dispatchEvent(new Event('pointerup'));
  expect(ctx.resume).toHaveBeenCalledTimes(2);
  expect(ctx.state).toBe('running');

  for (const gesture of ['touchend', 'click', 'keydown', 'pointerdown']) {
    ctx.resume.mockClear();
    ctx.state = 'interrupted';
    pageWindow.dispatchEvent(new Event(gesture));
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    expect(ctx.state).toBe('running');
  }
  pageWindow.dispatchEvent(new Event('click'));
  expect(ctx.resume).toHaveBeenCalledTimes(1);
});

it('ROGUEDESCENT-T3 coming back to the page asks for the sound at once', () => {
  const { ctx, pageDocument } = setup();
  ctx.state = 'interrupted';
  pageDocument.visibilityState = 'hidden';
  pageDocument.dispatchEvent(new Event('visibilitychange'));
  expect(ctx.resume).not.toHaveBeenCalled();

  pageDocument.visibilityState = 'visible';
  pageDocument.dispatchEvent(new Event('visibilitychange'));
  expect(ctx.resume).toHaveBeenCalledTimes(1);
  expect(ctx.state).toBe('running');
});

it('ROGUEDESCENT-T3 sound that is off stays silent after it wakes', () => {
  const { engine, ctx, master, pageWindow } = setup();
  expect(master.gain.value).toBeGreaterThan(0);
  engine.setMuted(true);
  ctx.state = 'interrupted';
  pageWindow.dispatchEvent(new Event('touchend'));
  expect(ctx.state).toBe('running');
  expect(engine.isMuted()).toBe(true);
  expect(master.gain.value).toBe(0);
});
