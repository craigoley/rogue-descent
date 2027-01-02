/**
 * Entry point + the fixed-timestep game loop with render interpolation.
 *
 *   gather input -> step sim in fixed SIM_DT slices -> render(interpolated)
 *
 * Real frame time is accumulated and the sim is advanced in whole SIM_DT steps;
 * the leftover remainder becomes `alpha` (0..1), and the renderers lerp each
 * entity between its previous and current sim-step position by that alpha. So
 * the simulation stays deterministic and frame-rate independent while motion
 * looks smooth at 60 or 120 Hz. The player moves because GameState.update
 * mutates PlayerState — never because input is wired straight into this loop.
 */

import './style.css';
import { createGameState, endRun, regenerate, resumeRun, startNewRun, update, type RunConfig } from './game/GameState';
import { generateDungeon, isConnected } from './game/Dungeon';
import { dayOf, startDayRun } from './game/DayRun';
import { playerRoomIndex } from './game/Encounter';
import { Controls } from './input/Controls';
import { nextRow, onChoiceKey, onPress } from './input/menuKeys';
import { SceneManager } from './rendering/SceneManager';
import { DungeonRenderer } from './rendering/DungeonRenderer';
import { EntityRenderer } from './rendering/EntityRenderer';
import { DashRing } from './rendering/DashRing';
import { HealthMarks } from './rendering/HealthMarks';
import { EdgeMarks } from './rendering/EdgeMarks';
import { HUD, isDebugEnabled } from './rendering/HUD';
import { canEndRun, EndRunRow } from './rendering/EndRunRow';
import { RunSummary } from './rendering/RunSummary';
import { UnlocksOverlay } from './rendering/UnlocksOverlay';
import { RunStartCard } from './rendering/RunStartCard';
import { GoOnCard } from './rendering/GoOnCard';
import { HeatCard } from './rendering/HeatCard';
import { NO_HEAT, normalizeHeat, type HeatConfig } from './game/Heat';
import { leanableKinds } from './game/Pickup';
import { AudioEngine } from './audio/AudioEngine';
import { AudioManager } from './audio/AudioManager';
import { loadSettings, saveSettings, type Settings } from './state/Settings';
import { loadMeta, saveMeta, shouldOfferLean, shouldOfferHeat } from './state/Meta';
import { bankKeptRun, createRunKeeper } from './state/KeptRun';
import { createFloorKeeper, forgetKeptFloor, readKeptFloor } from './state/KeptFloor';
import { DASH, MAX_FRAME_DT, SHAKE, SIM_DT, TUNING } from './utils/constants';
import { dropPresses, simTime, whenPlayerLeaves } from './utils/pause';
import { PerfMeter, type FrameStats } from './utils/perfMeter';
import { watchPicture } from './utils/pictureWatch';
import { runSeeds } from './utils/runSeed';
import { orStartupNotice } from './utils/startupNotice';
import { keepOfflineCopy } from './utils/offlineCopy';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('#app container not found');

// --- State (pure) ---------------------------------------------------------
// META: read the unlock set from localStorage (app layer) → build the run CONFIG that
// feeds the pure sim. Re-read per run-start so a just-earned unlock applies next run.
// loadMeta() degrades to base (nothing unlocked) on absent/corrupt storage.
// META L2: `lean` is the run-start choice (config.runStart) — null = No Lean (today).
const runConfig = (lean: string | null = null, heat: HeatConfig = NO_HEAT): RunConfig => ({
  unlocked: new Set(loadMeta().unlocked),
  runStart: lean,
  heat: normalizeHeat(heat), // L3: defensively clamp the chosen ranks
});
bankKeptRun();
const game = createGameState(runConfig());
const runKeeper = createRunKeeper();
const floorKeeper = createFloorKeeper();
const freshRunSeed = runSeeds(() => Date.now());

// E2E / screenshot SEAM (entry-layer only — src/game/ stays pure). Deterministic
// boot scenes from URL params so Playwright (L2) can baseline stable frames:
//   ?seed=<n>     regenerate floor 1 from that seed (the sim already takes a seed;
//                 we just pass the URL one — same as startNewRun does on restart).
//   ?scene=boss   position the player on the boss room's body floor so the first
//                 sim step activates it + spawns the boss (a stable boss baseline).
//   ?still=1      freeze on the first painted frame (halt the rAF loop) so an
//                 always-animating WebGL canvas yields a deterministic screenshot.
// Reads/writes only `game` at boot (the orchestration layer already owns seed +
// restart setup); no renderer mutates state in the loop.
const bootParams = new URLSearchParams(window.location.search);
const seedParam = bootParams.get('seed');
const hasValidSeedParam = seedParam !== null && /^\d+$/.test(seedParam);
if (hasValidSeedParam) startNewRun(game, Number(seedParam) >>> 0, runConfig());
// E2E seam boots (deterministic baselines) bypass the run-start lean card; real-play
// boots route through beginRun() below (the card shows only once something's unlocked).
const isE2EBoot = hasValidSeedParam || bootParams.get('scene') === 'boss' || bootParams.get('still') === '1';
if (!isE2EBoot) startNewRun(game, freshRunSeed(), runConfig());
if (bootParams.get('scene') === 'boss') {
  const rect = game.rooms[game.bossRoom]?.rect;
  if (rect) {
    const room = game.room;
    let placed = false;
    for (let ty = rect.y; ty < rect.y + rect.h && !placed; ty++) {
      for (let tx = rect.x; tx < rect.x + rect.w && !placed; tx++) {
        if (room.corridor?.[ty * room.tilesX + tx]) continue; // body floor, not a corridor strip
        game.player.x = (tx + 0.5) * room.tileSize;
        game.player.y = (ty + 0.5) * room.tileSize;
        placed = true;
      }
    }
  }
}
const stillMode = bootParams.get('still') === '1';
let firstFramePainted = false;
// Debug-only frame counter for the VALIDATION SEAM (below): advances once per rendered
// frame so the live-validation sweep can confirm the loop is still drawing. Only touched
// under ?debug=1 (see the increment in frame() + the window.__validation hook).
let validationFrame = 0;

const settings: Settings = loadSettings();

// --- Adapters & rendering (impure; read state) ----------------------------
const controls = new Controls(app);
const scene = orStartupNotice(app, () => new SceneManager(app));
const pictureLost = watchPicture(app);
const dungeon = new DungeonRenderer(scene.scene);
scene.setTheme(dungeon.build(game));
const entities = new EntityRenderer(scene.scene);
const dashRing = new DashRing(scene.scene);
const healthMarks = new HealthMarks(scene.scene);
const edgeMarks = new EdgeMarks(app);
const hud = new HUD(app, loadMeta().hasWon); // W=8 climax — surface the won-badge if ever won

// META L2 — run-start LEAN ritual. Shown before a run begins ONCE the player has
// unlocked something (shouldOfferLean); a fresh save skips it → today exactly. The last
// pick (meta.runStart) is pre-selected. The chosen lean flows in as config.runStart.
const runStartCard = new RunStartCard(app);
// META L3 — HEAT ritual. Offered AFTER the lean (shouldOfferHeat = first win reached);
// the chosen ranks flow in as config.heat. Suppressed until the win-depth → before that,
// the pre-run flow is exactly L2 (lean only).
const heatCard = new HeatCard(app);
const goOnCard = new GoOnCard(app);
const choiceOverlays = app.querySelectorAll('.run-start-overlay');
const openChoice = (): Element | null => {
  for (let i = 0; i < choiceOverlays.length; i++) {
    const card = choiceOverlays[i];
    if (card.classList.contains('is-visible')) return card;
  }
  return null;
};
// The dungeon of the day: same seed for everyone, base config (no unlock, lean or Heat), so it
// skips the lean card and the Heat card. A try at the same dungeon keeps game.seed, so the
// loop would not rebuild the floor or frame the camera: builtSeed = -1 forces both.
const beginDay = (): void => {
  dropPresses(controls.intent);
  startDayRun(game, dayOf(new Date()));
  builtSeed = -1;
};
const beginRun = (seed: number): void => {
  const start = (lean: string | null, heat: HeatConfig = NO_HEAT): void => {
    // A press and the restart can arrive between the same two frames.
    dropPresses(controls.intent);
    startNewRun(game, seed, runConfig(lean, heat));
  };
  // Resolve the lean (card or null), THEN the heat (card or NO_HEAT), then start.
  const afterLean = (lean: string | null): void => {
    const meta = loadMeta();
    if (shouldOfferHeat(meta)) {
      heatCard.offer(meta.heat, (heat) => {
        const m = loadMeta();
        m.heat = normalizeHeat(heat); // persist the chosen ranks as next run's default
        saveMeta(m);
        start(lean, heat);
      }, loadMeta().bestHeatWon);
    } else {
      start(lean);
    }
  };
  const meta = loadMeta();
  if (shouldOfferLean(meta)) {
    runStartCard.offer(
      leanableKinds(new Set(meta.unlocked)),
      meta.runStart,
      (lean) => {
        const m = loadMeta();
        m.runStart = lean; // persist the choice as next run's default
        saveMeta(m);
        afterLean(lean);
      },
      () => beginDay(),
    );
  } else {
    afterLean(null);
  }
};

// Run-over overlay: one-tap/-click/-key RESTART starts a FRESH run — via beginRun so the
// lean card is offered again. The loop's seed-change rebuild (below) picks up the floor.
const summary = new RunSummary(app, () => beginRun(freshRunSeed()), beginDay);

let builtSeed = game.seed; // last floor the DungeonRenderer was built for
// E2E seam boots keep their fixed setup.
if (!isE2EBoot) {
  const kept = readKeptFloor(dayOf(new Date()));
  if (kept) {
    goOnCard.offer(kept, () => {
      dropPresses(controls.intent);
      resumeRun(game, kept);
      builtSeed = -1;
    }, () => {
      forgetKeptFloor();
      beginRun(game.seed);
    });
  } else {
    beginRun(game.seed);
  }
}

// Start the camera framed on the player's spawn — no slide-in on frame 1.
scene.snapFocus(game.spawn.x, game.spawn.y);

// Funnel telemetry: log floor stats on generation (room count + connectivity).
function logFloor(seed: number): void {
  const f = generateDungeon(seed);
  console.info(`[dungeon] seed=${seed} rooms=${f.rooms.length} connected=${isConnected(f)}`);
}
logFloor(game.seed);

// ?debug=1: press G to regenerate the floor with the next seed (cycle floors).
// The loop's seed-change rebuild handles dungeon.build + snapFocus + logFloor.
if (isDebugEnabled()) {
  window.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'g') return;
    regenerate(game, game.seed + 1);
  });
}

// Audio context is created now but only resumed after a user gesture.
const audio = new AudioEngine();
audio.init();
// Combat-core SFX: a sibling to EntityRenderer — diffs game state each frame and
// plays a sound on an observable state change (hit/death/shoot/etc.). Reads
// state, writes only sound; never mutates the sim.
const audioMgr = new AudioManager(audio, game);
// Apply the persisted mute setting at startup (was previously discarded).
audio.setMuted(settings.muted);
audioMgr.setMuted(settings.muted);
audio.setMusic(settings.music);
const unlockAudio = (): void => {
  void audio.resume().catch((err) => {
    console.warn('Audio resume failed:', err);
  });
  window.removeEventListener('pointerdown', unlockAudio);
  window.removeEventListener('keydown', unlockAudio, true);
};
window.addEventListener('pointerdown', unlockAudio);
window.addEventListener('keydown', unlockAudio, { capture: true });

// Capture before the run summary and gameplay can handle the same key.
window.addEventListener('keydown', (e) => {
  const card = openChoice();
  if (!card) return;
  const buttons = Array.from(card.querySelectorAll('button'));
  const focused = buttons.findIndex((button) => button === document.activeElement);
  const preferred = buttons.findIndex((button) => button.matches('.run-start-row.is-selected, .heat-confirm'));
  onChoiceKey(e, buttons, focused, preferred);
}, { capture: true });

// Menus pause the fight while the scene keeps drawing.
hud.setReduceMotion(settings.reduceMotion); // apply the persisted setting at startup
entities.setReduceMotion(settings.reduceMotion); // ...and to the chest idle motion
dungeon.setReduceMotion(settings.reduceMotion); // ...and to the drifting specks

const settingsBtn = document.createElement('button');
settingsBtn.className = 'hud-settings-btn';
settingsBtn.textContent = '⚙';
settingsBtn.setAttribute('aria-label', 'Settings');
app.appendChild(settingsBtn);

const settingsPanel = document.createElement('div');
settingsPanel.className = 'hud-settings-panel';
app.appendChild(settingsPanel);

const heading = document.createElement('div');
heading.className = 'hud-settings-heading';
heading.textContent = 'SETTINGS';
settingsPanel.appendChild(heading);

// Sound row (clear "Sound: On/Off" — sound ON = not muted). M key shares the toggle.
const soundRow = document.createElement('button');
soundRow.className = 'hud-settings-row';
settingsPanel.appendChild(soundRow);
const refreshSound = (): void => {
  soundRow.textContent = `Sound: ${settings.muted ? 'Off' : 'On'}`;
  soundRow.classList.toggle('is-off', settings.muted);
};
const toggleMute = (): void => {
  settings.muted = !settings.muted;
  audio.setMuted(settings.muted);
  audioMgr.setMuted(settings.muted);
  saveSettings(settings);
  refreshSound();
};
refreshSound();
onPress(soundRow, toggleMute);

// Music row: the score on its own, so a player can keep the sound effects.
const musicRow = document.createElement('button');
musicRow.className = 'hud-settings-row';
settingsPanel.appendChild(musicRow);
const refreshMusic = (): void => {
  musicRow.textContent = `Music: ${settings.music ? 'On' : 'Off'}`;
  musicRow.classList.toggle('is-off', !settings.music);
};
refreshMusic();
onPress(musicRow, () => {
  settings.music = !settings.music;
  audio.setMusic(settings.music);
  saveSettings(settings);
  refreshMusic();
});

// Reduce-motion row (clear "Reduce Motion: On/Off"). ON => zero camera shake (render
// loop below) + softened damage vignette (kept as combat info). Behaviour unchanged.
const motionRow = document.createElement('button');
motionRow.className = 'hud-settings-row';
settingsPanel.appendChild(motionRow);
const refreshMotion = (): void => {
  motionRow.textContent = `Reduce Motion: ${settings.reduceMotion ? 'On' : 'Off'}`;
  motionRow.classList.toggle('is-off', !settings.reduceMotion);
};
refreshMotion();
onPress(motionRow, () => {
  settings.reduceMotion = !settings.reduceMotion;
  hud.setReduceMotion(settings.reduceMotion);
  entities.setReduceMotion(settings.reduceMotion);
  dungeon.setReduceMotion(settings.reduceMotion);
  saveSettings(settings);
  refreshMotion();
});

// Unlocks row (meta PR3): opens the read-only UNLOCKS overlay (what's unlocked + each
// locked item's milestone + live progress). Closes the settings panel first so the two
// don't stack. Purely informational — the overlay mutates nothing.
const unlocksOverlay = new UnlocksOverlay(app);
const unlocksRow = document.createElement('button');
unlocksRow.className = 'hud-settings-row';
unlocksRow.textContent = 'Unlocks…';
settingsPanel.appendChild(unlocksRow);
onPress(unlocksRow, () => {
  closeSettings();
  unlocksOverlay.show();
});
// End this run: only once there is something to leave behind. It asks twice, then the end screen follows.
const endRunRow = new EndRunRow(settingsPanel, () => {
  closeSettings();
  endRun(game);
});
const settingsRows = [soundRow, musicRow, motionRow, unlocksRow, endRunRow.button];

// Gear toggles the panel open/closed.
settingsBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (settingsPanel.classList.contains('is-open')) closeSettings();
  else openSettings();
});

const openSettings = (): void => {
  settingsPanel.classList.add('is-open');
  settingsBtn.classList.add('is-open');
  endRunRow.show(canEndRun(game));
  controls.holdHint(true);
};
const pauseRun = (): void => {
  if (settingsPanel.classList.contains('is-open') || unlocksOverlay.isOpen()) return;
  if (game.runOver || game.runWon || openChoice()) return;
  openSettings();
};
whenPlayerLeaves(pauseRun);

const settingsOutsidePresses = new Set<number>();
const closeSettings = (): void => {
  dropPresses(controls.intent);
  settingsOutsidePresses.clear();
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && settingsPanel.contains(focused)) focused.blur();
  settingsPanel.classList.remove('is-open');
  settingsBtn.classList.remove('is-open');
  controls.holdHint(false);
};
window.addEventListener('keydown', (e) => {
  // Controls has already handled this key. Clear presses even between frames in Unlocks.
  if (unlocksOverlay.isOpen()) dropPresses(controls.intent);
  const settingsOpen = settingsPanel.classList.contains('is-open');
  if (settingsOpen) {
    const shown = settingsRows.filter((row) => row.style.display !== 'none');
    const current = shown.findIndex((row) => row === document.activeElement);
    const next = nextRow(current, e.key, shown.length);
    if (next !== null) {
      e.preventDefault();
      shown[next].focus();
      return;
    }
  }
  if (e.key !== 'Escape' || e.repeat) return;
  if (settingsOpen) {
    closeSettings();
    return;
  }
  // Unlocks handles Escape first, so this also takes the player back to Settings.
  if (game.runOver || game.runWon || openChoice()) return;
  openSettings();
  soundRow.focus();
});
// Wait for the outside press to finish so its dash or melee is dropped while paused.
window.addEventListener('pointerdown', (e) => {
  if (!settingsPanel.classList.contains('is-open')) return;
  const t = e.target as Node;
  if (settingsPanel.contains(t) || settingsBtn.contains(t)) return;
  settingsOutsidePresses.add(e.pointerId);
});
window.addEventListener('pointerup', (e) => {
  if (settingsOutsidePresses.delete(e.pointerId)) closeSettings();
});
window.addEventListener('pointercancel', (e) => {
  settingsOutsidePresses.delete(e.pointerId);
});

// M key keeps the quick mute shortcut (desktop), routed through the same toggle.
window.addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() !== 'm') return;
  toggleMute();
});

// Phase 5 funnel telemetry (?debug only): log room lifecycle + drop transitions.
const debug = isDebugEnabled();
const prevPhase: string[] = [];
let prevSpawned = 0;
let prevCollected = 0;
function logEncounters(): void {
  for (let i = 0; i < game.rooms.length; i++) {
    const ph = game.rooms[i].phase;
    if (prevPhase[i] !== ph) {
      const tag = ph === 'active' ? ' (doors LOCKED)' : ph === 'cleared' ? ' (doors unlocked)' : '';
      console.info(`[encounter] room ${i} -> ${ph}${tag}`);
      prevPhase[i] = ph;
    }
  }
  let spawned = 0;
  let collected = 0;
  for (const r of game.rooms) {
    spawned += r.dropsSpawned;
    collected += r.dropsCollected;
  }
  if (spawned !== prevSpawned) {
    console.info(`[drop] spawned total ${spawned}`);
    prevSpawned = spawned;
  }
  if (collected !== prevCollected) {
    console.info(`[drop] collected total ${collected}`);
    prevCollected = collected;
  }
}

// Per-sim-step PLAYER POSITION TRACE (?debug only) — diagnoses the "teleport".
// It distinguishes a CONTINUOUS shove (mechanism (c): a corridor carved through a
// room rect flips playerRoomIndex mid-corridor → wrong-room activation → door-lock
// pushes the player out via the normal resolveX/Y, so Δ stays bounded) from a
// single-step JUMP (Δ ≫ the max legit per-tick move = a position write we missed).
// SMOKING GUN for (c): playerRoomIndex CHANGES while Δ stays continuous (no ⚠JUMP).
// Read-only on game state; logged ON the sim step so Δ is per-tick. Zero effect
// when ?debug is off.
const DASH_SPEED = TUNING.dashDist / DASH.duration;
// Max legit per-tick move includes DASH (faster than maxSpeed), so a dash doesn't
// false-flag; a real room-jump (rooms are >= 6 tiles apart) is far beyond 2x this.
const TRACE_STEP_MAX = Math.max(TUNING.maxSpeed, DASH_SPEED) * SIM_DT;
const TRACE_JUMP = TRACE_STEP_MAX * 2;
let traceX = game.player.x;
let traceY = game.player.y;
let tracePrevRoom = -2; // sentinel: forces the first line
function tracePlayer(): void {
  const p = game.player;
  const dx = p.x - traceX;
  const dy = p.y - traceY;
  const d = Math.hypot(dx, dy);
  traceX = p.x;
  traceY = p.y;
  const room = playerRoomIndex(game);
  const roomChanged = room !== tracePrevRoom;
  // Log only on movement or a room-identity change (skip idle to avoid spam).
  if (d < 1e-4 && !roomChanged) return;
  tracePrevRoom = room;
  const flag = d > TRACE_JUMP ? '⚠JUMP ' : '';
  console.info(
    `${flag}[pos] (${p.x.toFixed(3)},${p.y.toFixed(3)}) Δ${d.toFixed(3)}` +
      `${roomChanged ? ' ROOM→' : ' room '}${room} active ${game.activeRoom}` +
      ` seed ${game.seed} depth ${game.run.depth}  (maxΔ≈${TRACE_STEP_MAX.toFixed(3)})`,
  );
}

// --- Loop -----------------------------------------------------------------
let lastMs = performance.now();
let accumulator = 0;
let fps = 0;
// Debug-only frame-time distribution meter (min/avg/1%-low). Built only under
// ?debug so normal play pays nothing; the readout that consumes it is itself
// debug-gated. null in normal play.
const perf = debug ? new PerfMeter() : null;

function frame(nowMs: number): void {
  let dt = (nowMs - lastMs) / 1000;
  lastMs = nowMs;
  dt = Math.min(dt, MAX_FRAME_DT);
  // Smoothed FPS for the debug overlay (no per-frame allocation).
  fps = fps === 0 ? 1 / dt : fps * 0.9 + (1 / dt) * 0.1;
  // Feed the distribution meter the (clamped) frame-time in ms. push() is O(1);
  // the percentile is computed lazily inside sample() on an interval, not here.
  let perfStats: FrameStats | null = null;
  if (perf) {
    perf.push(dt * 1000);
    perfStats = perf.sample(nowMs);
  }

  // Desktop mouse-aim: aim from the player's screen position toward the cursor.
  // (On touch there's no mouse, so the aim stick's value is left untouched.)
  if (controls.hasMouse) {
    const sp = scene.worldToScreenPx(game.player.x, game.player.y);
    const ax = controls.mouseX - sp.x;
    const ay = controls.mouseY - sp.y;
    const len = Math.hypot(ax, ay);
    if (len > 0.0001) {
      controls.intent.aimX = ax / len;
      controls.intent.aimY = ay / len;
    }
  }

  // Phase 6.6 touch auto-fire: tick the aim-engaged fire-persistence window with
  // the real frame dt (touch only; desktop fire is event-driven and untouched).
  controls.tickFire(dt);

  // Step the sim in fixed slices; count steps for the debug readout.
  const menuOpen = settingsPanel.classList.contains('is-open') || unlocksOverlay.isOpen() || openChoice() !== null;
  accumulator += simTime(dt, menuOpen || pictureLost());
  if (menuOpen || pictureLost() || game.runOver || game.runWon) dropPresses(controls.intent);
  let steps = 0;
  while (accumulator >= SIM_DT) {
    update(game, controls.intent, SIM_DT);
    if (debug) tracePlayer(); // per-tick position trace (teleport diagnosis)
    accumulator -= SIM_DT;
    steps++;
  }
  const alpha = accumulator / SIM_DT;

  // Floor changed (descent OR a fresh-run restart, both via loadFloor's new seed)
  // -> rebuild the 3D floor + re-frame the camera. Single rebuild authority for
  // every floor transition (also closes the 8a gap where descent didn't rebuild).
  if (game.seed !== builtSeed) {
    scene.setTheme(dungeon.build(game));
    scene.snapFocus(game.spawn.x, game.spawn.y);
    logFloor(game.seed);
    builtSeed = game.seed;
  }

  // Render the interpolated state. Renderers read prev+current; never mutate.
  const shake =
    menuOpen || settings.reduceMotion || game.shakeTimer <= 0
      ? 0
      : (game.shakeTimer / SHAKE.duration) * TUNING.shake;
  scene.setShake(shake);
  dungeon.sync(game, alpha, dt);
  entities.sync(game, alpha, controls.intent);
  dashRing.sync(game, alpha, dt);
  healthMarks.sync(game, alpha);
  audioMgr.sync(game); // diff state -> play combat SFX (side-effect only)
  audio.syncMusic(game);
  scene.updateFollow(game, alpha, dt);
  // Bloom auto-downgrade watchdog (keys off the always-on smoothed fps EMA) — runs
  // before render so a quality drop applies this frame.
  scene.tickBloom(fps, dt);
  if (!pictureLost()) scene.render();
  edgeMarks.sync(game, alpha, scene);
  hud.update(game, fps, steps, alpha, controls.intent, scene, controls, perfStats);
  summary.update(game);
  runKeeper.sync(game);
  floorKeeper.sync(game);
  if (debug) {
    logEncounters();
    if (!pictureLost()) validationFrame++; // advances the still-rendering canary the validation seam reads
  }

  // E2E readiness: flag the first painted frame so Playwright can wait on a
  // deterministic state instead of a sleep. In ?still mode, halt here (one frame
  // painted) so the WebGL canvas is frozen for a stable screenshot baseline.
  if (!firstFramePainted && !pictureLost()) {
    firstFramePainted = true;
    document.body.dataset.ready = '1';
    if (stillMode) return; // freeze on frame 1 — do not schedule the next frame
  }

  requestAnimationFrame(frame);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    runKeeper.save(game);
    floorKeeper.save(game);
  }
});
requestAnimationFrame(frame);
if (import.meta.env.PROD) {
  window.addEventListener('load', () => { void keepOfflineCopy(); }, { once: true });
}

// VALIDATION SEAM (debug-only, READ-ONLY). Exposes a structured live-state snapshot for the
// live-validation sweep (a separate Playwright PR) to read + assert on — player/enemy NaN, pool
// active-counts (leak canary), runOver, depth/room (progress), and the frame counter (advancing =
// the loop is still drawing). It READS `game` and mutates NOTHING — the pure sim doesn't know it
// exists, so src/game/ is untouched. Attached ONLY under ?debug=1, so normal play pays nothing
// (no attachment, no per-frame work). DEFENSIVE: every read is guarded + wrapped so the hook can
// never THROW mid-transition (e.g. a floor swap) and become a false "game error" the sweep would
// misread — the harness-vs-game principle applies to the hook itself.
if (debug) {
  const finite = (n: number): boolean => Number.isFinite(n);
  const activeCount = (pool: ReadonlyArray<{ active: boolean } | null | undefined> | undefined): number =>
    Array.isArray(pool) ? pool.reduce((n, e) => n + (e && e.active ? 1 : 0), 0) : -1;
  (window as Window & { __validation?: () => unknown }).__validation = () => {
    try {
      const p = game.player;
      const enemies = game.enemies;
      const anyEnemyNaN = Array.isArray(enemies)
        ? enemies.some((e) => e && e.active && (!finite(e.x) || !finite(e.y)))
        : false;
      return {
        frame: validationFrame,
        seed: game.seed,
        depth: game.run ? game.run.depth : -1,
        activeRoom: game.activeRoom,
        runOver: game.runOver,
        player: { x: p ? p.x : NaN, y: p ? p.y : NaN, health: p ? p.health : NaN },
        counts: {
          enemies: activeCount(enemies),
          projectiles: activeCount(game.projectiles),
          enemyProjectiles: activeCount(game.enemyProjectiles),
          particles: activeCount(game.particles),
          pickups: activeCount(game.pickups),
        },
        // What the play script (e2e/play/) needs to find its way. The canvas can't be read, so this
        // names what a player sees on it.
        playerOnScreen: { ...scene.worldToScreenPx(p.x, p.y) },
        enemies: enemies.filter((e) => e.active).map(({ type, phase, x, y, health }) => ({ type, phase, x, y, health })),
        shots: game.enemyProjectiles.filter((s) => s.active).map(({ x, y, vx, vy }) => ({ x, y, vx, vy })),
        pickups: game.pickups.filter((d) => d.active).map(({ x, y, kind }) => ({ x, y, kind })),
        chests: game.chests.filter((c) => c.active && !c.opened).map(({ x, y }) => ({ x, y })),
        rooms: game.rooms.map((r) => r.phase),
        stairs: game.stairs.active ? { x: game.stairs.x, y: game.stairs.y } : null,
        boss: game.boss && { weakSide: game.boss.vulnerableAngle, shieldDown: game.boss.staggerTimer > 0 },
        kills: game.run.kills,
        won: game.runWon,
        anyNaN: !p || !finite(p.x) || !finite(p.y) || anyEnemyNaN,
      };
    } catch (err) {
      // The hook must never be the source of an error the sweep misreads — return a safe marker.
      return { error: String(err) };
    }
  };
}
