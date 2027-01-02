/**
 * Combat-core audio: a SIBLING to EntityRenderer. It watches game STATE and
 * fires a sound on an observable state change — exactly mirroring how the
 * renderer diffs prev/current (e.g. an enemy's flashTimer going 0->positive =
 * a hit landed). It reads state and writes only sound; it NEVER mutates the sim,
 * and lives entirely in the output layer (src/audio/).
 *
 * Edge detection per frame (rising edges of render-observable signals):
 *   shoot  player projectile slot active false->true
 *   swing  player.meleeAnimTimer 0->>0
 *   dash   player.dashTimer 0->>0
 *   hit    enemy.flashTimer 0->>0           (CONTACT — seed-guarded)
 *   death  enemy.active true->false         (CONTACT — seed-guarded)
 *   blocked    boss.blockedFlash, enemy.blockTimer or enemy.blocks increases
 *   shieldDown boss.staggerTimer 0->>0
 *   bossAngry  boss.outerPhase 1->2
 *   warn   active boss/bruiser/ranged enemy enters telegraph
 *   hurt   player.hitFlashTimer 0->>0       (CONTACT — seed-guarded)
 *   dodge  player.dodgeFxTimer 0->>0
 *   seal   activeRoom -1->a room            (boss for the boss room)
 *   ambush wavesCome increases in the same active room
 *   clear  activeRoom a room->-1, and that room is cleared
 *   chest  chest.opened false->true
 *   power  pickup.active true->false        (heal for health), or an altar trade
 *   lose   runOver false->true;  win: runWon false->true
 *   stairs the floor changed and the run went deeper
 *
 * FLOOR-RESET GUARD: loadFloor (descent/restart) deactivates every enemy and
 * recreates the player, which would otherwise read as a burst of death/hit/hurt
 * edges. On the frame game.seed changed we fire nothing but the stairs tune and just refresh the
 * snapshot, so the next frame diffs cleanly with no phantom one-frame-late edge.
 */

import type { SfxSink, TuneName } from './AudioEngine';
import { roomGivenUp } from '../game/Encounter';

const WIND_UP_TUNES = new Map<string, TuneName>([
  ['boss', 'slamSoon'],
  ['bruiser', 'heavySoon'],
  ['ranged', 'boltSoon'],
]);

/** Minimal structural view of the state the audio layer reads (the real
 *  GameState satisfies it — keeps this decoupled + unit-testable). */
export interface AudioView {
  seed: number;
  player: {
    meleeAnimTimer: number;
    dashTimer: number;
    hitFlashTimer: number;
    dodgeFxTimer: number;
  };
  enemies: ReadonlyArray<{ active: boolean; flashTimer: number; type: string; phase: string; blockTimer?: number; blocks?: number }>;
  boss: { blockedFlash: number; staggerTimer: number; outerPhase?: number } | null;
  projectiles: ReadonlyArray<{ active: boolean }>;
  pickups: ReadonlyArray<{ active: boolean; collected: boolean; kind: string }>;
  chests: ReadonlyArray<{ opened: boolean }>;
  altar?: { got: string | null };
  rooms: ReadonlyArray<{ phase: string; wavesCome: number }>;
  activeRoom: number;
  bossRoom: number;
  runOver: boolean;
  runWon: boolean;
  run: { depth: number };
}

const rose = (prev: number, now: number): boolean => prev <= 0 && now > 0;

export class AudioManager {
  private readonly sink: SfxSink;
  private muted = false;

  // Render-side snapshot of the previous frame's observable signals.
  private prevSeed: number;
  private prevMeleeAnim = 0;
  private prevDashTimer = 0;
  private prevHitFlash = 0;
  private prevDodgeFx = 0;
  private prevBlockedFlash = 0;
  private prevStaggerTimer = 0;
  private prevBossPhase = 0;
  private readonly prevEnemyActive: boolean[] = [];
  private readonly prevEnemyFlash: number[] = [];
  private readonly prevEnemyWindUp: boolean[] = [];
  private readonly prevEnemyBlock: number[] = [];
  private readonly prevEnemyBlocks: number[] = [];
  private readonly prevProjActive: boolean[] = [];
  private readonly prevPickup: boolean[] = [];
  private readonly prevOpened: boolean[] = [];
  private prevAltarTrade = false;
  private prevRoom = -1;
  private prevWaves = 0;
  private prevDepth = 1;
  private prevOver = false;
  private prevWon = false;

  constructor(sink: SfxSink, initial: AudioView) {
    this.sink = sink;
    this.prevSeed = initial.seed;
    this.snapshot(initial); // seed the prev arrays so frame 1 fires nothing
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  /** Diff this frame against the last + fire the matching SFX on rising edges.
   *  Call once per frame, after EntityRenderer.sync. */
  sync(game: AudioView): void {
    const seedChanged = game.seed !== this.prevSeed;
    // Fire only on a normal, same-floor, unmuted frame. On a floor-reset frame
    // (or while muted) we suppress every trigger but STILL refresh the snapshot
    // below, so the next frame has no stale/phantom edge.
    // The same seed twice (a new try at the dungeon of the day) is no floor change, so the
    // frame in which the run end goes back to false is silent too: every enemy that is
    // cleared away would sound like a kill.
    const restarted = (this.prevOver && !game.runOver) || (this.prevWon && !game.runWon);
    const fire = !this.muted && !seedChanged && !restarted;

    if (fire) {
      const p = game.player;
      // Player ACTIONS.
      if (rose(this.prevMeleeAnim, p.meleeAnimTimer)) this.sink.play('swing');
      if (rose(this.prevDashTimer, p.dashTimer)) this.sink.play('dash');
      if (rose(this.prevDodgeFx, p.dodgeFxTimer)) this.sink.play('dodge');
      // Player CONTACT (also under the seed guard via `fire`).
      if (rose(this.prevHitFlash, p.hitFlashTimer)) this.sink.play('hurt');
      // Shots fired.
      for (let i = 0; i < game.projectiles.length; i++) {
        if (!this.prevProjActive[i] && game.projectiles[i].active) this.sink.play('shoot');
      }
      // Enemies of a room the hero walked away from were sent away, not slain: no death.
      const gaveUp = roomGivenUp(this.prevRoom, game);
      // Enemy contact and wind-up warnings.
      for (let i = 0; i < game.enemies.length; i++) {
        const e = game.enemies[i];
        if (rose(this.prevEnemyFlash[i] ?? 0, e.flashTimer)) this.sink.play('hit');
        if (this.prevEnemyActive[i] && !e.active && !gaveUp) this.sink.play('death');
        // Each stopped bolt counts, even one that only refreshes a running blockTimer.
        if ((e.blocks ?? 0) > (this.prevEnemyBlocks[i] ?? 0) || (e.blockTimer ?? 0) > (this.prevEnemyBlock[i] ?? 0)) {
          this.sink.play('blocked');
        }
        if (e.active && e.phase === 'telegraph' && !this.prevEnemyWindUp[i]) {
          const tune = WIND_UP_TUNES.get(e.type);
          if (tune) this.sink.play(tune);
        }
      }
      if (game.boss) {
        if (game.boss.blockedFlash > this.prevBlockedFlash) this.sink.play('blocked');
        if (rose(this.prevStaggerTimer, game.boss.staggerTimer)) this.sink.play('shieldDown');
        if (this.prevBossPhase === 1 && game.boss.outerPhase === 2) this.sink.play('bossAngry');
      }
    }

    if (fire) this.moments(game);
    if (!this.muted && seedChanged && game.run.depth > this.prevDepth) this.sink.play('stairs');

    this.snapshot(game);
    this.prevSeed = game.seed;
  }

  /** Room events, chests, powers, and the end of a run. */
  private moments(game: AudioView): void {
    if (game.runOver && !this.prevOver) this.sink.play('lose');
    if (game.runWon && !this.prevWon) this.sink.play('win');
    if (this.prevRoom < 0 && game.activeRoom >= 0) this.sink.play(game.activeRoom === game.bossRoom ? 'boss' : 'seal');
    const room = game.rooms[game.activeRoom];
    if (room && game.activeRoom === this.prevRoom && room.wavesCome > this.prevWaves) this.sink.play('ambush');
    if (this.prevRoom >= 0 && game.activeRoom < 0 && game.rooms[this.prevRoom]?.phase === 'cleared') this.sink.play('clear');
    for (let i = 0; i < game.chests.length; i++) {
      if (!this.prevOpened[i] && game.chests[i].opened) this.sink.play('chest');
    }
    if (!this.prevAltarTrade && game.altar?.got) this.sink.play('power');
    for (let i = 0; i < game.pickups.length; i++) {
      // The other half of a chest's choice also goes inactive, but nobody took it.
      const p = game.pickups[i];
      if (this.prevPickup[i] && !p.active && p.collected) this.sink.play(p.kind === 'health' ? 'heal' : 'power');
    }
  }

  /** Copy this frame's observable signals into the prev* snapshot. */
  private snapshot(game: AudioView): void {
    const p = game.player;
    this.prevMeleeAnim = p.meleeAnimTimer;
    this.prevDashTimer = p.dashTimer;
    this.prevHitFlash = p.hitFlashTimer;
    this.prevDodgeFx = p.dodgeFxTimer;
    this.prevBlockedFlash = game.boss?.blockedFlash ?? 0;
    this.prevStaggerTimer = game.boss?.staggerTimer ?? 0;
    this.prevBossPhase = game.boss?.outerPhase ?? 0;
    for (let i = 0; i < game.enemies.length; i++) {
      const e = game.enemies[i];
      this.prevEnemyActive[i] = e.active;
      this.prevEnemyFlash[i] = e.flashTimer;
      this.prevEnemyWindUp[i] = e.active && e.phase === 'telegraph';
      this.prevEnemyBlock[i] = e.blockTimer ?? 0;
      this.prevEnemyBlocks[i] = e.blocks ?? 0;
    }
    for (let i = 0; i < game.projectiles.length; i++) {
      this.prevProjActive[i] = game.projectiles[i].active;
    }
    for (let i = 0; i < game.pickups.length; i++) this.prevPickup[i] = game.pickups[i].active;
    for (let i = 0; i < game.chests.length; i++) this.prevOpened[i] = game.chests[i].opened;
    this.prevAltarTrade = Boolean(game.altar?.got);
    this.prevRoom = game.activeRoom;
    this.prevWaves = game.rooms[game.activeRoom]?.wavesCome ?? 0;
    this.prevDepth = game.run.depth;
    this.prevOver = game.runOver;
    this.prevWon = game.runWon;
  }
}
