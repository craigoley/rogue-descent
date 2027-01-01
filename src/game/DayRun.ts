/**
 * The dungeon of the day: one seed a day, made from the date, the same for everyone.
 * PURE: the caller passes the date in, and nothing here reads or writes storage. The
 * result of a day lives in src/state/DayBest.ts, which the sim never imports.
 */

import { BASE_RUN_CONFIG, startNewRun, type GameState } from './GameState';

/** 'YYYY-MM-DD' from the LOCAL date of the device, with leading zeros. */
export function dayOf(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** The seed of a day. The factor is odd, so it is a bijection on 32 bits: two days that
 *  differ as numbers never share a seed. */
export function daySeed(day: string): number {
  return Math.imul(Number(day.replaceAll('-', '')), 0x9e3779b1) >>> 0;
}

/** Start the dungeon of `day`. The config is the BASE one plus the day: no unlock, no lean
 *  and no Heat, so the dungeon is the same for every player. */
export function startDayRun(state: GameState, day: string): void {
  startNewRun(state, daySeed(day), { ...BASE_RUN_CONFIG, day });
}
