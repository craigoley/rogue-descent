import type { RunArrival } from '../game/GameState';
import { CSS_PALETTE } from '../utils/constants';

export function goOnNote(arrival: Pick<RunArrival, 'depth' | 'config'>): string {
  return arrival.config.day === undefined
    ? `Floor ${arrival.depth}`
    : `Dungeon of the day, floor ${arrival.depth}`;
}

export class GoOnCard {
  private readonly root: HTMLDivElement;
  private readonly list: HTMLDivElement;

  constructor(container: HTMLElement) {
    const root = document.createElement('div');
    root.className = 'run-start-overlay';
    root.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: false });
    root.addEventListener('mousedown', (e) => e.stopPropagation());
    this.root = root;

    const card = document.createElement('div');
    card.className = 'run-start-card';
    const title = document.createElement('div');
    title.className = 'run-start-title';
    title.textContent = 'YOUR LAST RUN';
    title.style.color = CSS_PALETTE.accent;
    const sub = document.createElement('div');
    sub.className = 'run-start-sub';
    sub.textContent = 'It goes on at the start of its floor.';
    this.list = document.createElement('div');
    this.list.className = 'run-start-list';

    card.append(title, sub, this.list);
    root.appendChild(card);
    container.appendChild(root);
  }

  offer(arrival: RunArrival, onGoOn: () => void, onNewRun: () => void): void {
    this.list.replaceChildren(
      this.makeRow('GO ON', goOnNote(arrival), true, onGoOn),
      this.makeRow('NEW RUN', 'Starts on floor 1', false, onNewRun),
    );
    this.root.classList.add('is-visible');
  }

  private makeRow(label: string, note: string, selected: boolean, choose: () => void): HTMLButtonElement {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'run-start-row';
    row.classList.toggle('is-selected', selected);
    const name = document.createElement('span');
    name.className = 'run-start-row-name';
    name.textContent = label;
    const detail = document.createElement('span');
    detail.className = 'run-start-row-note';
    detail.textContent = note;
    row.append(name, detail);
    row.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.root.classList.remove('is-visible');
      this.list.replaceChildren();
      choose();
    });
    return row;
  }
}
