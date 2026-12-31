import { ALTAR, PALETTE } from '../utils/constants';
import { createRng } from '../utils/rng';
import type { Floor } from './Dungeon';
import { spawnParticles, type Particle } from './Particle';
import type { PlayerState } from './Player';

/** The slice of GameState the altar reads. Declared here, not imported, so this file
 *  stays out of the GameState <-> Pickup import cycles; GameState satisfies it. */
export interface AltarHost {
  altar: Altar;
  player: PlayerState;
  particles: Particle[];
  rooms: readonly { kind: string; phase: string }[];
  run: { depth: number };
  config: { unlocked: ReadonlySet<string> };
}

// Powers a run can hold from the start; the rest enter a run only once unlocked. This
// mirrors Pickup's LOCKABLE_KINDS for these ten kinds (a test pins it to isLeanableKind).
const LOCKABLE_POWERS: ReadonlySet<string> = new Set(['freeze', 'fireRate']);

// Order breaks ties when the player holds two powers at the same level.
const POWER_LEVEL = {
  melee: 'meleeLevel',
  ranged: 'rangedLevel',
  pierce: 'pierceLevel',
  knockback: 'knockbackLevel',
  lifesteal: 'lifestealLevel',
  burn: 'burnLevel',
  chain: 'chainLevel',
  crit: 'critLevel',
  freeze: 'freezeLevel',
  fireRate: 'fireRateLevel',
} as const satisfies Record<string, keyof PlayerState>;
export type AltarPower = keyof typeof POWER_LEVEL;
const POWERS = Object.keys(POWER_LEVEL) as AltarPower[];

export interface Altar {
  x: number;
  y: number;
  roomIndex: number;
  offers: AltarPower[];
  held: number;
  armed: boolean;
  got: AltarPower | null;
}

export interface AltarDeal {
  give: AltarPower;
  get: AltarPower;
  level: number;
}

const dealScratch: AltarDeal = { give: 'melee', get: 'ranged', level: 0 };

export function placeAltar(state: AltarHost, floor: Floor, seed: number): void {
  const altar = state.altar;
  altar.x = altar.y = 0;
  altar.roomIndex = -1;
  altar.offers.length = 0;
  altar.held = 0;
  altar.armed = false;
  altar.got = null;
  const { unlocked } = state.config;
  if (!unlocked.has('altar') || state.run.depth < ALTAR.fromDepth) return;

  const rooms: number[] = [];
  for (let i = 1; i < state.rooms.length; i++) {
    if (i !== floor.bossRoom && !floor.chestRooms.includes(i) && state.rooms[i].kind !== 'champion') rooms.push(i);
  }
  if (rooms.length === 0) return;

  const rng = createRng(seed + ALTAR.seedOffset);
  altar.roomIndex = rooms[rng.int(0, rooms.length - 1)];
  const rect = floor.rooms[altar.roomIndex];
  altar.x = (rect.x + rect.w / 2) * floor.room.tileSize;
  altar.y = (rect.y + rect.h / 2) * floor.room.tileSize;

  const offers = altar.offers;
  for (const kind of POWERS) if (!LOCKABLE_POWERS.has(kind) || unlocked.has(kind)) offers.push(kind);
  for (let i = offers.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const kind = offers[i];
    offers[i] = offers[j];
    offers[j] = kind;
  }
}

/** Read the current deal. Frame callers supply a reusable output object. */
export function altarDeal(state: AltarHost, out?: AltarDeal): AltarDeal | null {
  const { altar, player } = state;
  if (altar.roomIndex < 0 || altar.got !== null) return null;
  let give: AltarPower | null = null;
  let level = 0;
  for (const kind of POWERS) {
    const heldLevel = player[POWER_LEVEL[kind]];
    if (heldLevel > level) {
      give = kind;
      level = heldLevel;
    }
  }
  if (give === null) return null;

  for (const get of altar.offers) {
    if (player[POWER_LEVEL[get]] !== 0) continue;
    if (!out) return { give, get, level };
    out.give = give;
    out.get = get;
    out.level = level;
    return out;
  }
  return null;
}

export function updateAltar(state: AltarHost, dt: number): void {
  const { altar, player } = state;
  if (state.rooms[altar.roomIndex]?.phase !== 'cleared' || altar.got !== null) return;

  const dx = player.x - altar.x;
  const dy = player.y - altar.y;
  if (dx * dx + dy * dy > ALTAR.radius * ALTAR.radius) {
    altar.armed = true;
    altar.held = 0;
    return;
  }
  if (!altar.armed) return;

  const deal = altarDeal(state, dealScratch);
  if (!deal) {
    altar.held = 0;
    return;
  }
  altar.held += dt;
  if (altar.held < ALTAR.holdSec) return;

  player[POWER_LEVEL[deal.give]] = 0;
  player[POWER_LEVEL[deal.get]] = deal.level;
  altar.held = 0;
  altar.got = deal.get;
  spawnParticles(state.particles, altar.x, altar.y, ALTAR.burstCount, PALETTE.altarGlow);
}
