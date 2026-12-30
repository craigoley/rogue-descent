import { CSS_PALETTE } from './constants';

export function showNotice(parent: HTMLElement, text: string): HTMLElement {
  const notice = document.createElement('div');
  notice.setAttribute('role', 'alert');
  notice.textContent = text;
  Object.assign(notice.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '31',
    display: 'grid',
    gridTemplateColumns: 'min(100%, 42rem)',
    placeContent: 'center',
    padding: '2rem',
    textAlign: 'center',
    lineHeight: '1.5',
    color: 'white',
    backgroundColor: CSS_PALETTE.background,
  });
  parent.appendChild(notice);
  return notice;
}

export function orStartupNotice<T>(parent: HTMLElement, start: () => T): T {
  try {
    return start();
  } catch (error) {
    showNotice(
      parent,
      'Rogue Descent needs WebGL to draw. Turn on hardware acceleration in your browser settings, or open the game in another browser.',
    );
    throw error;
  }
}
