import type { GameState } from '../game/GameState';
import { dashMaxCharges } from '../game/Player';
import { PLAYER_COMBAT } from '../utils/constants';

const KEY_LESSON = 'SPACE: DASH through attacks to DODGE';
const TOUCH_LESSON = 'DASH through attacks to DODGE';

export class DodgeLesson {
  private words = '';
  private shownAt = 0;
  private showings = 0;
  private hasDashed = false;
  private readyForRepeat = false;

  next(state: GameState, keysLead: boolean): string {
    this.hasDashed ||= state.player.dashCharges < dashMaxCharges(state.player);

    if (this.words) {
      const elapsed = state.time - this.shownAt;
      if (elapsed >= 0 && elapsed <= PLAYER_COMBAT.dodgeTutorialDuration) return this.words;
      this.words = '';
    }

    if (this.showings > 0) {
      if (this.hasDashed || this.showings >= PLAYER_COMBAT.dodgeTutorialTimes) return '';
      // Observe a gap between rooms after the current showing ends.
      if (state.activeRoom < 0) {
        this.readyForRepeat = true;
        return '';
      }
      if (!this.readyForRepeat) return '';
    }

    for (let i = 0; i < state.enemies.length; i++) {
      const enemy = state.enemies[i];
      if (!enemy.active || enemy.phase !== 'telegraph') continue;
      this.words = keysLead ? KEY_LESSON : TOUCH_LESSON;
      this.shownAt = state.time;
      this.showings++;
      this.readyForRepeat = false;
      break;
    }
    return this.words;
  }
}
