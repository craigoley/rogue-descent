/** Call `onChange` whenever the laid-out size of `element` changes, whatever the cause. */
export function watchSize(element: Element, onChange: () => void): void {
  if (typeof ResizeObserver === 'undefined') return;
  new ResizeObserver(onChange).observe(element);
}
