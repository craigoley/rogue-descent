import { afterEach, describe, expect, it, vi } from 'vitest';
import { watchSize } from '../watchSize';

describe('watchSize', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reports a new page size that comes without a window resize event', () => {
    const observed: { element: Element; report: () => void }[] = [];
    vi.stubGlobal('ResizeObserver', class {
      private readonly report: () => void;
      constructor(report: () => void) {
        this.report = report;
      }
      observe(element: Element): void {
        observed.push({ element, report: this.report });
      }
    });
    const page = {} as Element;
    const onChange = vi.fn();

    watchSize(page, onChange);
    expect(observed).toHaveLength(1);
    expect(observed[0].element).toBe(page);
    expect(onChange).not.toHaveBeenCalled();

    observed[0].report();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('does nothing in a browser without ResizeObserver', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    expect(() => watchSize({} as Element, vi.fn())).not.toThrow();
  });
});
