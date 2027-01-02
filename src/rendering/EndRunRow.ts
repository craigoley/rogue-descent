/**
 * The row 'End this run' of the settings. It asks twice, so that one stray press or a
 * double tap ends nothing, and is shown only when the run has something to leave behind.
 */

import type { GameState } from '../game/GameState';
import { onPress } from '../input/menuKeys';
import { HUD_UI } from '../utils/constants';

const FIRST_TEXT = 'End this run';
const ARMED_TEXT = 'Sure? Press again';

/** True while the hero lives, the run is neither over nor won, and the run has a kill or is on
 *  floor 2 or deeper. Before that there is nothing to leave behind. */
export function canEndRun(state: GameState): boolean {
  if (!state.player.alive || state.runOver || state.runWon) return false;
  return state.run.kills > 0 || state.run.depth >= 2;
}

export class EndRunRow {
  readonly button: HTMLButtonElement;
  private armedAt: number | null = null;
  private readonly onEnd: () => void;

  constructor(panel: HTMLElement, onEnd: () => void) {
    this.onEnd = onEnd;
    this.button = document.createElement('button');
    this.button.className = 'hud-settings-row';
    panel.appendChild(this.button);
    this.show(false);
    onPress(this.button, () => this.press());
    // A held Enter repeats the key, and each repeat would send a click: stop those.
    this.button.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).repeat) e.preventDefault();
    });
  }

  /** Show or hide the row, and put it back to its first state. */
  show(on: boolean): void {
    this.button.style.display = on ? '' : 'none';
    this.armedAt = null;
    this.button.textContent = FIRST_TEXT;
    this.button.classList.remove('is-armed');
  }

  private press(): void {
    const now = Date.now();
    if (this.armedAt === null) {
      this.armedAt = now;
      this.button.textContent = ARMED_TEXT;
      this.button.classList.add('is-armed');
      return;
    }
    if (now - this.armedAt < HUD_UI.endRunSettleMs) return;
    this.onEnd();
  }
}
