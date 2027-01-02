/**
 * The pure game-state container and its single `update` entry point. Owns the
 * player, the room, and the three FIXED-SIZE pools (projectiles, enemies,
 * particles). Imports NOTHING from three and never touches the DOM, so the whole
 * simulation runs and is unit-tested in Node. The rendering layer READS a
 * GameState; it must never mutate one.
 *
 * `update` is the only mutation path and the per-step order of operations:
 *   death/reset -> hit-stop freeze -> player -> attacks -> projectiles ->
 *   enemies -> particles -> shake decay -> death trigger.
 */

import { BOSS, BOSS_DEATH, DESCENT, DUNGEON, EARLY_PRESS, ENEMY_DEATH_TINT, ENEMY_TYPES, FIRE_RATE_LEVELS, HEAT, MELEE, PALETTE, PARTICLE, PLAYER_COMBAT, RANGED, ROOM_KINDS, SHAKE } from '../utils/constants';
import { clamp } from '../utils/math';
import { corners } from './RoomKinds';
import { createPlayer, dashMaxCharges, updatePlayer, type PlayerState } from './Player';
import type { RoomState } from './Room';
import { generateDungeon } from './Dungeon';
import { dealBosses, type BossGimmickId } from './Difficulty';
import {
  createEnemyPool,
  spawnEnemy,
  updateEnemies,
  type Enemy,
} from './Enemy';
import {
  createProjectilePool,
  fireProjectile,
  updateProjectiles,
  type Projectile,
} from './Projectile';
import {
  createEnemyProjectilePool,
  updateEnemyProjectiles,
  type EnemyProjectile,
} from './EnemyProjectile';
import {
  createParticlePool,
  spawnParticles,
  updateParticles,
  type Particle,
} from './Particle';
import { createChainArcPool, updateChainArcs, type ChainArc } from './ChainArc';
import { placeAltar, updateAltar, type Altar } from './Altar';
import { createChestPool, popChampionLoot, updateChests, type Chest } from './Chest';
import { createPickupPool, updatePickups, type Pickup } from './Pickup';
import {
  buildEncounters,
  rollAndSpawnDrop,
  standStill,
  updateEncounterEntry,
  updateEncounterDoors,
  updateEncounterResolve,
  type RoomEncounter,
} from './Encounter';
import { dashStrike, meleeAttack, shotDirection, swingDirection, type HitSource } from './Combat';
import { NO_HEAT, heatStatMults, type HeatConfig } from './Heat';
import { createRng, type Rng } from '../utils/rng';
import type { InputIntent } from './Input';
import type { Vec2 } from '../utils/math';
import type { BossState } from './Boss';

/**
 * Run-level state (Phase 8a). Spans the WHOLE descent — it PERSISTS across a
 * floor change (descend mutates it) and is only reset when a new run begins.
 * loadFloor (a per-floor reset) deliberately does NOT touch this; the new-run
 * reset is Phase 8b's job (permadeath). Keeping it a sub-object makes that seam
 * explicit: "reset the run" = replace `run`, "load a floor" = everything else.
 */
export interface RunState {
  /** Current floor, 1-based. */
  depth: number;
  /** Bosses dealt when the run starts, in floor order. */
  bosses: BossGimmickId[];
  /** Floors fully cleared + descended this run. */
  floorsCleared: number;
  /** Enemies killed this run. */
  kills: number;
  /** Wall-clock survived this run, seconds. */
  timeSec: number;
  lastHitBy: HitSource | null;
  cleanBossKill: boolean;
  /** META PR2 — WILDFIRE kills this run: burn-TICK kills on CHAIN-spread enemies (the
   *  chain×burn synergy finishing the pack). Incremented at the Combat death choke;
   *  used by the app layer to track the best run for the Fire Rate milestone.
   *  Deterministic (a pure fn of seed+config); reset per run like kills/timeSec. */
  wildfireKills: number;
  /** META LAYER 2 — has this run's GUARANTEED-FIRST lean drop been delivered yet? The
   *  first powerup that SPAWNS in a leaned run is relabelled to the lean kind (once);
   *  this gates that to fire exactly once per run. Reset per run. No effect when the run
   *  has no lean (config.runStart null). */
  leanFirstDelivered: boolean;
}

/** Descent stairs for the CURRENT floor (per-floor; RESET unplaced by loadFloor,
 *  PINNED to the boss room by the encounter resolve on its clear — see #44).
 *  Opens when the floor's boss dies. Staying within reach leads to descent. */
export interface Stairs {
  /** World position (centre of the boss room; (0,0) until first placed). */
  x: number;
  y: number;
  /** Index into rooms[] of the stairs room, or -1 before any room clears. */
  roomIndex: number;
  /** True once this floor's BOSS is defeated (bossDefeated) — the exit is open.
   *  (Was "every room cleared"; side rooms are optional as of Phase 8.) */
  active: boolean;
  /** Seconds the player has stayed within reach of the open stairs. */
  held: number;
  /** May standing in reach start the wait? False from the step the boss leaves its choice
   *  of two powers, until the hero takes one or steps out of reach once — so nobody is
   *  taken down while standing on the stairs when the boss falls. True on a fresh floor. */
  armed: boolean;
}

/** META PR1 — per-run CONFIG fed in from the app/meta layer (the unlocked-content set,
 *  later run-start choice + Heat). The crux of the meta boundary: src/game/ receives
 *  this as a PURE INPUT (data in), and NEVER reads localStorage — the app layer
 *  (src/state/Meta + main.ts) owns the I/O and builds this. A run is deterministic
 *  given (seed, config). Extensible: runStart (L2) / heat (L3) join here without rework. */
export interface RunConfig {
  /** Unlocked content ids (e.g. 'freeze') — gates LOCKABLE drop kinds into the pool. */
  unlocked: ReadonlySet<string>;
  /** META LAYER 2 — the RUN-START LEAN: a single powerup-kind id (e.g. 'burn') the run
   *  is steered toward, or null for "No Lean" (= today exactly). The leaned kind is
   *  weighted higher in the drop roll AND guaranteed to be the FIRST powerup surfaced.
   *  POWER-NEUTRAL: steers WHICH drops appear, never how many. */
  runStart: string | null;
  /** META LAYER 3 — the chosen HEAT: per-modifier ranks the sim multiplies into the
   *  enemy/rule difficulty. NO_HEAT (all 0) = today exactly. Power-neutral INVERTED:
   *  hardens the world, never the player. */
  heat: HeatConfig;
  /** The day ('YYYY-MM-DD') of a dungeon-of-the-day run; absent on a normal run. Set by
   *  startDayRun (src/game/DayRun.ts). The simulation never reads it. */
  day?: string;
}

/** Base config: nothing unlocked + no lean + no heat → a clean save plays EXACTLY like
 *  today. The default for createGameState + the graceful fallback when meta is absent. */
export const BASE_RUN_CONFIG: RunConfig = { unlocked: new Set<string>(), runStart: null, heat: NO_HEAT };

export interface GameState {
  player: PlayerState;
  room: RoomState;
  /** META PR1 — the unlocked-content (+ later run-start/Heat) config for this run. */
  config: RunConfig;
  /** Run-level state — PERSISTS across descents (see RunState). */
  run: RunState;
  /** Current floor's descent stairs (per-floor; see Stairs). */
  stairs: Stairs;
  /** Player spawn (world units) — centre of the generated floor's spawn room. */
  spawn: { x: number; y: number };
  /** Seed the current floor was generated from. */
  seed: number;
  /** Seconds elapsed in the current life. */
  time: number;
  projectiles: Projectile[];
  enemies: Enemy[];
  /** Ranged-enemy bolts in flight (separate pool from the player's projectiles). */
  enemyProjectiles: EnemyProjectile[];
  particles: Particle[];
  /** Chain-arc bolts (synergy arc PR3) — cosmetic-in-sim like particles; the chain
   *  loop records segments, the renderer draws + fades them. */
  chainArcs: ChainArc[];
  /** Golden chests on this floor (placed at chestRooms centres in loadFloor). NOT in
   *  the enemy pool → never affects roomEnemyCount / the clear-gate. */
  chests: Chest[];
  altar: Altar;
  pickups: Pickup[];
  /** Per-room encounter table (DFS order; index 0 = spawn room). */
  rooms: RoomEncounter[];
  /** Index of the currently-active (locked) room, or -1. At most one. */
  activeRoom: number;
  /** Index into rooms[] of this floor's BOSS room (Phase 8) — set per-floor from
   *  the generated Floor.bossRoom. The boss spawns when this room activates and
   *  gates descent (stairs pin here). */
  bossRoom: number;
  /** Companion state for the live boss (Phase 8), or null when no boss is active
   *  (between floors, or before the boss room activates / after the boss dies).
   *  The boss itself is a pooled Enemy; this holds its rich phase/gimmick state. */
  boss: BossState | null;
  /** Durable per-floor flag: true once THIS floor's boss has been killed. The
   *  boss is the floor's descent gate (Phase 8) — stairs unlock on boss death,
   *  not on every room being cleared (side rooms are optional). Distinct from
   *  `boss === null`, which is ALSO true before the boss spawns; this only flips
   *  true on death and resets in loadFloor. */
  bossDefeated: boolean;
  /** Enemy active-flags snapshot from the start of this frame, for death detection. */
  prevEnemyActive: boolean[];
  /** Seeded RNG for drop rolls (separate stream from generation). */
  dropRng: Rng;
  /** Seeded RNG for COMBAT rolls — crit (synergy arc PR4). A stream INDEPENDENT of
   *  dropRng (distinct seed offset), so adding crit can't shift drop sequences; only
   *  drawn when critLevel > 0, so default runs / existing tests are byte-identical.
   *  Reseeded per floor like dropRng (the determinism discipline). */
  combatRng: Rng;
  /** Seeded RNG for GOLDEN-CHEST content rolls — a third stream INDEPENDENT of
   *  dropRng + combatRng (distinct seed offset), so chests can't desync drops/crits.
   *  Reseeded per floor; drawn only when a chest opens. */
  chestRng: Rng;
  /** Per-kind drop tally for the ?debug funnel (within-run; reset on death). */
  dropCounts: {
    health: number;
    melee: number;
    ranged: number;
    pierce: number;
    knockback: number;
    extraCharge: number;
    fasterRecharge: number;
    dashStrike: number;
    lifesteal: number;
    burn: number;
    chain: number;
    crit: number;
    freeze: number;
    fireRate: number;
    maxHp: number;
    damageReduction: number;
    riposte: number;
  };
  /** Global freeze-frame on impact, seconds. While > 0 the sim is paused. */
  hitstopTimer: number;
  /** Screen-shake countdown, seconds (renderer reads it). */
  shakeTimer: number;
  /** Dead time remaining before the run ends, seconds (the death-pause lead-in). */
  deathTimer: number;
  /** PERMADEATH (Phase 7b): true once the death pause elapses — the run is over
   *  and the sim is frozen, awaiting an explicit startNewRun (the restart). */
  runOver: boolean;
  /** VICTORY (W=8 climax): true once the player beats the FINAL boss at the win-depth W
   *  (HEAT.unlockDepth) and completes the stairs wait — the run is WON + capped (no floor
   *  beyond W) and the sim freezes, awaiting restart. ⚠️ MUTUALLY EXCLUSIVE with runOver:
   *  runWon is set only on the win path (player alive, in descendIfReady), runOver only
   *  on death (!player.alive) — a dead player never reaches the win path, so a run ends
   *  in EXACTLY ONE of death OR victory. */
  runWon: boolean;
}

/** Reused aim scratch — keeps `update` allocation-free. */
const _aim: Vec2 = { x: 0, y: 0 };

/** Drop RNG seed — a distinct stream from the floor generator. */
const dropSeed = (seed: number): number => (seed + 0x9e3779b9) >>> 0;
/** Combat-rng seed: a DISTINCT offset from dropSeed so the crit stream is independent
 *  of the drop stream (adding crit never perturbs drop sequences). */
const combatSeed = (seed: number): number => (seed + 0x85ebca6b) >>> 0;
/** Chest-rng seed: a THIRD distinct offset (≠ drop 0x9e3779b9, ≠ combat 0x85ebca6b)
 *  so chest content rolls are independent of both the drop + crit streams. */
const chestSeed = (seed: number): number => (seed + 0xc2b2ae35) >>> 0;

export function createGameState(config?: RunConfig): GameState {
  const state: GameState = {
    player: createPlayer(0, 0),
    room: { tilesX: 0, tilesY: 0, tileSize: 1, walls: [], solid: [] },
    config: config ?? BASE_RUN_CONFIG,
    // Run state starts a fresh run; loadFloor below does NOT reset this.
    run: { depth: 1, bosses: [], floorsCleared: 0, kills: 0, timeSec: 0, lastHitBy: null, cleanBossKill: false, wildfireKills: 0, leanFirstDelivered: false },
    stairs: { x: 0, y: 0, roomIndex: -1, active: false, held: 0, armed: true },
    spawn: { x: 0, y: 0 },
    seed: DUNGEON.defaultSeed,
    time: 0,
    projectiles: createProjectilePool(),
    enemies: createEnemyPool(),
    enemyProjectiles: createEnemyProjectilePool(),
    particles: createParticlePool(),
    chainArcs: createChainArcPool(),
    chests: createChestPool(),
    altar: { x: 0, y: 0, roomIndex: -1, offers: [], held: 0, armed: false, got: null },
    pickups: createPickupPool(),
    rooms: [],
    activeRoom: -1,
    bossRoom: -1,
    boss: null,
    bossDefeated: false,
    prevEnemyActive: [],
    dropRng: createRng(dropSeed(DUNGEON.defaultSeed)),
    combatRng: createRng(combatSeed(DUNGEON.defaultSeed)),
    chestRng: createRng(chestSeed(DUNGEON.defaultSeed)),
    dropCounts: { health: 0, melee: 0, ranged: 0, pierce: 0, knockback: 0, extraCharge: 0, fasterRecharge: 0, dashStrike: 0, lifesteal: 0, burn: 0, chain: 0, crit: 0, freeze: 0, fireRate: 0, maxHp: 0, damageReduction: 0, riposte: 0 },
    hitstopTimer: 0,
    shakeTimer: 0,
    deathTimer: 0,
    runOver: false,
    runWon: false,
  };
  state.prevEnemyActive = state.enemies.map((e) => e.active);
  startNewRun(state, DUNGEON.defaultSeed);
  return state;
}

/** Generate the floor for `seed` and (re)initialise everything onto it — a
 *  WITHIN-RUN reset (Phase 6 owns persistence). Pools are REUSED; the powerup
 *  toggles (via createPlayer) and any drops are cleared, so nothing survives. */
function loadFloor(state: GameState, seed: number): void {
  const floor = generateDungeon(seed);
  state.room = floor.room;
  state.spawn = floor.spawn;
  state.seed = seed;
  state.player = createPlayer(floor.spawn.x, floor.spawn.y);
  for (const e of state.enemies) e.active = false;
  for (const p of state.projectiles) p.active = false;
  for (const p of state.enemyProjectiles) p.active = false;
  for (const p of state.particles) p.active = false;
  for (const a of state.chainArcs) a.active = false;
  for (const pk of state.pickups) pk.active = false;
  state.rooms = buildEncounters(floor, state.run.depth, state.config.unlocked, state.config.heat, seed); // Phase 7c: depth-scaled spawns; meta PR2: armored gating; L3: Heat crowd
  placeAltar(state, floor, seed);
  state.activeRoom = -1;
  state.bossRoom = floor.bossRoom; // Phase 8: boss room for this floor
  // GOLDEN CHESTS: place a chest at each chest room's centre (additive — chestRooms
  // never the spawn/boss room). Reuse the pool; deactivate the rest. Opened on
  // contact once the room is cleared (see updateChests).
  for (const c of state.chests) c.active = false;
  const ts = floor.room.tileSize;
  for (let i = 0; i < floor.chestRooms.length && i < state.chests.length; i++) {
    const ri = floor.chestRooms[i];
    const r = floor.rooms[ri];
    const c = state.chests[i];
    c.active = true;
    c.opened = false;
    c.mimicFighting = false;
    c.roomIndex = ri;
    c.x = (r.x + r.w / 2) * ts;
    c.y = (r.y + r.h / 2) * ts;
  }
  state.boss = null; // no boss until its room activates
  state.bossDefeated = false; // this floor's boss must be killed to unlock descent
  // Stairs start UNPLACED + inactive: PINNED to the boss room by the encounter
  // resolve on its clear, and only shown once the boss is dead (bossDefeated).
  // NOTE: state.run is intentionally NOT touched here (it spans the whole
  // run; Phase 8b owns the new-run reset).
  state.stairs.roomIndex = -1;
  state.stairs.x = 0;
  state.stairs.y = 0;
  state.stairs.active = false;
  state.stairs.held = 0;
  state.stairs.armed = true;
  state.dropRng = createRng(dropSeed(seed));
  state.combatRng = createRng(combatSeed(seed)); // independent stream, reseeded per floor
  state.chestRng = createRng(chestSeed(seed)); // independent stream, reseeded per floor
  state.dropCounts.health = 0;
  state.dropCounts.melee = 0;
  state.dropCounts.ranged = 0;
  state.dropCounts.pierce = 0;
  state.dropCounts.knockback = 0;
  state.dropCounts.extraCharge = 0;
  state.dropCounts.fasterRecharge = 0;
  state.dropCounts.dashStrike = 0;
  state.dropCounts.lifesteal = 0;
  state.dropCounts.burn = 0;
  state.dropCounts.chain = 0;
  state.dropCounts.crit = 0;
  state.dropCounts.freeze = 0;
  state.dropCounts.fireRate = 0;
  state.dropCounts.maxHp = 0;
  state.dropCounts.damageReduction = 0;
  state.dropCounts.riposte = 0;
  for (let i = 0; i < state.enemies.length; i++) state.prevEnemyActive[i] = false;
  state.hitstopTimer = 0;
  state.shakeTimer = 0;
  state.deathTimer = 0;
  state.time = 0;
}

// A descent and a return to a kept floor start at the spawn with the same build.
function capturePlayer(p: PlayerState) {
  return {
    meleeLevel: p.meleeLevel,
    rangedLevel: p.rangedLevel,
    pierceLevel: p.pierceLevel,
    knockbackLevel: p.knockbackLevel,
    extraChargeLevel: p.extraChargeLevel,
    fasterRecharge: p.fasterRecharge,
    dashStrike: p.dashStrike,
    riposte: p.riposte,
    lifestealLevel: p.lifestealLevel,
    burnLevel: p.burnLevel,
    chainLevel: p.chainLevel,
    critLevel: p.critLevel,
    freezeLevel: p.freezeLevel,
    fireRateLevel: p.fireRateLevel,
    hpLevel: p.hpLevel,
    drLevel: p.drLevel,
    health: p.health,
  };
}

type CarriedPlayer = ReturnType<typeof capturePlayer>;

function restorePlayer(player: PlayerState, carried: CarriedPlayer): void {
  Object.assign(player, carried);
  player.dashCharges = dashMaxCharges(player);
}

/** Plain data for rebuilding the floor as it was on arrival. */
export interface RunArrival extends Omit<RunState, 'lastHitBy'> {
  seed: number;
  config: Omit<RunConfig, 'unlocked'> & { unlocked: string[] };
  player: CarriedPlayer;
}

export function arrivalOf(state: GameState): RunArrival {
  const { depth, bosses, floorsCleared, kills, timeSec, cleanBossKill, wildfireKills, leanFirstDelivered } = state.run;
  return {
    seed: state.seed,
    depth,
    bosses: [...bosses],
    floorsCleared,
    kills,
    timeSec,
    cleanBossKill,
    wildfireKills,
    leanFirstDelivered,
    config: { ...state.config, unlocked: [...state.config.unlocked], heat: { ...state.config.heat } },
    player: capturePlayer(state.player),
  };
}

export function resumeRun(state: GameState, arrival: RunArrival): void {
  const { seed, config, player, ...run } = arrival;
  state.config = { ...config, unlocked: new Set(config.unlocked), heat: { ...config.heat } };
  state.run = { ...run, bosses: [...run.bosses], lastHitBy: null };
  state.runOver = false;
  state.runWon = false;
  loadFloor(state, seed);
  restorePlayer(state.player, player);
}

/**
 * Start a FRESH run (Phase 7b): reset the run-level state, then load floor 1 from
 * `seed`. The ONLY new-run entry — createGameState delegates here and the restart
 * action calls it. loadFloor does the per-floor reset (fresh player via
 * createPlayer => health + powerups cleared; pools + rooms re-armed); here we add
 * the `run` reset + clear runOver that loadFloor deliberately leaves alone. The
 * seed is caller-provided (impure layer) so the sim stays pure/deterministic.
 */
export function startNewRun(state: GameState, seed: number, config?: RunConfig): void {
  // META PR1: the app layer passes the meta-derived config for THIS run (unlocked
  // content). Omitted (tests / no-meta) → keep the existing config (base by default).
  if (config) state.config = config;
  state.run.depth = 1;
  state.run.bosses = dealBosses(seed);
  state.run.floorsCleared = 0;
  state.run.kills = 0;
  state.run.timeSec = 0;
  state.run.lastHitBy = null;
  state.run.cleanBossKill = false;
  state.run.wildfireKills = 0;
  state.run.leanFirstDelivered = false;
  state.runOver = false;
  state.runWon = false;
  loadFloor(state, seed);
}

/**
 * GIMMICK #2 — perform a pending boss SUMMON. The boss's SUMMON strike only
 * RECORDS intent (state.boss.pendingSummon) so Boss never imports spawnEnemy (no
 * Enemy<->Boss cycle); the spawn side-effect lives HERE. Spawns `count` adds along
 * the recorded line (origin + axis * (lineOffset + k*lineSpacing)) — a pierce-
 * friendly column — tagged to the boss room (so despawn-on-death + roomEnemyCount
 * treat them as the boss's), then clears the request. No-op when none pending.
 * Where the hero stands decides the start, as for the first enemies of a room (see
 * updateEncounterEntry): a place is first brought inside the boss room, as the end of
 * updateEnemies does. A skull whose place is within a ghoul's reach of the hero starts
 * in a corner of the boss room (the farthest corner first), and one that then stands
 * within waveClear of the hero stands still for a moment and can be hurt in it. Every
 * other skull starts on its place and comes at once. Exported so the consume step is
 * unit-testable in isolation. Spawns stop at a full pool. Called from `update` after
 * updateEnemies. Idempotent: clears pendingSummon so it can't re-spawn next frame.
 */
export function consumeBossSummon(state: GameState): void {
  const summon = state.boss?.pendingSummon;
  if (!summon) return;
  const hm = heatStatMults(state.config.heat); // L3 Heat: summoned adds scale too
  const { x: px, y: py } = state.player;
  const rect = state.rooms[state.bossRoom]?.rect;
  const ts = state.room.tileSize;
  const radius = ENEMY_TYPES.bossadd.radius;
  const apart = rect
    ? corners(rect).sort((a, b) => Math.hypot(b.x - px, b.y - py) - Math.hypot(a.x - px, a.y - py))
    : [];
  let moved = 0;
  for (let k = 0; k < summon.count; k++) {
    const slot = state.enemies.findIndex((en) => !en.active);
    if (slot < 0) break;
    const dist = BOSS.summon.lineOffset + k * BOSS.summon.lineSpacing;
    let x = summon.originX + summon.axisX * dist;
    let y = summon.originY + summon.axisY * dist;
    if (rect && state.activeRoom >= 0) {
      x = clamp(x, rect.x * ts + radius, (rect.x + rect.w) * ts - radius);
      y = clamp(y, rect.y * ts + radius, (rect.y + rect.h) * ts - radius);
    }
    if (rect && Math.hypot(x - px, y - py) < ENEMY_TYPES.chaser.attackRange) {
      const c = apart[moved++ % apart.length];
      x = c.x;
      y = c.y;
    }
    if (!spawnEnemy(state.enemies, x, y, state.run.depth, 'bossadd', state.bossRoom, hm)) break;
    const e = state.enemies[slot]; // spawnEnemy takes the first free slot
    if (Math.hypot(e.x - px, e.y - py) < ROOM_KINDS.waveClear) standStill(e);
  }
  state.boss!.pendingSummon = null;
}

/** Deterministic next-floor seed from the current seed + the (new) depth. Pure +
 *  exported so the descent is reproducible and unit-testable. 32-bit via imul. */
export function nextFloorSeed(seed: number, depth: number): number {
  return (seed + Math.imul(DESCENT.seedStride, depth)) >>> 0;
}

/** Does a pair of powers (a choice) still lie in room `roomIndex`? */
function choiceOpenIn(state: GameState, roomIndex: number): boolean {
  for (const pk of state.pickups) {
    if (pk.active && pk.pairId >= 0 && pk.room === roomIndex) return true;
  }
  return false;
}

/** Open the stairs on boss death and count time within reach. Returns true once
 *  the wait ends in a descent or victory (the caller should end the frame). */
function descendIfReady(state: GameState, dt: number): boolean {
  const stairs = state.stairs;
  // Phase 8: the BOSS is the floor's climax + descent gate. Stairs unlock when the
  // floor's boss is DEAD — NOT when every room is cleared. The spanning-tree layout
  // lets the player reach + kill the boss with side rooms never entered, so an
  // all-cleared gate would strand them with no stairs (the progression-blocker).
  // Side rooms are now optional (loot/explore). bossDefeated is durable + per-floor
  // (set on boss death, reset in loadFloor); the stairs are already pinned to the
  // boss room by placeStairs on its clear (same frame), so they're positioned the
  // moment they activate and the player is standing on them.
  stairs.active = state.bossDefeated;
  const p = state.player;
  if (!stairs.active || Math.hypot(p.x - stairs.x, p.y - stairs.y) > DESCENT.contactRadius) {
    stairs.held = 0;
    stairs.armed = true;
    return false;
  }
  // The boss's choice lies in this room: a hero standing here when the boss fell waits
  // for it to be taken, or steps off once (which re-arms the stairs above).
  if (!stairs.armed) {
    if (choiceOpenIn(state, stairs.roomIndex)) {
      stairs.held = 0;
      return false;
    }
    stairs.armed = true;
  }
  stairs.held = Math.min(stairs.held + dt, DESCENT.holdSec);
  if (stairs.held < DESCENT.holdSec) return false;
  // WIN (W=8 climax — the HARD CAP): at the win-depth W (HEAT.unlockDepth) the boss is
  // the FINAL boss; beating it + completing the stairs wait ends the run in victory instead of
  // descending — there is no floor beyond W. Sets runWon (the counterpart to runOver);
  // the player is alive here (this fn isn't reached when dead), so runWon/runOver stay
  // mutually exclusive. `>=` is defensive (the cap means depth can never exceed W).
  if (state.run.depth >= HEAT.unlockDepth) {
    state.runWon = true;
    return true; // run over (WON) — caller ends the frame; update() then freezes on runWon
  }
  // Descend: run state PERSISTS (mutated, not reset) across the floor change.
  state.run.depth += 1;
  state.run.floorsCleared += 1;
  const carried = capturePlayer(p);
  loadFloor(state, nextFloorSeed(state.seed, state.run.depth));
  restorePlayer(state.player, carried);
  // Descend FLOURISH (juice): a violet (stairs-coloured) burst at the new spawn —
  // an "arrival" flare that pops through the bloom under the receding floor-
  // transition cover. Deterministic; loadFloor cleared the pool just above.
  spawnParticles(state.particles, state.spawn.x, state.spawn.y, DESCENT.burstCount, PALETTE.stairs);
  return true;
}

/** Regenerate the floor with a new seed (debug "cycle floors" affordance). */
/** The player leaves the run from the pause: it is lost at once, with no killer, no death
 *  pause and no particle. Does nothing to a run that is already lost or won. */
export function endRun(state: GameState): void {
  if (!state.player.alive || state.runOver || state.runWon) return;
  state.player.alive = false;
  state.run.lastHitBy = null;
  state.runOver = true;
}

export function regenerate(state: GameState, seed: number): void {
  loadFloor(state, seed);
}

export function update(state: GameState, intent: InputIntent, dt: number): void {
  const p = state.player;

  // WON (W=8 climax): the run is over (victory) — freeze the sim, like runOver, until an
  // explicit startNewRun (restart). Set in descendIfReady once the final stairs wait ends.
  if (state.runWon) return;

  // Dead: the death pause plays the death particles/shake as a lead-in, then the
  // RUN ENDS (permadeath). The sim stays frozen at runOver — no same-floor
  // respawn — until an explicit startNewRun (the restart action) begins a fresh run.
  if (!p.alive) {
    if (state.deathTimer > 0) {
      state.deathTimer -= dt;
      if (state.deathTimer <= 0) state.runOver = true;
    }
    return;
  }

  // Hit-stop: pause the entire sim for a few ms to sell the impact.
  if (state.hitstopTimer > 0) {
    state.hitstopTimer -= dt;
    return;
  }

  state.time += dt;
  state.run.timeSec += dt; // run-level survival clock (persists across descents)

  // Snapshot enemy liveness BEFORE this frame's deaths (for drop detection).
  for (let i = 0; i < state.enemies.length; i++) state.prevEnemyActive[i] = state.enemies[i].active;

  updatePlayer(p, intent, dt, state.room);

  // Dash-strike: a damaging dash hits enemies it sweeps through (once each). Runs
  // on the freshly-moved player, BEFORE the death-diff below, so its kills count +
  // roll drops like any other.
  if (p.dashTimer > 0 && p.dashStrike) dashStrike(state);

  // Encounter: entering an idle room activates it (spawns enemies + locks doors).
  updateEncounterEntry(state);
  // Maintain the active room's seal: re-lock any doorway the player has vacated
  // (cells under the player are skipped on lock so they can't be embedded).
  updateEncounterDoors(state);

  // A press can wait briefly for the sword to be ready. A hold uses the same
  // cooldown and current aim for every swing.
  if (intent.melee) {
    intent.melee = false;
    p.meleeWait = EARLY_PRESS.holdSec;
  }
  if (p.meleeCdTimer <= 0 && (p.meleeWait > 0 || intent.meleeHeld)) {
    p.meleeWait = 0;
    const aim = swingDirection(state, intent, _aim);
    meleeAttack(state, aim.x, aim.y);
    p.meleeCdTimer = MELEE.cooldown;
    p.meleeAnimTimer = MELEE.active;
  }

  // Ranged — held; fires at the weapon cooldown. PIERCE changes what a shot DOES;
  // RANGED level changes the COUNT; the FIRE-RATE track (meta PR2, unlockable) shortens
  // the interval (cooldownMult, ×1 at level 0 → base unchanged).
  if (intent.ranged && p.rangedCdTimer <= 0) {
    const aim = shotDirection(state, intent, _aim);
    fireProjectile(state.projectiles, p.x, p.y, aim.x, aim.y, p.rangedLevel); // Phase 9: multishot by level
    p.shotX = aim.x;
    p.shotY = aim.y;
    p.rangedCdTimer = RANGED.cooldown * FIRE_RATE_LEVELS.cooldownMult[p.fireRateLevel];
  }

  updateProjectiles(state, dt);
  updateEnemies(state, dt); // ranged enemies fire bolts here; the boss may request a summon
  consumeBossSummon(state); // GIMMICK #2: perform any wave the SUMMON strike recorded
  updateEnemyProjectiles(state, dt); // ...which travel + hit the player here

  // Deaths this frame -> run kill tally + seeded drop rolls at the death positions.
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (state.prevEnemyActive[i] && !e.active) {
      state.run.kills += 1;
      if (e.champion) popChampionLoot(state, e);
      else rollAndSpawnDrop(state, e.x, e.y, state.dropRng);
      // The boss of any floor but the last also leaves a choice of two powers, after the
      // usual drop roll (which is unchanged). The Last King's stairs end the run instead.
      if (e.type === 'boss' && state.run.depth < HEAT.unlockDepth) {
        popChampionLoot(state, e);
        state.stairs.armed = false;
      }
    }
  }
  // Phase 8: drop the boss companion state once the boss Enemy dies (its slot is
  // freed) so render/HUD/shield logic all switch off together. The death already
  // counted above + cleared the room via roomEnemyCount.
  if (state.boss && !state.enemies[state.boss.slot].active) {
    if (!state.boss.hurtPlayer) state.run.cleanBossKill = true;
    // Boss death position (the slot is inactive but its x/y persist) — captured
    // before state.boss is nulled below, for the celebration burst.
    const bx = state.enemies[state.boss.slot].x;
    const by = state.enemies[state.boss.slot].y;
    // GIMMICK #2 (adds): the boss is dead -> DESPAWN any lingering adds so (1) the
    // room clears on BOSS death (roomEnemyCount hits 0 in updateEncounterResolve
    // on the next line) instead of requiring every add dead — the research-
    // condemned grind — and (2) adds don't strand the room or chase the player
    // post-fight. The kill/drop loop above ran first (prevEnemyActive is snapshot
    // at frame start), so these despawns are NOT counted as kills and roll NO
    // drops. Non-boss rooms never reach here (state.boss is null).
    for (const a of state.enemies) {
      if (a.active && a.roomIndex === state.bossRoom) a.active = false;
    }
    state.boss = null;
    // Durable signal that THIS floor's boss is dead -> descent unlocks (see
    // descendIfReady). Survives state.boss going null; reset in loadFloor.
    state.bossDefeated = true;
    // BOSS-DEATH CELEBRATION (juice PR-5) — one-shot, boss-EXCLUSIVE (only this
    // block reaches here), DETERMINISTIC. Adds feedback only; the mechanical outcome
    // (bossDefeated + descent unlock) above is unchanged. A big shake (reuses the
    // shake state/decay; the magnitude > a player hit since shakeDuration > SHAKE
    // .duration; zeroes under reduce-motion in main.ts), a slow-mo hit-stop (longer
    // than crit's; the freeze lands next frame), and a big two-wave burst: a hot-
    // white bloom flare + a boss-coloured wave (seeded burst → deterministic).
    state.shakeTimer = BOSS_DEATH.shakeDuration;
    if (BOSS_DEATH.hitstop > state.hitstopTimer) state.hitstopTimer = BOSS_DEATH.hitstop;
    spawnParticles(state.particles, bx, by, BOSS_DEATH.burstCount, 0); // hot-white flare
    spawnParticles(state.particles, bx, by, BOSS_DEATH.burstCount, ENEMY_DEATH_TINT.boss);
  }
  // Clear the active room if its enemies are all dead -> unlock doors.
  updateEncounterResolve(state);
  // Open a golden chest the player is touching (only in a cleared room) → pops the
  // 1-of-2 pickups. BEFORE updatePickups so the picks register this frame — but they
  // spawn with a presentation grace (clear of the player, perpendicular to approach),
  // so the CHOICE is always shown for a beat before either can be grabbed.
  updateChests(state);
  // Collect any pickup the player is touching (respecting each pickup's spawn grace).
  updatePickups(state, dt);
  updateAltar(state, dt);

  // The stairs open when the boss dies. A lethal hit on the stairs still ends the run.
  if (p.health > 0 && descendIfReady(state, dt)) return;

  updateParticles(state.particles, dt);
  updateChainArcs(state.chainArcs, dt); // fade chain-arc bolts (cosmetic)

  if (state.shakeTimer > 0) state.shakeTimer -= dt;

  // Death trigger.
  if (p.health <= 0) {
    p.alive = false;
    p.health = 0;
    state.deathTimer = PLAYER_COMBAT.deathPause;
    spawnParticles(state.particles, p.x, p.y, PARTICLE.deathCount);
    state.shakeTimer = SHAKE.duration;
  }
}
