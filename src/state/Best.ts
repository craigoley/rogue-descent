/**
 * Personal-best score, backed by localStorage. If a save fails, the best stays
 * in memory for the life of the page or until a later save succeeds.
 *
 * DESIGN BOUNDARY: this is DISPLAY ONLY. Nothing in the pure sim (src/game/) may
 * import or read it; it grants zero gameplay advantage. Real between-run
 * progression is Phase 10 — keep the within-run/between-run line bright here.
 */

const STORAGE_KEY = 'rogue-descent:best';
let unsaved: string | null = null;

export interface BestScore {
  /** Deepest floor reached across all runs. */
  depth: number;
}

export const NO_BEST: BestScore = { depth: 0 };

/** Pure: the better of an existing best and a run's depth. No I/O — testable. */
export function betterBest(prev: BestScore, depth: number): BestScore {
  return depth > prev.depth ? { depth } : prev;
}

/** Load the unsaved or stored best. Defaults to a zero best. Never throws. */
export function loadBest(): BestScore {
  try {
    const raw = unsaved ?? localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...NO_BEST };
    const parsed = JSON.parse(raw) as { depth?: unknown } | null;
    const depth = parsed?.depth;
    if (typeof depth === 'number' && Number.isInteger(depth) && depth >= 0) return { depth };
    return { ...NO_BEST };
  } catch {
    return { ...NO_BEST };
  }
}

/**
 * Record a finished run's depth and try to save the best so far, even after a
 * shallower run. Returns the best for immediate display. Never throws.
 */
export function recordRunDepth(depth: number): BestScore {
  const next = betterBest(loadBest(), depth);
  try {
    unsaved = JSON.stringify(next);
    localStorage.setItem(STORAGE_KEY, unsaved);
    unsaved = null;
  } catch {
    // Keep the serialized best for later runs if storage refuses the write.
  }
  return next;
}
