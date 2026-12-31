import { expect, test, vi } from 'vitest';
import { nextRow, onPress } from '../menuKeys';

test('ROGUEDESCENT-T12 a click made by a key acts', () => {
  const button = new EventTarget();
  const act = vi.fn();
  onPress(button, act);

  button.dispatchEvent(Object.assign(new Event('click'), { detail: 0 }));

  expect(act).toHaveBeenCalledOnce();
});

test('ROGUEDESCENT-T12 the arrow keys walk through the rows and round', () => {
  expect(nextRow(0, 'ArrowDown', 4)).toBe(1);
  expect(nextRow(3, 'ArrowDown', 4)).toBe(0);
  expect(nextRow(2, 'ArrowUp', 4)).toBe(1);
  expect(nextRow(0, 'ArrowUp', 4)).toBe(3);
  expect(nextRow(-1, 'ArrowDown', 4)).toBe(0);
  expect(nextRow(-1, 'ArrowUp', 4)).toBe(3);
  expect(nextRow(0, 'Enter', 4)).toBeNull();
  expect(nextRow(-1, 'ArrowDown', 0)).toBeNull();
});

test('ROGUEDESCENT-T12 a press with a pointer acts once', () => {
  const button = new EventTarget();
  const act = vi.fn();
  onPress(button, act);

  const press = new Event('pointerdown', { cancelable: true });
  button.dispatchEvent(press);
  expect(press.defaultPrevented).toBe(true);
  expect(act).toHaveBeenCalledOnce();

  button.dispatchEvent(Object.assign(new Event('click'), { detail: 1 }));
  expect(act).toHaveBeenCalledOnce();
});
