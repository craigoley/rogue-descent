import type { GameState } from '../game/GameState';
import { heatTotal } from '../game/Heat';
import { HEAT } from '../utils/constants';
import { recordRunDepth } from './Best';
import { recordDayResult } from './DayBest';
import { applyRunResult, loadMeta, saveMeta } from './Meta';

const STORAGE_KEY = 'rogue-descent:run';

interface KeptRun {
  depth: number;
  bossDefeated: boolean;
  cleanBossKill: boolean;
  wildfireKills: number;
  heat: number;
  /** Only a day's run: its day and its kills so far. */
  day?: string;
  kills?: number;
}

interface RunProgress extends Pick<GameState, 'bossDefeated' | 'runOver' | 'runWon'> {
  run: Pick<GameState['run'], 'depth' | 'floorsCleared' | 'wildfireKills' | 'cleanBossKill' | 'kills'>;
  config: Pick<GameState['config'], 'heat' | 'day'>;
}

function beatABoss(game: RunProgress): boolean {
  return game.run.floorsCleared >= 1 || game.bossDefeated;
}

export function createRunKeeper() {
  let lastDepth = 1;
  let lastBossDefeated = false;
  let lastCleanBossKill = false;
  let wasEnded = false;

  function save(game: RunProgress): void {
    if (game.runOver || game.runWon) return;
    const record: KeptRun = {
      depth: game.run.depth,
      bossDefeated: beatABoss(game),
      cleanBossKill: game.run.cleanBossKill,
      wildfireKills: game.run.wildfireKills,
      heat: heatTotal(game.config.heat),
    };
    if (game.config.day !== undefined) {
      record.day = game.config.day;
      record.kills = game.run.kills;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
    } catch {
      // Storage can refuse writes. Keep playing and try again at the next save.
    }
  }

  function sync(game: RunProgress): void {
    if (game.runOver || game.runWon) {
      if (wasEnded) return;
      wasEnded = true;
      lastDepth = 1;
      lastBossDefeated = false;
      lastCleanBossKill = false;
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Storage can be inaccessible. The end screen has already counted the run.
      }
      return;
    }

    wasEnded = false;
    const { depth, cleanBossKill } = game.run;
    const bossDefeated = beatABoss(game);
    if (depth === lastDepth && bossDefeated === lastBossDefeated && cleanBossKill === lastCleanBossKill) return;
    lastDepth = depth;
    lastBossDefeated = bossDefeated;
    lastCleanBossKill = cleanBossKill;
    save(game);
  }

  return { sync, save };
}

function isNonnegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

export function bankKeptRun(): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return;
    // Consume before crediting so a reload cannot add the same kills again.
    localStorage.removeItem(STORAGE_KEY);
    const record = JSON.parse(raw) as Partial<KeptRun> | null;
    if (record === null || typeof record !== 'object') return;
    const { depth, bossDefeated, cleanBossKill, wildfireKills, heat, day, kills } = record;
    if (!isNonnegativeInteger(depth) || depth < 1 || depth > HEAT.unlockDepth) return;
    if (typeof bossDefeated !== 'boolean' || !isNonnegativeInteger(wildfireKills) || !isNonnegativeInteger(heat)) return;

    recordRunDepth(depth);
    // A day's run that was left still counts for its day. A record without a valid day or
    // kills counts for the rest only, as before.
    if (typeof day === 'string' && isNonnegativeInteger(kills)) recordDayResult({ day, depth, kills, won: false });
    saveMeta(applyRunResult(loadMeta(), {
      depth, bossDefeated, cleanBossKill: cleanBossKill === true, wildfireKills, heat,
      reachedWinDepth: depth >= HEAT.unlockDepth,
    }));
  } catch {
    // A broken record or unavailable storage must never block startup.
  }
}
