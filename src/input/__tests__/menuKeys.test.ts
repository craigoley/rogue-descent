import { expect, test, vi } from 'vitest';
import { nextRow, onChoiceKey, onPress } from '../menuKeys';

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

const choiceKey = (key: string, repeat = false) => ({
  key,
  repeat,
  preventDefault: vi.fn(),
  stopPropagation: vi.fn(),
});

const choiceButton = () => ({ focus: vi.fn(), click: vi.fn() });

test('ROGUEDESCENT-T17 Enter takes the marked choice', () => {
  const buttons = [choiceButton(), choiceButton()];
  const enter = choiceKey('Enter');

  onChoiceKey(enter, buttons, -1, 1);

  expect(enter.preventDefault).toHaveBeenCalledOnce();
  expect(buttons[1].click).toHaveBeenCalledOnce();
  expect(buttons[0].click).not.toHaveBeenCalled();
});

test('ROGUEDESCENT-T17 Enter on a focused button keeps the browser click', () => {
  const buttons = [choiceButton(), choiceButton()];
  const enter = choiceKey('Enter');

  onChoiceKey(enter, buttons, 0, 1);

  expect(enter.stopPropagation).toHaveBeenCalledOnce();
  expect(enter.preventDefault).not.toHaveBeenCalled();
  expect(buttons[0].click).not.toHaveBeenCalled();
  expect(buttons[1].click).not.toHaveBeenCalled();
});

test('ROGUEDESCENT-T17 the arrow keys start from the marked choice', () => {
  const buttons = [choiceButton(), choiceButton(), choiceButton()];
  const down = choiceKey('ArrowDown');
  const up = choiceKey('ArrowUp');

  onChoiceKey(down, buttons, -1, 1);
  expect(down.preventDefault).toHaveBeenCalledOnce();
  expect(buttons[2].focus).toHaveBeenCalledOnce();

  onChoiceKey(down, buttons, 2, 1);
  expect(buttons[0].focus).toHaveBeenCalledOnce();

  onChoiceKey(up, buttons, 0, 1);
  expect(up.preventDefault).toHaveBeenCalledOnce();
  expect(buttons[2].focus).toHaveBeenCalledTimes(2);
});

test('ROGUEDESCENT-T17 a key on the card goes no further', () => {
  const key = choiceKey('d');
  const button = choiceButton();

  onChoiceKey(key, [button], -1, 0);

  expect(key.stopPropagation).toHaveBeenCalledOnce();
  expect(button.focus).not.toHaveBeenCalled();
  expect(button.click).not.toHaveBeenCalled();
});

test('ROGUEDESCENT-T17 a held Enter chooses nothing', () => {
  const enter = choiceKey('Enter', true);
  const button = choiceButton();

  onChoiceKey(enter, [button], -1, 0);
  onChoiceKey(enter, [button], 0, 0);

  expect(enter.stopPropagation).toHaveBeenCalledTimes(2);
  expect(enter.preventDefault).toHaveBeenCalledTimes(2);
  expect(button.click).not.toHaveBeenCalled();
});

test('ROGUEDESCENT-T17 M still reaches the sound', () => {
  const button = choiceButton();
  for (const key of ['m', 'M']) {
    const mute = choiceKey(key);
    onChoiceKey(mute, [button], -1, 0);
    expect(mute.stopPropagation).not.toHaveBeenCalled();
    expect(mute.preventDefault).not.toHaveBeenCalled();
  }
  expect(button.click).not.toHaveBeenCalled();
  expect(button.focus).not.toHaveBeenCalled();
});
