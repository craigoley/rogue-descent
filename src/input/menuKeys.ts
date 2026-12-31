export function onPress(button: EventTarget, act: () => void): void {
  button.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    act();
  });
  button.addEventListener('click', (e) => {
    // Pointer clicks have a positive click count. Their pointerdown already acted.
    if ((e as MouseEvent).detail === 0) act();
  });
}

export function nextRow(current: number, key: string, count: number): number | null {
  if (count <= 0) return null;
  if (key === 'ArrowDown') return (current + 1) % count;
  if (key === 'ArrowUp') return current <= 0 ? count - 1 : current - 1;
  return null;
}

export function onChoiceKey(
  e: Pick<KeyboardEvent, 'key' | 'repeat' | 'preventDefault' | 'stopPropagation'>,
  buttons: readonly Pick<HTMLButtonElement, 'focus' | 'click'>[],
  focused: number,
  preferred: number,
): void {
  if (e.key.toLowerCase() === 'm') return;
  e.stopPropagation();

  if (e.key === 'Enter') {
    if (e.repeat) {
      e.preventDefault();
    } else if (focused < 0 && preferred >= 0) {
      e.preventDefault();
      buttons[preferred].click();
    }
    return;
  }

  const next = nextRow(focused < 0 ? preferred : focused, e.key, buttons.length);
  if (next !== null) {
    e.preventDefault();
    buttons[next].focus();
  }
}
