import { describe, expect, it } from 'vitest';
import { updateEncounterEntry, updateEncounterResolve } from '../../game/Encounter';
import { createGameState, regenerate, update } from '../../game/GameState';
import { spawnEnemy } from '../../game/Enemy';
import { NO_HEAT } from '../../game/Heat';
import { fireProjectile, updateProjectiles } from '../../game/Projectile';
import { idle, placeInRoom } from '../../game/__tests__/l1-harness';
import { AudioManager, type AudioView } from '../AudioManager';
import type { SfxSink, SfxTrigger } from '../AudioEngine';
import { AUDIO, BOSS, DESCENT, ENEMY_COMMON, ENEMY_TYPES, MAX_FRAME_DT, ROOM_KINDS, SIM_DT } from '../../utils/constants';

/** Records the triggers requested — asserts the DIFF logic, not the sound. */
class MockSink implements SfxSink {
  readonly calls: SfxTrigger[] = [];
  play(t: SfxTrigger): void {
    this.calls.push(t);
  }
}

type PlayerPart = Partial<AudioView['player']>;
const player = (o: PlayerPart = {}): AudioView['player'] => ({
  meleeAnimTimer: 0,
  dashTimer: 0,
  hitFlashTimer: 0,
  dodgeFxTimer: 0,
  ...o,
});
/** Build a one-enemy, one-projectile view (the common case for these tests). */
const view = (o: {
  seed?: number;
  player?: PlayerPart;
  enemyActive?: boolean;
  enemyFlash?: number;
  enemyType?: string;
  enemyPhase?: string;
  enemyBlock?: number;
  enemyBlocks?: number;
  boss?: AudioView['boss'];
  projActive?: boolean;
  power?: boolean;
  health?: boolean;
  tookPower?: boolean;
  tookHealth?: boolean;
  opened?: boolean;
  phase?: string;
  room?: number;
  wavesCome?: number;
  over?: boolean;
  won?: boolean;
  depth?: number;
}): AudioView => ({
  seed: o.seed ?? 1,
  player: player(o.player),
  enemies: [{
    active: o.enemyActive ?? true,
    flashTimer: o.enemyFlash ?? 0,
    type: o.enemyType ?? 'chaser',
    phase: o.enemyPhase ?? 'chase',
    ...(o.enemyBlock === undefined ? {} : { blockTimer: o.enemyBlock }),
    ...(o.enemyBlocks === undefined ? {} : { blocks: o.enemyBlocks }),
  }],
  boss: o.boss ?? null,
  projectiles: [{ active: o.projActive ?? false }],
  pickups: [
    { active: o.power ?? false, collected: o.tookPower ?? false, kind: 'crit' },
    { active: o.health ?? false, collected: o.tookHealth ?? false, kind: 'health' },
  ],
  chests: [{ opened: o.opened ?? false }],
  rooms: [{ phase: o.phase ?? 'idle', wavesCome: o.wavesCome ?? 0 }, { phase: 'idle', wavesCome: 0 }],
  activeRoom: o.room ?? -1,
  bossRoom: 1,
  runOver: o.over ?? false,
  runWon: o.won ?? false,
  run: { depth: o.depth ?? 1 },
});

type V = Parameters<typeof view>[0];
const heard = (a: V, b: V): SfxTrigger[] => {
  const sink = new MockSink();
  const mgr = new AudioManager(sink, view(a));
  mgr.sync(view(b));
  mgr.sync(view(b)); // steady: nothing twice
  return sink.calls;
};

it('ROGUEDESCENT-T32 a trade is heard once', () => {
  const sink = new MockSink();
  const game: AudioView = { ...view({}), altar: { got: null } };
  const mgr = new AudioManager(sink, game);
  mgr.sync(game);
  expect(sink.calls).toEqual([]);

  game.altar!.got = 'burn';
  mgr.sync(game);
  expect(sink.calls).toEqual(['power']);
  mgr.sync(game);
  expect(sink.calls).toEqual(['power']);

  game.seed++;
  game.altar!.got = null;
  mgr.sync(game);
  expect(sink.calls).toEqual(['power']);
  game.altar!.got = 'burn';
  mgr.sync(game);
  expect(sink.calls).toEqual(['power', 'power']);
});

describe('AudioManager — rising-edge detection', () => {
  it('fires each event ONCE on its rising edge, not on steady state', () => {
    const sink = new MockSink();
    const mgr = new AudioManager(sink, view({})); // enemy active, all timers 0

    // enemy hit: flash 0 -> >0 fires once; staying >0 does NOT re-fire.
    mgr.sync(view({ enemyFlash: 0.08 }));
    mgr.sync(view({ enemyFlash: 0.05 }));
    expect(sink.calls.filter((c) => c === 'hit')).toHaveLength(1);

    // swing / dash / dodge / hurt: 0 -> >0 each fire once.
    sink.calls.length = 0;
    mgr.sync(view({ player: { meleeAnimTimer: 0.1 } }));
    mgr.sync(view({ player: { dashTimer: 0.2 } }));
    mgr.sync(view({ player: { dodgeFxTimer: 0.2 } }));
    mgr.sync(view({ player: { hitFlashTimer: 0.1 } }));
    expect(sink.calls).toEqual(['swing', 'dash', 'dodge', 'hurt']);
  });

  it('fires shoot on a projectile going active, and death on active->false', () => {
    const sink = new MockSink();
    const mgr = new AudioManager(sink, view({ enemyActive: true, projActive: false }));
    mgr.sync(view({ projActive: true })); // shot fired
    expect(sink.calls).toContain('shoot');

    sink.calls.length = 0;
    mgr.sync(view({ enemyActive: false, projActive: true })); // enemy died
    expect(sink.calls).toContain('death');
    mgr.sync(view({ enemyActive: false, projActive: true })); // steady — no repeat
    expect(sink.calls.filter((c) => c === 'death')).toHaveLength(1);
  });
});

describe('AudioManager — moments', () => {
  it('each moment plays its own tune, once', () => {
    expect(heard({}, { room: 0 })).toEqual(['seal']);
    expect(heard({}, { room: 1 })).toEqual(['boss']);
    expect(heard({ room: 0 }, { phase: 'cleared' })).toEqual(['clear']);
    expect(heard({ power: true }, { tookPower: true })).toEqual(['power']);
    expect(heard({ health: true }, { tookHealth: true })).toEqual(['heal']);
    expect(heard({}, { opened: true })).toEqual(['chest']);
    expect(heard({}, { over: true })).toEqual(['lose']);
    expect(heard({}, { won: true })).toEqual(['win']);
  });

  it('only what was taken is heard, not the half of a choice that was left', () => {
    expect(heard({ power: true, health: true }, { tookPower: true })).toEqual(['power']);
    expect(heard({ power: true, health: true }, { tookHealth: true })).toEqual(['heal']);
    expect(heard({ power: true }, {})).toEqual([]);
  });

  it('leaving a room that is not cleared is no victory', () => {
    expect(heard({ room: 0 }, {})).toEqual([]);
  });

  it('a new floor plays the stairs and nothing else; a new run plays nothing', () => {
    expect(heard({ power: true, room: 0, phase: 'cleared' }, { seed: 2, depth: 2 })).toEqual(['stairs']);
    expect(heard({ depth: 4, over: true, power: true }, { seed: 2 })).toEqual([]);
  });

  it('ROGUEDESCENT-T34 a new try at the same dungeon starts in silence', () => {
    // Same seed, the run end goes back to false, and the enemies are cleared away.
    expect(heard({ depth: 1, over: true, enemyActive: true }, { over: false, enemyActive: false })).toEqual([]);
    expect(heard({ depth: 1, won: true, enemyActive: true, power: true }, { won: false })).toEqual([]);
    // The frame after it is heard again.
    const game = view({ over: true });
    const sink = new MockSink();
    const mgr = new AudioManager(sink, game);
    mgr.sync(view({ over: false }));
    mgr.sync(view({ over: false, player: { meleeAnimTimer: 1 } }));
    expect(sink.calls).toEqual(['swing']);
  });
});

describe('AudioManager — ambush waves', () => {
  const ambushRoom = { room: 0, phase: 'active', depth: ROOM_KINDS.thirdWaveFromDepth };

  it('ROGUEDESCENT-T25 each wave of an ambush is heard once', () => {
    const game = createGameState();
    game.run.depth = ROOM_KINDS.thirdWaveFromDepth;
    regenerate(game, 777);
    const room = game.rooms.findIndex((enc) => enc.kind === 'ambush');
    const { x, y, w, h } = game.rooms[room].rect;
    game.player.x = (x + w / 2) * game.room.tileSize;
    game.player.y = (y + h / 2) * game.room.tileSize;
    updateEncounterEntry(game);
    expect(game.activeRoom).toBe(room);

    const sink = new MockSink();
    const mgr = new AudioManager(sink, game);
    for (const wave of [1, 2]) {
      for (const enemy of game.enemies.filter((e) => e.active).slice(ROOM_KINDS.waveWhenLeft)) enemy.active = false;
      updateEncounterResolve(game);
      expect(game.rooms[room].wavesCome).toBe(wave);
      mgr.sync(game);
      mgr.sync(game);
      expect(sink.calls.filter((cue) => cue === 'ambush')).toHaveLength(wave);
    }
  });

  it('ROGUEDESCENT-T25 the ambush is heard before it moves', () => {
    const tune = AUDIO.tunes.ambush;
    const lastNote = Math.max(...tune.notes.map(([, start]) => start));
    expect(MAX_FRAME_DT + lastNote + tune.decay + AUDIO.voiceStopPad).toBeLessThan(ROOM_KINDS.waveArrive);
  });

  it('ROGUEDESCENT-T25 coming back to the room is no new ambush', () => {
    const leftRoom = { depth: ambushRoom.depth, wavesCome: 1 };
    expect(heard(leftRoom, { ...ambushRoom, wavesCome: 1 })).toEqual(['seal']);
  });

  it('ROGUEDESCENT-T25 the doors do not give the ambush away', () => {
    expect(heard({ depth: ambushRoom.depth }, ambushRoom)).toEqual(['seal']);
  });

  it('ROGUEDESCENT-T25 no ambush sound while the sound is off', () => {
    const sink = new MockSink();
    const mgr = new AudioManager(sink, view(ambushRoom));
    const firstWave = view({ ...ambushRoom, wavesCome: 1 });

    mgr.setMuted(true);
    mgr.sync(firstWave);
    expect(sink.calls).toEqual([]);

    mgr.setMuted(false);
    mgr.sync(firstWave);
    expect(sink.calls).toEqual([]);
    mgr.sync(view({ ...ambushRoom, wavesCome: 2 }));
    expect(sink.calls).toEqual(['ambush']);
  });

  it('ROGUEDESCENT-T25 a new floor brings no ambush sound', () => {
    expect(heard({ ...ambushRoom, wavesCome: 1 }, { seed: 2, depth: ambushRoom.depth + 1 })).toEqual(['stairs']);
  });
});

describe('AudioManager — enemy wind-up warnings', () => {
  it('ROGUEDESCENT-T18 each heavy attack has its own warning', () => {
    expect(heard({ enemyType: 'boss' }, { enemyType: 'boss', enemyPhase: 'telegraph' })).toEqual(['slamSoon']);
    expect(heard({ enemyType: 'bruiser' }, { enemyType: 'bruiser', enemyPhase: 'telegraph' })).toEqual(['heavySoon']);
    expect(heard({ enemyType: 'ranged' }, { enemyType: 'ranged', enemyPhase: 'telegraph' })).toEqual(['boltSoon']);
  });

  it('ROGUEDESCENT-T18 one wind-up warns once', () => {
    const sink = new MockSink();
    const mgr = new AudioManager(sink, view({ enemyType: 'bruiser', enemyActive: false }));
    const windingUp = view({ enemyType: 'bruiser', enemyPhase: 'telegraph' });

    mgr.sync(view({ enemyType: 'bruiser', enemyPhase: 'telegraph', enemyActive: false }));
    expect(sink.calls).toEqual([]);

    mgr.sync(windingUp);
    mgr.sync(windingUp);
    expect(sink.calls).toEqual(['heavySoon']);

    mgr.sync(view({ enemyType: 'bruiser', enemyPhase: 'strike' }));
    mgr.sync(view({ enemyType: 'bruiser' }));
    mgr.sync(windingUp);
    expect(sink.calls).toEqual(['heavySoon', 'heavySoon']);
  });

  it('ROGUEDESCENT-T18 each warning ends before the strike', () => {
    const bossWindUp = Math.min(ENEMY_TYPES.boss.telegraph, BOSS.summon.telegraph, BOSS.cleave.telegraph)
      * BOSS.phase2.telegraphMult;
    for (const [tune, windUp] of [
      [AUDIO.tunes.slamSoon, bossWindUp],
      [AUDIO.tunes.heavySoon, ENEMY_TYPES.bruiser.telegraph],
      [AUDIO.tunes.boltSoon, ENEMY_TYPES.ranged.telegraph],
    ] as const) {
      const lastNote = Math.max(...tune.notes.map(([, start]) => start));
      // The sim may already have advanced through part of the wind-up when audio syncs.
      expect(MAX_FRAME_DT + lastNote + tune.decay + AUDIO.voiceStopPad).toBeLessThan(windUp);
    }
  });

  it('ROGUEDESCENT-T18 the small enemies wind up without a sound', () => {
    for (const enemyType of ['chaser', 'armored', 'swarmer', 'bossadd']) {
      expect(heard({ enemyType }, { enemyType, enemyPhase: 'telegraph' })).toEqual([]);
    }
  });

  it('ROGUEDESCENT-T18 no warning while the sound is off', () => {
    const sink = new MockSink();
    const mgr = new AudioManager(sink, view({ enemyType: 'ranged' }));
    const windingUp = view({ enemyType: 'ranged', enemyPhase: 'telegraph' });

    mgr.setMuted(true);
    mgr.sync(windingUp);
    expect(sink.calls).toEqual([]);

    mgr.setMuted(false);
    mgr.sync(windingUp);
    expect(sink.calls).toEqual([]);
  });

  it('ROGUEDESCENT-T18 a new floor brings no warning', () => {
    expect(heard({ enemyType: 'boss' }, {
      seed: 2, depth: 2, enemyType: 'boss', enemyPhase: 'telegraph',
    })).toEqual(['stairs']);
  });
});

describe('AudioManager — Shield Wall', () => {
  it('ROGUEDESCENT-T33 a stopped bolt is heard', () => {
    const game = createGameState({ unlocked: new Set(), runStart: null, heat: { ...NO_HEAT, shieldWall: 1 } });
    const { x, y } = game.player;
    expect(spawnEnemy(game.enemies, x + 0.5, y)).toBe(true);
    const gameSink = new MockSink();
    const gameAudio = new AudioManager(gameSink, game);
    fireProjectile(game.projectiles, x, y, 1, 0);
    updateProjectiles(game, SIM_DT);
    gameAudio.sync(game);
    expect(gameSink.calls).toEqual(['blocked']);

    const stopped = { enemyBlock: ENEMY_COMMON.flash };
    // blockTimer going up rings the shield once, and not as a hit.
    expect(heard({ enemyBlock: 0 }, stopped)).toEqual(['blocked']);
    // a view with no blockTimer at all stays silent, and so does a timer that only runs down.
    expect(heard({}, {})).toEqual([]);
    expect(heard(stopped, { enemyBlock: ENEMY_COMMON.flash - SIM_DT })).toEqual([]);
    expect(heard({ enemyBlock: ENEMY_COMMON.flash - SIM_DT }, stopped)).toEqual(['blocked']);
    // a held timer rings once, not every frame.
    const sink = new MockSink();
    const mgr = new AudioManager(sink, view({ enemyBlock: 0 }));
    mgr.sync(view(stopped));
    mgr.sync(view(stopped));
    expect(sink.calls).toEqual(['blocked']);

    // A second bolt of one volley, two ticks later, only REFRESHES the running flash timer
    // (from part-way down, never from zero): it is heard too.
    const first = { enemyBlock: ENEMY_COMMON.flash - 2 * SIM_DT, enemyBlocks: 1 };
    const second = { enemyBlock: ENEMY_COMMON.flash, enemyBlocks: 2 };
    expect(heard({ enemyBlock: 0, enemyBlocks: 0 }, first)).toEqual(['blocked']);
    expect(heard({ enemyBlock: 0 }, { enemyBlock: 0 })).toEqual([]);
    expect(heard(first, second)).toEqual(['blocked']);
    // even when the timer has run lower again by the frame that sees the second bolt.
    expect(heard(first, { enemyBlock: ENEMY_COMMON.flash - 3 * SIM_DT, enemyBlocks: 2 })).toEqual(['blocked']);
    // a steady count with a timer that only runs down is silent.
    expect(heard(first, { ...first, enemyBlock: ENEMY_COMMON.flash - 3 * SIM_DT })).toEqual([]);
  });
});

describe('AudioManager — boss shield', () => {
  const facingBoss = { enemyType: 'boss', boss: { blockedFlash: 0, staggerTimer: 0 } };
  const blocked = { ...facingBoss, boss: { ...facingBoss.boss, blockedFlash: ENEMY_COMMON.flash - SIM_DT } };
  const shieldDown = { ...facingBoss, boss: { ...facingBoss.boss, staggerTimer: BOSS.interrupt.staggerDuration } };

  it('ROGUEDESCENT-T20 a stopped hit rings on the shield', () => {
    expect(heard(facingBoss, blocked)).toEqual(['blocked']);
  });

  it('ROGUEDESCENT-T20 each stopped hit rings once', () => {
    const sink = new MockSink();
    const mgr = new AudioManager(sink, view(facingBoss));
    const firstHit = view(blocked);
    const fading = view({ ...blocked, boss: { ...blocked.boss, blockedFlash: blocked.boss.blockedFlash - 3 * SIM_DT } });

    mgr.sync(firstHit);
    mgr.sync(firstHit);
    mgr.sync(fading);
    expect(sink.calls).toEqual(['blocked']);

    mgr.sync(firstHit);
    mgr.sync(fading);
    expect(sink.calls).toEqual(['blocked', 'blocked']);
  });

  it('ROGUEDESCENT-T20 the shield drops with a sound of its own', () => {
    const windingUp = { ...facingBoss, enemyPhase: 'telegraph' };
    const interrupted = { ...shieldDown, enemyPhase: 'recover', enemyFlash: ENEMY_COMMON.flash - SIM_DT };
    expect(heard(windingUp, interrupted)).toEqual(['hit', 'shieldDown']);
  });

  it('ROGUEDESCENT-T20 a hit that hurts the boss sounds as before', () => {
    expect(heard(facingBoss, { ...facingBoss, enemyFlash: ENEMY_COMMON.flash - SIM_DT })).toEqual(['hit']);
  });

  it('ROGUEDESCENT-T20 no shield sound while the sound is off', () => {
    const sink = new MockSink();
    const mgr = new AudioManager(sink, view(facingBoss));

    mgr.setMuted(true);
    mgr.sync(view(blocked));
    mgr.sync(view(shieldDown));
    expect(sink.calls).toEqual([]);

    mgr.setMuted(false);
    mgr.sync(view(shieldDown));
    expect(sink.calls).toEqual([]);
  });

  it('ROGUEDESCENT-T20 a new floor brings no shield sound', () => {
    expect(heard(shieldDown, { seed: 2, depth: 2, enemyActive: false })).toEqual(['stairs']);
  });
});

describe('AudioManager — boss phase change', () => {
  const firstHalf = { enemyType: 'boss', boss: { blockedFlash: 0, staggerTimer: 0, outerPhase: 1 } };
  const secondHalf = { ...firstHalf, boss: { ...firstHalf.boss, outerPhase: 2 } };

  function fightOn(depth: number) {
    const game = createGameState();
    const sink = new MockSink();
    const mgr = new AudioManager(sink, game);
    const step = () => {
      update(game, idle(), SIM_DT);
      mgr.sync(game);
    };
    for (let floor = 1; floor < depth; floor++) {
      // Skip earlier fights and take the real stairs to the floor under test.
      game.bossDefeated = true;
      game.stairs.x = game.player.x;
      game.stairs.y = game.player.y;
      game.stairs.held = DESCENT.holdSec;
      step();
    }
    expect(game.run.depth).toBe(depth);
    placeInRoom(game, game.bossRoom);
    step();
    const boss = game.boss;
    if (!boss) throw new Error(`Boss did not spawn on floor ${depth}`);
    return { boss, enemy: game.enemies[boss.slot], sink, step };
  }

  it('ROGUEDESCENT-T60 the second half of a boss is heard once', () => {
    const { boss, enemy, sink, step } = fightOn(3);
    expect(boss.outerPhase).toBe(1);
    expect(sink.calls).toContain('boss');
    expect(sink.calls).not.toContain('bossAngry');

    enemy.health = boss.maxHealth / 2;
    for (let frame = 0; frame < 2 / SIM_DT; frame++) step();
    expect(boss.outerPhase).toBe(2);
    expect(sink.calls.filter((cue) => cue === 'bossAngry')).toEqual(['bossAngry']);

    expect(heard({}, secondHalf)).toEqual([]);
  });

  it('ROGUEDESCENT-T60 the roar leaves the warning its place', () => {
    const { bossAngry, boss, slamSoon } = AUDIO.tunes;
    const roarPitches = bossAngry.notes.map(([semi]) => bossAngry.freq * 2 ** (semi / 12));
    expect(Math.max(...roarPitches)).toBeLessThan(slamSoon.freq);
    expect(bossAngry.gain).toBeGreaterThan(0);
    expect(bossAngry.gain).toBeLessThanOrEqual(boss.gain);
    expect(roarPitches.at(-1)).toBeGreaterThan(Math.max(...roarPitches.slice(0, -1)));
  });

  it('ROGUEDESCENT-T60 a wind-up at the half keeps its warning', () => {
    expect(heard(firstHalf, { ...secondHalf, enemyPhase: 'telegraph' })).toEqual(['slamSoon', 'bossAngry']);
  });

  it('ROGUEDESCENT-T60 the early bosses never roar', () => {
    for (const depth of [1, 2]) {
      const { boss, enemy, sink, step } = fightOn(depth);
      enemy.health = 1;
      for (let frame = 0; frame < 2 / SIM_DT; frame++) step();
      expect(boss.outerPhase).toBe(1);
      expect(sink.calls).toContain('boss');
      expect(sink.calls).not.toContain('bossAngry');
    }
  });

  it('ROGUEDESCENT-T60 no roar while the sound is off', () => {
    const sink = new MockSink();
    const mgr = new AudioManager(sink, view(firstHalf));
    const angry = view(secondHalf);

    mgr.setMuted(true);
    mgr.sync(angry);
    expect(sink.calls).toEqual([]);

    mgr.setMuted(false);
    mgr.sync(angry);
    expect(sink.calls).toEqual([]);
  });
});

describe('AudioManager — FLOOR-RESET GUARD (the key regression)', () => {
  it('suppresses hit/death/hurt on the seed-change frame, and the NEXT frame fires no phantom', () => {
    const sink = new MockSink();
    const mgr = new AudioManager(sink, view({ enemyActive: true, enemyFlash: 0 }));

    // Floor reset: seed changes AND loadFloor deactivates the enemy + a flash edge.
    mgr.sync(view({ seed: 2, enemyActive: false, enemyFlash: 0.08 }));
    expect(sink.calls).toEqual([]); // NO death/hit burst on the reset frame

    // Next frame, same (new) seed, enemy still inactive -> prev was refreshed, so
    // NO phantom one-frame-late death.
    mgr.sync(view({ seed: 2, enemyActive: false, enemyFlash: 0 }));
    expect(sink.calls).toEqual([]);

    // ...and normal detection is RESTORED after the reset: a fresh enemy that
    // spawns then takes a hit fires normally.
    mgr.sync(view({ seed: 2, enemyActive: true, enemyFlash: 0 })); // spawn (no contact edge)
    mgr.sync(view({ seed: 2, enemyActive: true, enemyFlash: 0.08 })); // real hit
    expect(sink.calls).toEqual(['hit']);
  });
});

describe('AudioManager — mute', () => {
  it('stops all triggers while muted, and resumes after unmute', () => {
    const sink = new MockSink();
    const mgr = new AudioManager(sink, view({ enemyActive: true, enemyFlash: 0 }));

    mgr.setMuted(true);
    mgr.sync(view({ enemyFlash: 0.08 })); // would be a hit
    expect(sink.calls).toEqual([]);

    // Unmute, then a fresh rising edge fires again (prev was kept up to date
    // while muted, so we need a genuine 0->>0 edge).
    mgr.setMuted(false);
    mgr.sync(view({ enemyFlash: 0 })); // reset the flash baseline (no edge)
    mgr.sync(view({ enemyFlash: 0.08 })); // real edge
    expect(sink.calls).toEqual(['hit']);
  });
});

describe('AudioManager — a fight given up', () => {
  it('ROGUEDESCENT-T72 leaving a fight sounds like no death', () => {
    // The room is active, then idle again with its enemy gone: sent away, not slain.
    expect(heard({ room: 0, phase: 'active', enemyActive: true }, { phase: 'idle', enemyActive: false })).toEqual([]);
    // The other sounds of that frame stay.
    expect(
      heard(
        { room: 0, phase: 'active', enemyActive: true },
        { phase: 'idle', enemyActive: false, player: { meleeAnimTimer: 1 } },
      ),
    ).toEqual(['swing']);
  });

  it('ROGUEDESCENT-T72 a slain enemy is still heard', () => {
    // A fight that goes on: the enemy dies, the room stays active.
    expect(heard({ room: 0, phase: 'active', enemyActive: true }, { room: 0, phase: 'active', enemyActive: false })).toEqual(['death']);
    // The last enemy of a room: the room is cleared in the same frame.
    expect(heard({ room: 0, phase: 'active', enemyActive: true }, { phase: 'cleared', enemyActive: false })).toEqual(['death', 'clear']);
  });
});
