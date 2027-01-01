/**
 * The best result of the dungeon of the day, backed by localStorage. Only one day is
 * kept. If a save fails, the result stays in memory until the page is closed or a later
 * save succeeds. DISPLAY ONLY: nothing in the pure sim (src/game/) may import this.
 */

const STORAGE_KEY = 'rogue-descent:day';
let unsaved: string | null = null;

export interface DayResult {
  /** 'YYYY-MM-DD' of the day. */
  day: string;
  /** Deepest floor reached. */
  depth: number;
  kills: number;
  won: boolean;
}

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

function parse(raw: string | null): DayResult | null {
  if (!raw) return null;
  const p = JSON.parse(raw) as Partial<DayResult> | null;
  if (p === null || typeof p !== 'object') return null;
  const { day, depth, kills, won } = p;
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  if (!isCount(depth) || depth < 1 || !isCount(kills) || typeof won !== 'boolean') return null;
  return { day, depth, kills, won };
}

function read(): DayResult | null {
  try {
    return parse(unsaved ?? localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

/** Pure: is `a` better than `b`? A win beats a loss, then the deeper floor, then more kills. */
export function isBetterDay(a: DayResult, b: DayResult): boolean {
  if (a.won !== b.won) return a.won;
  if (a.depth !== b.depth) return a.depth > b.depth;
  return a.kills > b.kills;
}

/** The kept result of `day`, or null. A damaged record reads as null. Never throws. */
export function loadDayBest(day: string): DayResult | null {
  const best = read();
  return best !== null && best.day === day ? best : null;
}

/** Keep the better of two results of the same day; a result of another day replaces the
 *  kept one. Returns what is kept. Never throws. */
export function recordDayResult(result: DayResult): DayResult {
  const prev = read();
  const next = prev !== null && prev.day === result.day && !isBetterDay(result, prev) ? prev : { ...result };
  try {
    unsaved = JSON.stringify(next);
    localStorage.setItem(STORAGE_KEY, unsaved);
    unsaved = null;
  } catch {
    // Keep the serialized result in memory if storage refuses the write.
  }
  return next;
}
