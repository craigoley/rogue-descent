import { arrivalOf, type GameState, type RunArrival } from '../game/GameState';
import type { BossGimmickId } from '../game/Difficulty';
import { normalizeHeat, type HeatConfig } from '../game/Heat';
import { DEFENSE, HEAT, PLAYER_COMBAT, POWERUP_MAX_LEVEL } from '../utils/constants';

const STORAGE_KEY = 'rogue-descent:floor';
const VERSION = 1;
const MAX_SEED = 0xffff_ffff;
const KNOWN_BOSSES = { positioning: true, adds: true, knockback: true, final: true } satisfies Record<BossGimmickId, true>;

function writeFloor(arrival: RunArrival): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: VERSION, ...arrival }));
  } catch {
    // Unavailable storage must not interrupt the run.
  }
}

export function forgetKeptFloor(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage may be blocked even when clearing a save.
  }
}

function ended(game: GameState): boolean {
  return !game.player.alive || game.runOver || game.runWon;
}

export function createFloorKeeper() {
  let arrival: RunArrival | null = null;
  let wasEnded = false;

  function sync(game: GameState): void {
    if (game.run.depth === 1) {
      // Floor 1 can be parked behind the choice for a different run.
      arrival = null;
      wasEnded = false;
      return;
    }
    if (ended(game)) {
      if (wasEnded) return;
      wasEnded = true;
      arrival = null;
      forgetKeptFloor();
      return;
    }

    wasEnded = false;
    if (game.run.depth === arrival?.depth) return;
    arrival = arrivalOf(game);
    writeFloor(arrival);
  }

  function save(game: GameState): void {
    if (game.run.depth === 1) return;
    if (ended(game)) {
      arrival = null;
      forgetKeptFloor();
      return;
    }
    if (!arrival || arrival.depth !== game.run.depth) return;

    const health = Math.min(arrival.player.health, game.player.health);
    writeFloor({ ...arrival, player: { ...arrival.player, health } });
  }

  return { sync, save };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isLevel(value: unknown): boolean {
  return isCount(value) && value <= POWERUP_MAX_LEVEL;
}

function isBoolean(value: unknown): boolean {
  return typeof value === 'boolean';
}

function isHealth(value: unknown): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

const playerFields = Object.entries({
  meleeLevel: isLevel,
  rangedLevel: isLevel,
  pierceLevel: isLevel,
  knockbackLevel: isLevel,
  extraChargeLevel: isLevel,
  fasterRecharge: isBoolean,
  dashStrike: isBoolean,
  riposte: isBoolean,
  lifestealLevel: isLevel,
  burnLevel: isLevel,
  chainLevel: isLevel,
  critLevel: isLevel,
  freezeLevel: isLevel,
  fireRateLevel: isLevel,
  hpLevel: isLevel,
  drLevel: isLevel,
  health: isHealth,
} satisfies Record<keyof RunArrival['player'], (value: unknown) => boolean>);

function readPlayer(data: unknown): RunArrival['player'] | null {
  if (!isRecord(data)) return null;
  const player = Object.fromEntries(playerFields.map(([key]) => [key, data[key]]));
  if (!playerFields.every(([key, valid]) => valid(player[key]))) return null;

  const carried = player as RunArrival['player'];
  const maxHealth = PLAYER_COMBAT.maxHealth + DEFENSE.hpPerLevel * carried.hpLevel;
  carried.health = Math.min(carried.health, maxHealth);
  return carried;
}

function decodeFloor(data: unknown, today: string): RunArrival | null {
  if (!isRecord(data) || data.version !== VERSION) return null;
  const { seed, depth, bosses, floorsCleared, kills, timeSec, cleanBossKill, wildfireKills, leanFirstDelivered, config } = data;
  if (!isCount(seed) || seed > MAX_SEED || !isCount(depth) || depth < 2 || depth > HEAT.unlockDepth) return null;
  if (!Array.isArray(bosses) || bosses.length !== HEAT.unlockDepth ||
    !bosses.every((boss) => typeof boss === 'string' && Object.hasOwn(KNOWN_BOSSES, boss))) return null;
  if (!isCount(floorsCleared) || !isCount(kills) || !isCount(wildfireKills)) return null;
  if (typeof timeSec !== 'number' || !Number.isFinite(timeSec) || timeSec < 0) return null;
  if (typeof cleanBossKill !== 'boolean' || typeof leanFirstDelivered !== 'boolean') return null;
  if (!isRecord(config)) return null;
  const { unlocked, runStart, heat, day } = config;
  if (!Array.isArray(unlocked) || !unlocked.every((id) => typeof id === 'string')) return null;
  if ((runStart !== null && typeof runStart !== 'string') || !isRecord(heat)) return null;
  if (day !== undefined && day !== today) return null;

  const player = readPlayer(data.player);
  if (!player) return null;
  return {
    seed, depth, bosses, floorsCleared, kills, timeSec, cleanBossKill, wildfireKills, leanFirstDelivered,
    config: { unlocked, runStart, heat: normalizeHeat(heat as Partial<HeatConfig>), ...(day === undefined ? {} : { day }) },
    player,
  };
}

export function readKeptFloor(today: string): RunArrival | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === null ? null : decodeFloor(JSON.parse(raw), today);
  } catch {
    // Bad JSON and inaccessible storage both leave the normal run start available.
    return null;
  }
}
