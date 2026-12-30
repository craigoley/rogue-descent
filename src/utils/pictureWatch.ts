import { showNotice } from './startupNotice';

export function watchPicture(parent: HTMLElement): () => boolean {
  let notice: HTMLElement | null = null;

  // The canvas events do not bubble. Three.js handles recovery on the canvas itself.
  parent.addEventListener('webglcontextlost', () => {
    notice ??= showNotice(
      parent,
      'Your device stopped drawing the game. The run waits here until the picture comes back. If it stays away, reload the page to start a new run.',
    );
  }, { capture: true });
  parent.addEventListener('webglcontextrestored', () => {
    notice?.remove();
    notice = null;
  }, { capture: true });

  return () => notice !== null;
}
