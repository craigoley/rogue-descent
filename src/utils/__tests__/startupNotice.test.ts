import { afterEach, expect, it, vi } from 'vitest';
import { orStartupNotice } from '../startupNotice';

function stubPage() {
  const notice = { setAttribute: vi.fn(), textContent: '', style: {} };
  const createElement = vi.fn(() => notice);
  const appendChild = vi.fn();
  vi.stubGlobal('document', { createElement });
  return { parent: { appendChild } as unknown as HTMLElement, notice, createElement, appendChild };
}

afterEach(() => vi.unstubAllGlobals());

it('ROGUEDESCENT-T1 a failed start shows the notice and throws the same error', () => {
  const { parent, notice, appendChild } = stubPage();
  const failure = new Error('Error creating WebGL context');

  expect(() => orStartupNotice(parent, () => {
    throw failure;
  })).toThrow(expect.toSatisfy((error) => error === failure));

  expect(appendChild).toHaveBeenCalledExactlyOnceWith(notice);
  expect(notice.setAttribute).toHaveBeenCalledWith('role', 'alert');
  expect(notice.textContent).toBe(
    'Rogue Descent needs WebGL to draw. Turn on hardware acceleration in your browser settings, or open the game in another browser.',
  );
});

it('ROGUEDESCENT-T1 a good start returns its value and adds nothing', () => {
  const { parent, createElement, appendChild } = stubPage();
  const value = { ready: true };

  expect(orStartupNotice(parent, () => value)).toBe(value);
  expect(createElement).not.toHaveBeenCalled();
  expect(appendChild).not.toHaveBeenCalled();
});
