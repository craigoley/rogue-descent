import { afterEach, expect, it, vi } from 'vitest';
import { watchPicture } from '../pictureWatch';

function stubPage() {
  const appendChild = vi.fn();
  const parent = Object.assign(new EventTarget(), { appendChild });
  const addEventListener = vi.spyOn(parent, 'addEventListener');
  const notice = { setAttribute: vi.fn(), textContent: '', style: {}, remove: vi.fn() };
  vi.stubGlobal('document', { createElement: vi.fn(() => notice) });
  const pictureLost = watchPicture(parent as unknown as HTMLElement);

  return { parent, pictureLost, notice, appendChild, addEventListener };
}

afterEach(() => vi.unstubAllGlobals());

it('ROGUEDESCENT-T10 a lost picture shows one notice and counts as lost', () => {
  const { parent, pictureLost, notice, appendChild } = stubPage();
  expect(pictureLost()).toBe(false);

  parent.dispatchEvent(new Event('webglcontextlost'));
  expect(pictureLost()).toBe(true);
  parent.dispatchEvent(new Event('webglcontextlost'));

  expect(pictureLost()).toBe(true);
  expect(appendChild).toHaveBeenCalledExactlyOnceWith(notice);
  expect(notice.setAttribute).toHaveBeenCalledWith('role', 'alert');
  expect(notice.textContent).toBe(
    'Your device stopped drawing the game. The run waits here until the picture comes back. If it stays away, reload the page to start a new run.',
  );
});

it('ROGUEDESCENT-T10 the notice goes away when the picture comes back', () => {
  const { parent, pictureLost, notice } = stubPage();
  parent.dispatchEvent(new Event('webglcontextlost'));
  parent.dispatchEvent(new Event('webglcontextrestored'));

  expect(notice.remove).toHaveBeenCalledTimes(1);
  expect(pictureLost()).toBe(false);
});

it('ROGUEDESCENT-T10 both events are heard on their way down to the canvas', () => {
  const { addEventListener } = stubPage();

  expect(addEventListener).toHaveBeenCalledWith('webglcontextlost', expect.any(Function), { capture: true });
  expect(addEventListener).toHaveBeenCalledWith('webglcontextrestored', expect.any(Function), { capture: true });
});
