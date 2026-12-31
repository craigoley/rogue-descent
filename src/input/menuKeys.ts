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
