/** Words of the dungeon of the day, shared by the end screen and the card before a run. */

import type { DayResult } from '../state/DayBest';

export const DAY_NAME = 'DUNGEON OF THE DAY';

/** The line under DAY_NAME: the best result of today, or a hint that it is shared. */
export function dayNote(best: DayResult | null): string {
  if (best === null) return 'Same for everyone';
  return best.won ? `Best: won, ${best.kills} kills` : `Best: floor ${best.depth}, ${best.kills} kills`;
}
