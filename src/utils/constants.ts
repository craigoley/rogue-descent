/**
 * ALL tuning values live here. No magic numbers anywhere else in the codebase.
 *
 * The pure game layer works on a flat floor plane in world units: `x` runs
 * left/right, `y` runs near/far (depth). The rendering layer maps those onto
 * three.js axes (game x -> three x, game y -> three z) and views the plane
 * through an OrthographicCamera tilted to an isometric angle. Speeds are
 * world-units per second.
 */

/** Dungeon palette as 0xRRGGBB numbers for the three.js / rendering layer. */
export const PALETTE = {
  background: 0x0a0a12,
  player: 0x33ffcc,
  accent: 0xff3366,
  // Combat (Phase 2).
  enemy: 0xff4466,
  enemyTelegraph: 0xffcc33,
  /** RANGED ENEMY body (Phase 7.5) — deep crimson, a distinct shade from the
   *  chaser's pinkish-red so "all red = threat" holds while shape + tone tell the
   *  two apart at a glance. */
  enemyRanged: 0xcc1133,
  /** RANGED-ENEMY bolt — hot scarlet. Reads HOSTILE and is clearly NOT the
   *  player's blue shot (PALETTE.projectile). */
  enemyProjectile: 0xff2a4d,
  /** SWARMER body (Phase 7.6) — vermilion (red-orange), a third enemy-warm tone
   *  distinct from the chaser's pink-red and the ranged crimson. The SMALL
   *  scuttling silhouette is the primary tell; hue is secondary (crowded wheel). */
  enemySwarmer: 0xff4422,
  /** BRUISER body (the HEAVY archetype) — a deep BRUISE-PURPLE: pulled OUT of the
   *  warm enemy reds (chaser pink-red / armored steel / ranged crimson / swarmer
   *  vermilion) so the big slow silhouette ALSO reads by hue. The SIZE is the primary
   *  tell ("the dangerous slow one"); the bruise tone is the secondary cue. */
  enemyBruiser: 0x8a4a9c,
  /** BOSS body (Phase 8) — dark armored maroon: clearly "boss", distinct from the
   *  three brighter enemy reds. The SIZE + HP bar are the primary tells. */
  enemyBoss: 0x7a1020,
  /** BOSS phase-2 escalation tint — hotter/brighter so "it got angrier" reads. */
  enemyBossPhase2: 0xc81830,
  /** BOSS weak-side glow — bright mint-green ("hit HERE"): the VULNERABLE wedge you
   *  must stand in (positioning gimmick). DELIBERATELY distinct from the amber attack
   *  telegraph (enemyTelegraph 0xffcc33) — the old amber weak glow COLLIDED with the
   *  wind-up colour, merging "hit here" with "about to attack". Green reads "go / hit"
   *  and shares the stagger/"shield-down" language (enemyBossStagger). */
  enemyBossWeak: 0x66ffd0,
  /** BOSS shield "blocked" flash — cold steel: a hit from the armored side did
   *  nothing (reposition to the weak-point). */
  enemyBossShield: 0x88aacc,
  /** BOSS STAGGER tint (gimmick #3): a knockback hit CANCELLED its CLEAVE windup —
   *  bright mint-cyan, distinct from the white hit-flash, amber telegraph, steel
   *  shield and red body, so "you broke its attack / shield's down" reads at a
   *  glance during the free-hit window. */
  enemyBossStagger: 0x66ffd0,
  /** BOSS ADD body (Phase 8, gimmick #2) — ember orange: warm (reads "threat")
   *  but lighter/oranger than the chaser pink-red, ranged crimson, swarmer
   *  vermilion and boss maroon, so a summoned minion reads as its own weak,
   *  glowing thing. */
  enemyBossAdd: 0xff8a3c,
  /** STUNNED enemy tint (Phase 9 PR2) — a cold, desaturated grey-blue: clearly
   *  "disabled / dazed", pulled OUT of the warm enemy-threat reds so the CC reads
   *  at a glance. Distinct from the white hit-flash, amber telegraph, and steel
   *  boss-shield. */
  enemyStunned: 0x6f8aa6,
  /** ARMORED chaser tint (meta PR2 — the enemy-dimension unlock) — cold steel grey: a
   *  plated, metallic read distinct from the warm chaser reds, so "this one's armored,
   *  it'll take more" parses on sight. Brighter than the boss maroon. */
  enemyArmored: 0x9aa6b8,
  /** FROZEN/SLOWED enemy tint (meta PR1 — the FREEZE effect axis) — icy cyan: a cold
   *  "slowed" read, distinct from the stun grey-blue (a frozen enemy still ACTS, just
   *  moves slower) and the warm burn/enemy tones. */
  enemyFrozen: 0x66ccff,
  /** BURNING enemy tint (synergy arc PR2) — ember orange: a hot DoT glow distinct
   *  from the stun grey-blue, telegraph amber, and the enemy-threat reds, so "it's
   *  on fire" reads at a glance. Hotter/brighter than the boss-add ember. */
  enemyBurning: 0xff6620,
  /** CHAIN arc bolt (synergy arc PR3) — electric blue-white: a lightning arc between
   *  chained enemies, distinct from the warm enemy/burn tones and the player teal. */
  chainArc: 0x9fe8ff,
  /** CRIT (synergy arc PR4) — bright gold: the crit chip + world drop. A "jackpot"
   *  hue distinct from every other effect (lifesteal crimson, burn ember, chain
   *  blue) and the verb tracks. */
  crit: 0xffd23f,
  /** FIRE-RATE (meta PR2 — the track-dimension unlock) — bright lime: the fire-rate
   *  chip + world drop. A "rapid / fast" hue distinct from the projectile blue (ranged/
   *  pierce), the verb oranges, and every effect colour. */
  fireRate: 0xb6ff4d,
  /** MAX-HP defensive track chip — vital green (a "vitality / +health" hue, distinct from
   *  the offense oranges/blues and the effect tier). */
  maxHp: 0x55dd88,
  /** DAMAGE-REDUCTION (ARMOR) defensive track chip — cool steel-blue (reads "armor / plate",
   *  sharing the boss-shield steel language). */
  armor: 0x88aacc,
  /** GOLDEN CHEST body (golden chests) — warm amber-gold, distinct from the brighter
   *  crit gold, so a chest reads as "treasure" from across the room. */
  chest: 0xffb300,
  /** GOLDEN CHEST dark METAL — near-black iron-bronze for the banding/straps/
   *  lock: a strong two-tone contrast against the gold body (mono-gold flattens it). */
  chestMetal: 0x2a2114,
  /** The altar's slate base. */
  altarStone: 0x41404c,
  /** Pink light for the altar's rim, hold progress and trade sparks. */
  altarGlow: 0xffa9e3,
  /** Neutral rim after the altar has traded. */
  altarSpent: 0x767681,
  /** CHEST CHOICE "pick 1-of-2" pair LINK + "CHOOSE ONE" label — warm chest-gold so
   *  the tether reads as "these two are one reward, take one", tied to the chest. A
   *  deliberately WARM hue, far from the cyan CHAIN bolt (0x9fe8ff) so it never reads
   *  as combat. */
  pairLink: 0xffce6b,
  /**
   * VERB COLOUR PAIR (Phase 6a). Melee and ranged are pushed to opposite
   * temperature poles so they read as distinct verbs — and both stay clear of
   * the teal player body (0x33ffcc). Orange↔blue separates by hue AND luminance
   * (colourblind-robust), not hue alone.
   */
  /** MELEE — warm orange (close-range, physical). Was aliasing PALETTE.player. */
  melee: 0xff7a1a,
  /** RANGED projectile — cool electric blue (pulled out of the cyan/teal family
   *  so it no longer blurs with the player). */
  projectile: 0x4488ff,
  spark: 0xffffff,
  hitFlash: 0xffffff,
  /** Dash i-frame glow — bright cyan-white so "I'm invulnerable" reads clearly. */
  invuln: 0xaeffff,
  /** Successful-dodge confirmation flash (a dash negated a hit). */
  dodge: 0xffffff,
  // Phase 5/6 — drops + gating. Powerup drops borrow the VERB colours so the
  // drop reads as the verb it upgrades: PIERCE = projectile blue, KNOCKBACK =
  // melee orange. Health keeps its own green (it isn't a verb).
  /** Health pickup (green = restore). */
  pickupHealth: 0x44ff88,
  /** LIFESTEAL pickup/effect colour (synergy arc) — blood crimson; mirrors
   *  CSS_PALETTE.lifesteal for the world drop glyph. */
  lifesteal: 0xff4060,
  /** Locked-door barrier (accent red so "sealed, clear the room" reads). */
  barrier: 0xff3366,
  /** Descent stairs / floor EXIT — bright violet. A hue unused by any verb
   *  (melee orange / ranged blue), enemy (red), pickup (green) or the player
   *  (teal), so "the way down" reads instantly as its own thing (portal-like). */
  stairs: 0xb464ff,
  /** DASH powerups (extra-charge + faster-recharge) — magenta. Distinct from
   *  every other hue (player teal, health green, pierce blue, knockback orange,
   *  stairs violet, enemy/telegraph red/amber); the two dash drops share it and
   *  differ by GLYPH, since they're one system (the dash economy). */
  dash: 0xff5ad8,
} as const;

/** Same palette as CSS hex strings for the HTML HUD overlay. */
export const CSS_PALETTE = {
  background: '#0a0a12',
  floor: '#1b1b2e',
  wall: '#35356a',
  player: '#33ffcc',
  accent: '#ff3366',
  /** Verb colours for the HTML HUD (mirror PALETTE.melee / PALETTE.projectile),
   *  e.g. the active-powerup chips: knockback orange, pierce blue. */
  melee: '#ff7a1a',
  projectile: '#4488ff',
  /** EFFECT-axis chip colour (synergy arc) — blood crimson for LIFESTEAL, a new hue
   *  distinct from the orange/blue stat-tracks so on-hit EFFECTS read as their own
   *  (uncommon) tier. Burn/chain/crit will get their own effect hues. */
  lifesteal: '#ff4060',
  /** BURN effect-axis chip colour (synergy arc PR2) — ember orange (mirrors
   *  PALETTE.enemyBurning). */
  burn: '#ff6620',
  /** CHAIN effect-axis chip colour (synergy arc PR3) — electric blue-white (mirrors
   *  PALETTE.chainArc). */
  chain: '#9fe8ff',
  /** CRIT effect-axis chip colour (synergy arc PR4) — bright gold (mirrors PALETTE.crit). */
  crit: '#ffd23f',
  /** FREEZE effect-axis chip colour (meta PR1) — icy cyan (mirrors PALETTE.enemyFrozen). */
  freeze: '#66ccff',
  /** FIRE-RATE track chip colour (meta PR2) — bright lime (mirrors PALETTE.fireRate). */
  fireRate: '#b6ff4d',
  /** MAX-HP defensive track chip colour — vital green (mirrors PALETTE.maxHp). */
  maxHp: '#55dd88',
  /** DAMAGE-REDUCTION (ARMOR) defensive track chip colour — steel-blue (mirrors PALETTE.armor). */
  armor: '#88aacc',
} as const;

/** Fixed simulation timestep, in seconds (the sim updates at 60 Hz). The render
 *  loop accumulates real frame time and steps the sim in fixed SIM_DT slices,
 *  interpolating the remainder so motion is smooth at any refresh rate. */
export const SIM_DT = 1 / 60;

/**
 * Maximum frame delta (seconds) fed to the loop. Caps catch-up after a
 * tab-switch / stall so the accumulator can't trigger a spiral of death.
 */
export const MAX_FRAME_DT = 0.25;

/**
 * Live-tunable movement + camera feel. DELIBERATELY mutable (not `as const`):
 * the `?debug=1` panel writes to these fields so the feel can be dialled in
 * on-device without a rebuild. The pure game layer READS them; the DOM slider
 * (rendering layer) WRITES them. The values below are the starting point.
 *
 * Snappy = high accel/friction so the velocity ramp resolves in ~2-3 sim steps
 * — near-instant, but with the tiny ramp that separates "responsive" from the
 * lifeless feel of setting position directly.
 */
export const TUNING = {
  /** Top movement speed, world units per second. */
  maxSpeed: 7,
  /** Acceleration toward target velocity, world units/sec^2. At 150 the ramp
   *  0 -> maxSpeed takes ~2.8 sim steps (150/60 = 2.5 u/s gained per step). */
  accel: 150,
  /** Deceleration toward rest when input releases, world units/sec^2. Slightly
   *  below accel for a stop that feels solid, not jittery. */
  friction: 140,
  /** Camera follow rate, per second (exponential smoothing). Higher = tighter
   *  to the player; lower = floatier. */
  camLerp: 10,
  /** Camera dead-zone radius, world units. The player can drift this far from
   *  screen centre before the camera starts following — so the cube has its own
   *  on-screen motion ("I'm moving") instead of being pinned dead-centre with
   *  the world sliding under it. 0 = classic locked-centre follow. */
  deadZone: 2,

  // --- Combat feel (Phase 2) — dialled in on-device via ?debug=1 sliders ---
  /** Dash burst distance, world units. */
  dashDist: 4.5,
  /** Invulnerability window from the start of a dash, seconds (the skill
   *  expression — dodge THROUGH an attack). */
  dashIframes: 0.18,
  /** REDUCED i-frame window for a DASH-STRIKE dash, seconds (< dashIframes): you
   *  can damage enemies but they can hit you back — the risk side of the offence. */
  dashStrikeIframes: 0.06,
  /** Base recharge time for ONE dash charge, seconds. Slower than the old 0.5
   *  cooldown so dash is a managed resource (charges refill one at a time). The
   *  FASTER-RECHARGE powerup multiplies this by dashFasterRechargeFactor. */
  dashRecharge: 1.6,
  /** FASTER-RECHARGE powerup multiplier on dashRecharge (<1 = quicker refill). */
  dashFasterRechargeFactor: 0.6,
  /** Hit-stop freeze on landing an enemy hit, seconds (sells contact). */
  hitstop: 0.05,
  /** Screen-shake magnitude on taking a hit, world units of camera offset. */
  shake: 0.35,
  /** Melee damage per swing (high — rewards getting close). */
  meleeDamage: 34,
  /** Ranged damage per projectile (low — the price of safety). */
  rangedDamage: 13,
};

/** Slider bounds for the `?debug=1` tuning panel — keyed by TUNING field. Kept
 *  here so the HUD carries no magic numbers. */
export const TUNING_RANGES = {
  maxSpeed: { min: 1, max: 16, step: 0.5 },
  accel: { min: 20, max: 400, step: 10 },
  friction: { min: 20, max: 400, step: 10 },
  camLerp: { min: 1, max: 30, step: 0.5 },
  deadZone: { min: 0, max: 5, step: 0.25 },
  dashDist: { min: 1, max: 10, step: 0.5 },
  dashIframes: { min: 0, max: 0.5, step: 0.02 },
  dashStrikeIframes: { min: 0, max: 0.5, step: 0.02 },
  dashRecharge: { min: 0.3, max: 4, step: 0.1 },
  dashFasterRechargeFactor: { min: 0.2, max: 1, step: 0.05 },
  hitstop: { min: 0, max: 0.2, step: 0.01 },
  shake: { min: 0, max: 1.5, step: 0.05 },
  meleeDamage: { min: 5, max: 100, step: 1 },
  rangedDamage: { min: 1, max: 50, step: 1 },
} as const;

/**
 * Softlock auto-detector (render/debug-layer instrumentation ONLY — never read
 * by the sim, never mutates state). A room is flagged "stalled" when it is
 * `active` with live enemies but the fight makes NO progress for `stallSeconds`:
 * total enemy health is not dropping, the nearest enemy is neither within
 * `engageRadius` (world units) of the player nor closing the gap by at least
 * `approachEpsilon` per check, AND no enemy is mid-attack / no bolt is in
 * flight. Tuned loose so a normal drawn-out fight (enemies pursuing, telegraph/
 * strike cycling, trading hits, kiting ranged) keeps resetting the timer — only
 * a genuinely un-killed / unreachable enemy lets it run out. tileSize is 1, so
 * world units == tile units here.
 */
export const SOFTLOCK_DETECT = {
  /** Seconds of no-progress (sim time) before the detector fires. */
  stallSeconds: 9,
  /** Nearest enemy within this many world units counts as "engaged" (reachable
   *  — the fight can still resolve), so the timer resets. */
  engageRadius: 4,
  /** Minimum nearest-distance decrease (world units) between checks that counts
   *  as "closing" — below this the enemy isn't meaningfully approaching. */
  approachEpsilon: 0.05,
} as const;

/** Player body tuning. */
export const PLAYER = {
  /** Collision half-extent AND visual half-size, world units. The player is
   *  treated as an axis-aligned box of side 2*radius for tilemap collision. */
  radius: 0.4,
} as const;

/** Shared room geometry (per-tile). Tile counts come from the layout below. */
export const ROOM = {
  /** Side length of one floor tile, world units. */
  tileSize: 1,
  /** Wall height, world units (rendering reads this for box geometry). */
  wallHeight: 1.2,
} as const;

/**
 * The Phase 1 TEST ROOM — HAND-AUTHORED, not procedurally generated (the
 * generator is Phase 3; a random room would confound the feel test). `#` is a
 * solid wall, `.` is floor. 14x14, with four interior pillars so wall-slide can
 * be felt against interior corners in every direction, and an open centre to
 * spawn into. Row 0 is the far (-y) edge; column 0 is the left (-x) edge.
 */
export const TEST_ROOM = [
  '##############',
  '#............#',
  '#..##....##..#',
  '#..##....##..#',
  '#............#',
  '#............#',
  '#............#',
  '#............#',
  '#............#',
  '#............#',
  '#..##....##..#',
  '#..##....##..#',
  '#............#',
  '##############',
] as const;

/**
 * Isometric follow camera (restored from Phase 1). The camera sits at an offset
 * with EQUAL horizontal components (offsetX = offsetZ) plus a height component,
 * so it looks down the room's body diagonal: a 45° YAW (the floor renders as a
 * 45° diamond, NOT a screen-aligned square) and a downward PITCH of
 * atan2(offsetY, √(offsetX²+offsetZ²)) = atan2(20, 20√2) ≈ 35.26° (classic iso).
 * A cube viewed down this body diagonal shows three faces (top + two sides),
 * projecting as a hexagonal silhouette — true 3D, not a flat top-down tile.
 *
 * PR #8 zeroed offsetX to chase grid-alignment, collapsing the yaw to 0 and
 * flattening the view. Grid-tracking is abandoned: the cube moves diagonally
 * across the diamond (standard for iso action games), which is intended.
 */
export const CAMERA = {
  /**
   * Half-height of the orthographic frustum, world units. Smaller than the room
   * (14) so the follow actually scrolls — the room edges move past the player.
   */
  viewSize: 6,
  /** Least HALF-WIDTH of the view, world units. A portrait phone is so narrow that
   *  viewSize alone showed under six tiles across, and enemies in a 6-tile room stood
   *  off screen. When the aspect gives less than this, the whole view zooms out. */
  minHalfWidth: 4.4,
  /** Horizontal offset along world x. Equal to offsetZ => 45° camera yaw. */
  offsetX: 20,
  /** Height above the floor plane (sets the pitch together with offsetX/offsetZ). */
  offsetY: 20,
  /** Horizontal offset along world z. Equal to offsetX => 45° camera yaw. */
  offsetZ: 20,
  near: 0.1,
  far: 200,
  /** Upward frustum shift on square and wide screens, as a fraction of its half-height. */
  frameBiasY: 0.18,
  /** Smaller upward shift on upright screens, leaving more room above the AIM ring. */
  uprightFrameBiasY: 0.08,
  /** Maximum upright follow dead zone, in tiles. The debug slider can make it smaller. */
  uprightDeadZone: 0.4,
  /** Maximum sideways shift toward enemies on an upright screen, in tiles. */
  fightLean: 1.2,
  /** Exponential easing rate for the sideways shift, per second. */
  fightLeanRate: 3,
} as const;

/**
 * Iso INPUT rotation, radians. Raw input is in SCREEN axes (+x right, +y down)
 * and the pure game layer rotates it by −ISO_YAW into the world floor plane so
 * "up" on screen moves the player up the screen. The rotation must cancel the
 * camera's horizontal yaw, so it is DERIVED from the camera offset:
 * atan2(offsetX, offsetZ). With the restored iso camera (offsetX = offsetZ) this
 * is the real 45° (π/4): input "up" → a world DIAGONAL that still projects
 * straight up the screen under the yawed camera (up=up holds; movement runs
 * diagonally across the diamond, which is intended). Player's rotation code is
 * UNCHANGED; this derived value tracks whatever yaw the camera offset implies.
 */
export const ISO_YAW = Math.atan2(CAMERA.offsetX, CAMERA.offsetZ);

/** Key directional light position (absolute world coordinates, derived from
 *  camera offsets so the light tracks the camera angle automatically). */
export const KEY_LIGHT_POS = {
  x: CAMERA.offsetZ * 0.4,
  y: CAMERA.offsetY * 1.5,
  z: CAMERA.offsetZ * 0.6,
} as const;

/** A low COOL FILL/RIM light opposite the warm key (lighting PR-A) — comes from
 *  the far side + lower, so the cube face the key leaves dark gets a faint cool
 *  edge: separation + depth without a second strong source. No new pass. */
export const RIM_LIGHT_POS = {
  x: -CAMERA.offsetX * 0.5,
  y: CAMERA.offsetY * 0.55,
  z: -CAMERA.offsetZ * 0.45,
} as const;

/**
 * Lighting rig dials (render-only; the live "render simple shapes beautifully"
 * knobs Craig tunes on the phone). Lighting PR-A drops the old flat 0.85 ambient
 * so the directional KEY actually SHAPES the iso cubes (a lit face + a shadowed
 * face = form/contrast), and adds a cool rim for separation. The neon look is
 * safe: entities carry light-INDEPENDENT emissive (VFX.*Emissive), so a shadowed
 * enemy still self-glows and reads against the (non-emissive, now-darker) floor —
 * lowering ambient actually INCREASES enemy↔floor contrast. By-feel.
 *
 * Exposure uses LinearToneMapping (a flat ×exposure, NOT ACES) — ACES desaturates
 * the neon palette that is the look's identity, so tone-mapping curves wait for
 * bloom (PR-C). At exposure 1.0 this is visually identical to no tone mapping.
 */
export const LIGHTING = {
  /** Ambient fill: strong enough that the dark side of a figure still reads. The
   *  floor takes it too, on top of the light baked into it. */
  ambient: 0.8,
  /** Warm-white key intensity: strong enough to give each facet its own tone. */
  keyIntensity: 1,
  /** Key tint — a barely-warm white, so lit faces feel lit (not clinical) without
   *  shifting the palette. */
  keyColor: 0xfff4e6,
  /** Cool rim/fill intensity (low — it's an accent, not a second key). */
  rimIntensity: 0.3,
  /** Cool rim tint — a desaturated blue-grey opposite the warm key (warm/cool
   *  separation reads the cube's two dark-side planes apart). */
  rimColor: 0x8aa0cc,
  /** Output exposure (LinearToneMapping multiplier). A gentle lift for richness;
   *  1.0 = neutral. The phone-tuning dial. */
  exposure: 1.06,
} as const;

/**
 * Bloom (lighting PR-C, the marquee) — an EffectComposer pass so the authored
 * emissive (player dash glow, burn/chain/crit effects, chest, the bright tells)
 * actually GLOWS/bleeds, leaning into the neon-on-dark identity. The first new
 * render pass, so it ships WITH its full mobile safety apparatus:
 *
 *  - RESOLUTION-CAP: the composite runs at a capped pixel-ratio per quality tier
 *    (below the renderer's DPR-2), and UnrealBloom's blur is inherently a halved
 *    mip pyramid — fullscreen bloom at DPR 2 on iPhone is the danger zone, so we
 *    never pay it.
 *  - THRESHOLD-GATE (clarity): a HIGH luminance threshold so only the BRIGHTEST
 *    emissive blooms. The amber telegraph (#ffcc33, luma ~0.8) and white hit-flash
 *    must stay CRISP — the threshold sits above the telegraph so gameplay-critical
 *    tells don't smear. Clarity wins the tension: keep this high, glow is modest.
 *  - AUTO-DOWNGRADE (perf net): if the smoothed FPS (always-on, not the debug-only
 *    1%-low) sustains below `downgradeFps` for `downgradeSustainSec`, step quality
 *    full → half → off. A weak device degrades gracefully instead of stuttering;
 *    'off' bypasses the composer entirely (the exact PR-A/B direct-render path).
 *
 * Tone mapping stays LinearToneMapping + LIGHTING.exposure (applied by OutputPass)
 * — NOT ACES, which desaturates the neon. All by-feel; tune on the phone.
 */
export const BLOOM = {
  /** Starting quality + the MANUAL override: 'full' | 'half' | 'off'. */
  defaultQuality: 'full',
  /** Glow strength. Modest — a glow, not a wash (clarity). */
  strength: 0.62,
  /** Blur spread (0..1). Small-ish so the glow hugs its source, not a fog. */
  radius: 0.34,
  /** Luminance threshold — only pixels brighter than this bloom. HIGH so the
   *  telegraph/hit-flash stay crisp while the brightest neon (emissive > 1, the
   *  effects/dash glow) blooms. Lower for more glow, raise for more clarity. */
  threshold: 0.9,
  /** Composite pixel-ratio cap at FULL quality — below the renderer's DPR-2 so the
   *  fullscreen post chain isn't paid at 2× on a high-DPI phone. */
  fullPixelRatio: 1.5,
  /** Composite pixel-ratio cap at HALF quality — CSS-resolution composite (cheap),
   *  the first auto-downgrade step before turning bloom off entirely. */
  halfPixelRatio: 1.0,
  /** Auto-downgrade trigger: sustained smoothed-FPS below this steps quality down. */
  downgradeFps: 50,
  /** How long (seconds) FPS must stay below the trigger before stepping down
   *  (anti-flap — a momentary dip won't drop quality). */
  downgradeSustainSec: 2,
} as const;

/** Touch virtual-stick tuning. */
export const TOUCH = {
  /** Drag distance (px) from the stick origin that maps to full deflection. */
  range: 60,
  /** A thumb closer than this (px) to the middle of its stick is at rest. A first guess. */
  deadZone: 8,
  /** Aim stick resting position: right-edge inset, px. */
  aimHomeMargin: 28,
  /** Aim stick resting position: highest point as a fraction of viewport height. */
  aimHomeY: 0.6,
  /** Minimum center-to-bottom distance on tall viewports, in px, to clear the action buttons. */
  aimHomeBottom: 200,
  /** Desktop controls-hint auto-fade delay, ms. */
  hintFadeMs: 7000,
} as const;

/**
 * Touch AIM/FIRE feel (Phase 6.6). Auto-fire is gated on AIM-ENGAGED (thumb on
 * the aim ring), not on the encounter phase — so the player fires when they
 * CHOOSE to aim, and melee is the option when they don't. Fire CONTINUES toward
 * the retained last-aim for a short window after the thumb lifts, so a flick-to-
 * aim then lift-to-tap-melee/dash doesn't kill the burst (preserves the 6.5
 * thumb-overload fix). firePersistMs is the on-device tuning knob.
 */
export const AIM = {
  /** Fire persists this long (ms) after the aim thumb lifts before it stops. */
  firePersistMs: 500,
  /** Time without a mouse event (ms) before an attack key can take over aim. */
  mouseRestMs: 1500,
  /** The most an unaimed bolt turns from the last step, in radians. */
  boltTurn: Math.PI / 6,
} as const;

// ============================================================================
// COMBAT (Phase 2). Feel values that benefit from on-device tuning live in
// TUNING above (sliders). Structural values — ranges, durations, pool sizes —
// live here. All pools are FIXED-SIZE and reused; nothing allocates per frame.
// ============================================================================

/** Player combat/health (non-feel). maxHealth is a fixed cap per the design. */
export const PLAYER_COMBAT = {
  maxHealth: 100,
  /** Hit-flash duration on taking damage, seconds. */
  hitFlash: 0.1,
  /** Brief i-frames after being hit, so one strike can't multi-hit, seconds. */
  hitInvuln: 0.4,
  /** Dead time before the room auto-resets, seconds. */
  deathPause: 1.0,
  /** Render-tell duration when a dash i-frame negates a hit (the "dodge!"
   *  confirmation flash). VISIBILITY only — the i-frame timing is unchanged. */
  dodgeFx: 0.28,
  /** Tiny freeze-frame on a successful dodge — a cheap time-dilation cue so the
   *  dodge FEELS earned. Reuses the existing hit-stop mechanism, seconds. */
  dodgeHitstop: 0.07,
  /** How long the dodge tutorial stays on screen, seconds. */
  dodgeTutorialDuration: 3.5,
  /** The most times the dodge tutorial shows per page load. */
  dodgeTutorialTimes: 3,
} as const;

/** Red screen edge for low health, with a brief flash on top when the player takes damage. */
export const VIGNETTE = {
  /** Added opacity at the instant of a hit. Fades with hitFlashTimer. */
  peakOpacity: 0.35,
  /** Added opacity at the instant of a hit with Reduce Motion on. */
  reducedOpacity: 0.15,
  /** Health fraction below which the steady glow starts. */
  lowFrom: 0.4,
  /** Health fraction at or below which the steady glow is strongest. */
  lowFull: 0.2,
  /** Maximum opacity of the steady glow, including with Reduce Motion on. */
  lowOpacity: 0.45,
} as const;

/** Dynamic HUD feedback (render/UI). */
export const HUD_UI = {
  /** Touch DASH button opacity while all charges are spent. */
  dashEmptyOpacity: 0.45,
  /** How long a leveled-up chip FLARES (brighten + pop) out of its collapsed state
   *  before easing back, milliseconds. The chip flare = the pickup/level feedback. */
  chipFlareMs: 900,
  /** How many held chips keep their labels on a narrow screen before the row compacts. */
  chipWordsMax: 6,
  /** How long the line about a picked-up power stays, milliseconds: time to read it. */
  pickupNewsMs: 3500,
  /** Down to this floor the boss bar also says how to hurt the boss. */
  bossTipDepth: 2,
  /** After the first press of 'End this run', a second one counts only once this has passed,
   *  milliseconds, so that a double tap ends nothing. */
  endRunSettleMs: 400,
  /** How long the word for a special room stays, milliseconds. */
  roomCallMs: 1800,
} as const;

/** Debug-only frame-time meter (?debug=1 readout). Surfaces min/avg/1%-low so the
 *  lighting arc can PROVE it didn't tank mobile FPS — a smoothed average hides the
 *  hitches bloom introduces. The meter must not itself cost FPS: a bounded ring
 *  buffer (push is O(1), no per-frame alloc) whose percentile is recomputed only
 *  every `recalcMs`, never per frame. */
export const PERF_METER = {
  /** Rolling window of recent frames. 240 ≈ 4s at 60fps — wide enough that the
   *  worst-1% slice is a meaningful 3 frames (ceil(240/100)), not a single spike. */
  window: 240,
  /** Recompute the avg/worst/1%-low at most this often, ms (twice/sec). Between
   *  recomputes the readout shows the cached stats — the per-frame path is push-only. */
  recalcMs: 500,
} as const;

export const EARLY_PRESS = {
  /** Seconds a press waits for the sword or dash to be ready. */
  holdSec: 0.15,
} as const;

/** Dash shape. Distance + i-frames + cooldown are in TUNING (tunable). */
export const DASH = {
  /** Burst duration, seconds. dash speed = TUNING.dashDist / duration. */
  duration: 0.16,
  /** Dash charges without any powerup. */
  baseCharges: 1,
  /** Extra charges per EXTRA-CHARGE level (×extraChargeLevel). */
  extraChargeBonus: 1,
} as const;

/** DASH-STRIKE powerup: a damaging dash hits enemies it sweeps through (once each,
 *  at the cost of reduced i-frames — see TUNING.dashStrikeIframes). Damage is its
 *  OWN value (not melee's) so the risk/reward is tuned independently — a touch
 *  below melee since one dash can multi-hit while moving. */
export const DASH_STRIKE = {
  /** Damage per enemy hit by a damaging dash. */
  damage: 26,
  /** Hit radius around the player centre, world units (added to ENEMY.radius). */
  radius: 0.7,
  /** Knockback impulse along the dash direction, world units/sec. */
  knockback: 8,
} as const;

/** SYNERGY ARC — PR1 LIFESTEAL (the first on-hit EFFECT axis). Heal a fraction of
 *  DIRECT-hit damage dealt. Hooks the shared damageEnemy choke point, so it
 *  auto-multiplies with melee-dmg / multishot (N hits) / pierce (N hits) /
 *  dash-strike for free (the emergent-synergy spine — no combo code). Leveled like
 *  the stat tracks. Bounds (decision E): DoT/tick damage is EXCLUDED (PR2 burn ticks
 *  pass isDirect=false), and each hit's heal is capped (so a future crit×lifesteal
 *  spike can't full-heal off one hit). All by-feel — tune on replay. */
export const LIFESTEAL_LEVELS = {
  /** Heal fraction of damage dealt, per level (0 = none). Modest = sustain, not
   *  invincibility: I 4%, II 7%, III 10%. */
  frac: [0, 0.04, 0.07, 0.1],
  /** Hard cap on HP healed from a SINGLE hit — bounds the crit×lifesteal /
   *  big-amount spike so lifesteal stays sustain, never a panic full-heal. */
  maxPerHit: 12,
} as const;

/** SYNERGY ARC — PR2 BURN (the marquee DoT effect axis). A DIRECT hit IGNITES the
 *  enemy; burn then TICKS damage over time through the SAME damageEnemy choke point
 *  with isDirect=false, so it (a) never lifesteals (#66 guard), (b) never re-ignites
 *  itself, (c) never knocks back, and (d) hits the normal death / kill / drop path.
 *  One apply hook in damageEnemy → auto-multiplies with multishot (N ignitions) /
 *  pierce (ignite the line) / dash-strike. REFRESH-not-stack: re-igniting resets the
 *  duration + sets dps-by-level (overwrite) — no infinite scaling. All by-feel. */
export const BURN_LEVELS = {
  /** Burn damage-per-second, per level (0 = none). Continuous (dps × dt per tick).
   *  Modest: over `duration` a maxed burn ≈ one chaser's HP — strong but not an
   *  instant delete; the SPREAD (many enemies lit) is the payoff, not single-target
   *  burst (refresh caps single-target dps at the flat rate). I 6 / II 9 / III 12. */
  dps: [0, 6, 9, 12],
  /** How long one ignition burns, seconds (RESET on re-hit, never extended past
   *  this). Long enough to matter while kiting, short enough to need re-applying. */
  duration: 2.5,
} as const;

/** META PR1 — FREEZE (the 5th effect axis; UNLOCKABLE — gated behind beating the
 *  boss). A DIRECT hit SLOWS the enemy's movement for `duration`. DISTINCT from the
 *  knockback STUN: a frozen enemy still ACTS (chases/telegraphs/attacks) — only its
 *  movement speed is multiplied down — so it synergizes via kiting + keeping burners
 *  in range, not by disabling the foe. Refresh-not-stack (overwrite). Direct hits
 *  only (like lifesteal) — not chain/tick. All by-feel. */
export const FREEZE_LEVELS = {
  /** Movement-speed multiplier while slowed, per level (1 = no slow at level 0).
   *  I 0.7 / II 0.55 / III 0.4 — slower, never a full stop (it's a slow, not a stun). */
  slowMult: [1, 0.7, 0.55, 0.4],
  /** How long one application slows, seconds (RESET on re-hit). */
  duration: 2,
} as const;

/** SYNERGY ARC — PR3 CHAIN (a direct hit ARCS to nearby enemies). The headline
 *  cross-axis combo: chain × burn = WILDFIRE (each arc carries burn-ignite → the
 *  pack catches fire). The MOST degenerate-prone axis, so its bounds are baked in:
 *  a hard JUMP CAP, per-jump damage FALLOFF, dedupe (no A→B→A), and NO re-chain
 *  (type-enforced — only a 'direct' hit triggers chain; arcs are 'chain' hits). The
 *  arc routes through damageEnemy('chain') so it inherits burn + the death/kill/drop
 *  path, but NOT lifesteal and NOT another chain. All by-feel — tune on replay. */
export const CHAIN_LEVELS = {
  /** Extra enemies an arc hits, per level (0 = none; III = 3 jumps). The chain loop
   *  runs at MOST maxJumps[level] times — never unbounded. */
  maxJumps: [0, 1, 2, 3],
  /** Max distance (world units) from the current link to the next un-hit enemy.
   *  Keeps the arc local (a pack), not a screen-wide teleport. */
  range: 4,
  /** Damage multiplier applied per jump (compounds): jump 1 = base×falloff, jump 2 =
   *  base×falloff², ... So chain is SPREAD/utility, not a single-target nuke. */
  falloff: 0.6,
} as const;

/** SYNERGY ARC — PR4 CRIT (the FINALE; the "multiplier glue"). A direct hit has a
 *  per-level CHANCE to deal ×multiplier damage. Rolls inside damageEnemy on the
 *  'direct' hit-kind (a seeded combatRng draw), multiplying the damage BEFORE
 *  lifesteal + chain read it — so a crit spikes the heal AND the whole wildfire base
 *  FREE (arcs falloff from the bigger base; no per-arc rolls). The burn DoT is
 *  deliberately NOT pumped (it keys off level, preserving its spread-not-burst
 *  identity + bounding the compound). CHANCE scales by level; the MULTIPLIER is fixed
 *  (a growing multiplier would compound with everything → degenerate). By-feel. */
export const CRIT_LEVELS = {
  /** Crit CHANCE per level (0 = never): I 10% / II 20% / III 30%. */
  chance: [0, 0.1, 0.2, 0.3],
  /** Fixed damage multiplier on a crit. At max that's +30% average direct damage,
   *  spiking to ×2 on the crit itself — a burst that uses the wildfire headroom
   *  without trivializing (grants no i-frames/CC; the dodge core survives). */
  multiplier: 2,
} as const;

/** SYNERGY ARC — PR4 CRIT feel (render-fed-by-sim, like the base hit-stop). A crit
 *  gets a STRONGER, longer freeze than a normal hit (TUNING.hitstop 0.05) — the
 *  time-dilation "crunch" is the cheapest, strongest crit feel. */
export const CRIT = {
  /** Hit-stop on a crit, seconds (> TUNING.hitstop). */
  hitstop: 0.09,
  /** CRIT-flare duration, seconds (juice PR-3). BRIEF (~3-4 frames) so the bright
   *  bloom-flaring flash spikes-then-gone — a crit reads as SEEN without strobing a
   *  crit-heavy build. By-feel. */
  flashDuration: 0.06,
} as const;

/**
 * BOSS-DEATH celebration (juice PR-5) — the floor CLIMAX. A boss death was the same
 * pop as a trash mob; now it's a one-shot climactic beat (big shake + slow-mo +
 * big bloom-flaring burst + a boss-sized pop), then it resolves into the descent
 * unlock that already follows. This is the ONE place a big SHAKE is tasteful: it's
 * RARE + EARNED (unlike per-kill shake, banned for swarm-nausea). All deterministic
 * (timers + seeded burst); boss-EXCLUSIVE (fires only on the boss-death frame).
 */
export const BOSS_DEATH = {
  /** One-shot camera shake on boss death. The magnitude is
   *  (shakeTimer / SHAKE.duration) × TUNING.shake, so a value ABOVE SHAKE.duration
   *  (0.25) starts bigger than a player-hit shake and tapers to 0 — a satisfying
   *  THUMP, not an earthquake. Reuses the existing deterministic shake decay; zeroes
   *  under reduce-motion (main.ts), like every shake. */
  shakeDuration: 0.55,
  /** Slow-mo hit-stop on the killing blow, seconds — longer than crit's (0.09) so
   *  the "you DID it" beat lands with weight. Brief, not a long freeze. */
  hitstop: 0.18,
  /** Particles per WAVE in the big multi-burst (two waves: a hot-white bloom flare +
   *  a boss-coloured burst). Bounded by POOL.particles (96). */
  burstCount: 30,
  /** Boss death-POP (render): slower + grander than a trash kill (KILL.popDuration
   *  0.13), scaling the bespoke boss mesh up then collapsing it. */
  popDuration: 0.34,
  popOvershoot: 0.45,
  popUpFrac: 0.3,
} as const;

/** Melee swing. Damage is in TUNING. */
export const MELEE = {
  /** Reach from the player centre, world units. */
  range: 1.7,
  /** Half-angle of the swing arc, radians (~60° each side => 120° arc). */
  halfArc: 1.05,
  /** Render/active window of the swing, seconds. */
  active: 0.1,
  /** Cooldown between swings, seconds. */
  cooldown: 0.38,
  /** Knockback impulse applied to a hit enemy, world units/sec. */
  knockback: 7,
} as const;

export const RIPOSTE = {
  /** Seconds after a dodge to use the counterattack. */
  window: 1.2,
  /** Multiplier on the damage of the next sword swing. */
  damageMult: 2,
  /** Minimum reach of the counterattack, in tiles. */
  radius: 2.5,
} as const;

/** Ranged shot. Damage is in TUNING. */
export const RANGED = {
  /** Projectile speed, world units/sec. */
  speed: 14,
  /** Fire interval, seconds. */
  cooldown: 0.22,
  /** Projectile collision radius, world units. */
  radius: 0.18,
  /** Time before a projectile despawns, seconds. */
  lifetime: 1.2,
  /** Knockback impulse applied to a hit enemy, world units/sec. */
  knockback: 3,
} as const;

/** Ranged-ENEMY projectile (Phase 7.5) — the slow hostile bolt the ranged enemy
 *  fires. Distinct from the player's RANGED shot: slower (dodgeable), its own
 *  pool, its own scarlet sphere visual. Damage is per-enemy (depth-scaled), so
 *  it isn't here. */
export const ENEMY_PROJ = {
  /** Travel speed, world units/sec — well below the player's RANGED.speed (14) so
   *  it reads as "incoming, dodge it". */
  speed: 6.5,
  /** Collision radius, world units. */
  radius: 0.22,
  /** Time before it despawns, seconds (covers fireRange at this speed). */
  lifetime: 2.2,
} as const;

/** Enemy roster (Phase 7.5). Adding a type = a new ENEMY_TYPES entry + an AI fn +
 *  a render figure/colour — no other plumbing. Per-type SIM stats live here;
 *  generic feedback/physics shared by every type lives in ENEMY_COMMON. */
export type EnemyType = 'chaser' | 'armored' | 'ranged' | 'swarmer' | 'bruiser' | 'boss' | 'bossadd';

/** Shared across ALL enemy types (not per-type tuning). */
export const ENEMY_COMMON = {
  /** Hit-flash duration, seconds. */
  flash: 0.08,
  /** Per-second decay factor applied to knockback velocity (exp). */
  knockbackDecay: 0.0001,
  /** Max per-step MOVE as a fraction of a tile (caps the integrated move, NOT the
   *  stored knockback — the impulse still decays naturally over frames). Strictly
   *  < 1 so the single-resolve-per-axis collision (Collision.ts) can never tunnel
   *  a 1-tile wall, even at boss-scale knockback. */
  maxStepTiles: 0.9,
} as const;

export const ENEMY_TYPES = {
  /** The original Phase-2 melee chaser: chase -> telegraph -> strike -> recover. */
  chaser: {
    maxHealth: 40,
    /** Chase speed, world units/sec (slower than the player so kiting works). */
    moveSpeed: 3.3,
    /** Distance at which it stops and begins the telegraph, world units. */
    attackRange: 1.3,
    /** Wind-up before the strike, seconds (the dodge window). */
    telegraph: 0.55,
    /** Strike active window, seconds. */
    strike: 0.12,
    /** Post-strike pause before chasing again, seconds. */
    recover: 0.45,
    /** Damage dealt by a connecting strike. */
    attackDamage: 18,
    /** A strike connects if the player is within this distance at strike time. */
    attackReach: 1.7,
    /** Collision/visual radius, world units. */
    radius: 0.4,
    /** Knockback impulse multiplier (1 = normal mass). */
    knockbackMult: 1,
  },
  /** META PR2 (enemy-dimension UNLOCK): an ARMORED chaser variant. Reuses the chaser
   *  AI verbatim (no switch case → falls through to updateChaser); the variant is
   *  durability + read, NOT new behaviour: ~2.25× HP, a bigger/heavier silhouette
   *  (larger radius, resists knockback), and a metal tint + armored telegraph tell in
   *  the renderer. NOT a directional shield (that's the boss gimmick). Joins the spawn
   *  mix only when config.unlocked has 'armored-chaser' AND depth >= 3 (substitutes a
   *  chaser slot; total count unchanged). All by-feel, playtest-tunable. */
  armored: {
    /** TANKY — ~2.25× the chaser (40) so it eats hits + rewards sustained DPS/burn. */
    maxHealth: 90,
    /** Slightly slower than the chaser (heavy plate); still kiteable. */
    moveSpeed: 3,
    /** Same engagement distance as the chaser. */
    attackRange: 1.3,
    /** Wind-up before the strike, seconds (same readable tell as the chaser). */
    telegraph: 0.55,
    /** Strike active window, seconds. */
    strike: 0.12,
    /** Post-strike pause before chasing again, seconds. */
    recover: 0.45,
    /** Damage dealt by a connecting strike (same as the chaser — armor is DURABILITY,
     *  not more hurt). */
    attackDamage: 18,
    /** A strike connects if the player is within this distance at strike time. */
    attackReach: 1.7,
    /** Bigger silhouette than the chaser (reads heavier). */
    radius: 0.48,
    /** HEAVY — resists knockback (0.6 < 1) so it isn't shoved like a base chaser. */
    knockbackMult: 0.6,
  },
  /** Phase 7.5 ranged sniper: kite to range -> telegraph -> fire a slow bolt ->
   *  cooldown. FRAGILE (low HP) so closing in / sniping kills it fast — the
   *  priority target that justifies the whole player toolkit. All first-guess,
   *  playtest-tunable. */
  ranged: {
    /** LOW — dies in ~1 melee or ~2 ranged hits (chaser is 40). */
    maxHealth: 16,
    /** Kite speed (can't outrun the player, so closing always works). */
    moveSpeed: 3.4,
    /** Standoff distance it holds: kites to this, and FIRES only when at it
     *  (within rangeBand). Closing inside the band makes it back off — that's the
     *  kiting that forces the player to commit (dash/melee) to catch it. */
    preferredRange: 6,
    /** Hysteresis band around preferredRange: the fire window + anti-jitter, world
     *  units. Inside [pref-band, pref+band] it stands and fires; outside it kites. */
    rangeBand: 0.8,
    /** With a wall this close behind it, it stops backing off and fires: a cornered
     *  cultist used to stand idle for as long as the player stayed near. */
    wallGap: 0.15,
    /** Wind-up before each shot, seconds (the clear, dodgeable tell). */
    telegraph: 0.7,
    /** Release window, seconds (the single shot fires once within it). */
    strike: 0.12,
    /** Cooldown after firing before it kites/fires again, seconds. */
    recover: 1.1,
    /** Projectile damage dealt to the player on hit. */
    attackDamage: 12,
    /** Collision/visual radius, world units (slighter than the chaser). */
    radius: 0.33,
    /** Knockback impulse multiplier (1 = normal mass). */
    knockbackMult: 1,
  },
  /** Phase 7.6 swarmer: a FAST, FRAGILE pack that FLOCKS to surround the player
   *  (steer toward player + separate from other swarmers) and LUNGES (a creeping
   *  wind-up followed by a dart). The threat is the
   *  surround + numbers, not durability — fragility is intentional; the lever for
   *  threat is flock pressure, NOT health. All first-guess, playtest-tunable. */
  swarmer: {
    /** VERY LOW — dies to a single ranged or melee hit. Deliberately fragile;
     *  the danger is being encircled, not any one swarmer. */
    maxHealth: 10,
    /** FAST (> chaser/ranged) but still below the player's TUNING.maxSpeed (7),
     *  so the player can always create space. Used as the flock steer magnitude. */
    moveSpeed: 4.6,
    /** Low per-hit damage — pressure comes from the pack, not the individual. */
    attackDamage: 8,
    /** The lunge connects if the player is within this at the dart's strike. */
    attackReach: 1,
    /** Distance at which it commits the lunge (enters the moving wind-up). */
    lungeRange: 2.2,
    /** Wind-up before the dart, seconds, giving the player time to dodge. */
    telegraph: 0.4,
    /** Share of its movement speed at which it creeps during the wind-up. */
    windUpPace: 0.35,
    /** Dart (strike) window, seconds — drives toward the player at lungeSpeed. */
    strike: 0.12,
    /** Brief pause after a lunge before flocking again, seconds. */
    recover: 0.35,
    /** Speed of the committed lunge dart, world units/sec (fast burst). */
    lungeSpeed: 9,
    /** FLOCK separation: push off other swarmers within this radius, world units. */
    sepRadius: 1.2,
    /** Weight of the separation push relative to the pull toward the player. */
    sepWeight: 1.5,
    /** Weight of the pull toward the player. */
    attractWeight: 1,
    /** Collision/visual radius, world units (small — the scuttling silhouette). */
    radius: 0.28,
    /** Knockback impulse multiplier — LIGHT, so KNOCKBACK launches them far (sells
     *  melee crowd-control against a surrounding pack). */
    knockbackMult: 2.2,
  },
  /** The BRUISER — the roster's HEAVY archetype: big, SLOW, high-HP, with a
   *  telegraphed melee SLAM that LUNGES forward on the strike. Distinct from the
   *  armored chaser (fast-tanky, no special attack): the bruiser is slow-tanky-WITH-
   *  a-committed-lunge. Reuses the shared chase→telegraph→strike→recover machine; the
   *  ONLY new behaviour is the lunge (a fixed-direction leap captured at telegraph-
   *  start — dodge ACROSS it, not just back). Rides Heat (heatStatMults at spawn) +
   *  synergy (slow + high-HP = a great burn/crit/chain target). Base roster, depth-
   *  gated (DIFFICULTY.bruiserMinDepth), 1/room cap. All by-feel. */
  bruiser: {
    /** TANKY — a wear-down target, tankier than armored (90); the slow HP sponge that
     *  rewards sustained DPS / burn / chain. */
    maxHealth: 140,
    /** SLOW — well below the chaser (3.3); forces the player to kite it. */
    moveSpeed: 2,
    /** Distance at which it plants + begins the wind-up (a bit further than the
     *  chaser since the slam + lunge reach far). */
    attackRange: 1.9,
    /** Wind-up before the slam, seconds — GENEROUS + readable (the dodge window). A
     *  Heavy is FAIR because you clearly see the big hit coming. */
    telegraph: 0.65,
    /** Slam active window, seconds — the lunge drives over this window. */
    strike: 0.15,
    /** Post-slam pause before chasing again, seconds — LONG: the punish window (the
     *  reward for dodging — hit it while it's vulnerable). */
    recover: 0.8,
    /** HIGH slam damage — respect its space (chaser is 18). */
    attackDamage: 40,
    /** The slam connects if the player is within this at strike time — a short-range
     *  AOE ("don't be near it when it slams"), bigger than the chaser's 1.7. */
    attackReach: 2.2,
    /** Speed of the committed forward LUNGE during the strike, world units/sec — a
     *  readable LEAP (fast over the strike window, collision-clamped by the tail). */
    lungeSpeed: 11,
    /** Collision/visual radius — the BIGGEST non-boss silhouette (the primary "slow
     *  dangerous one" read). */
    radius: 0.6,
    /** HEAVY — barely shoved (lower than armored's 0.6). */
    knockbackMult: 0.4,
  },
  /** Phase 8 BOSS: a bespoke, large, two-phase enemy in the LAST room of every
   *  floor that gates descent. It's a pooled Enemy (reuses damage/clearing/
   *  gating) but its rich behaviour lives in state.boss (see Boss.ts); its
   *  per-attack timings come from the attack table (BOSS), not these fields.
   *  Big radius + high base HP (depth-scaled at spawn). HEAVY (knockbackMult < 1
   *  so it isn't trivially shoved). attackDamage/reach/telegraph here are the
   *  baseline slam the attack table uses. */
  boss: {
    /** Base HP: long enough to see every attack a few times (220 fell in 6 to 9 seconds). Depth-scaled at spawn (NON-sponge: the
     *  gimmick + telegraphs are the test, not the HP; tuned at playtest). */
    maxHealth: 300,
    /** Slow — it holds the arena and rotates its shield; the player circles it. */
    moveSpeed: 2,
    /** Baseline slam damage (depth-scaled at spawn). */
    attackDamage: 14,
    /** Slam connects within this distance at strike time (an AoE-ish reach). */
    attackReach: 2.6,
    /** Big, clear wind-up before a slam, seconds (NON-sponge: very readable). */
    telegraph: 0.9,
    /** Slam active window, seconds. */
    strike: 0.2,
    /** Pause after a slam before the next attack, seconds. */
    recover: 0.8,
    /** Large collision/visual radius (fits minRoom 6 with the room-rect clamp). */
    radius: 1.4,
    /** HEAVY — resists knockback (the boss isn't a swarmer to fling around). */
    knockbackMult: 0.25,
  },
  /** BOSS ADD (Phase 8, gimmick #2) — a weak minion the boss SUMMONS in phase 2.
   *  GLASSY (dies to ~1-2 ranged/pierce hits) and marches STRAIGHT at the player
   *  (no kiting, no flock-surround) so a summoned line rewards PIERCE and can be
   *  thinned at range before it closes. It is PRESSURE, not a second fight: few,
   *  finite, and despawned when the boss dies. Reuses the chaser-style
   *  chase->telegraph->strike->recover melee, with its OWN weak timings/stats. */
  bossadd: {
    /** GLASSY base HP — ~one ranged shot (13) at shallow depth, two when scaled. */
    maxHealth: 12,
    /** Modest march speed (below the player so the line can be kited + pierced). */
    moveSpeed: 3,
    /** Distance at which it stops and telegraphs its melee, world units. */
    attackRange: 1.2,
    /** Wind-up before the strike, seconds (a real, dodgeable tell). */
    telegraph: 0.5,
    /** Strike active window, seconds. */
    strike: 0.12,
    /** Post-strike pause before marching again, seconds. */
    recover: 0.5,
    /** LOW melee damage — the threat is split focus, not the individual add. */
    attackDamage: 8,
    /** A strike connects within this distance at strike time, world units. */
    attackReach: 1.4,
    /** Small collision/visual radius (a minor, scuttling summoned thing). */
    radius: 0.3,
    /** Knockback multiplier — light, so melee shoves them off the boss easily. */
    knockbackMult: 1.6,
  },
} as const;

/** Back-compat alias + the chaser baseline: existing ENEMY.* references (the
 *  chaser AI and tests) read here; per-type tuning lives in ENEMY_TYPES. */
export const ENEMY = { ...ENEMY_TYPES.chaser, ...ENEMY_COMMON } as const;

/** Fixed pool sizes — the hard ceiling on simultaneous entities. */
export const POOL = {
  projectiles: 32,
  enemies: 8,
  /** Ranged-enemy bolts in flight (separate from the player's `projectiles`). */
  enemyProjectiles: 24,
  particles: 96,
  pickups: 16,
  /** Chain-arc bolts visible at once (synergy arc PR3). A maxed chain is ≤3 jumps;
   *  with multishot several can fire in a frame, so a small pool covers a volley. */
  chainArcs: 24,
  /** Golden chests per floor (1-2 spawned; small pool with margin). */
  chests: 4,
} as const;

// ============================================================================
// ENCOUNTERS + DROPS (Phase 5) — within-run only (reset on death; persistence
// is Phase 6). All seeded/deterministic; tuned by hand at playtest.
// ============================================================================

/** Per-room encounter shape. */
export const ENCOUNTER = {
  /** Enemies spawned when a room activates (must be <= POOL.enemies). This is the
   *  BASE (depth-1) count; depth scaling adds to it (see DIFFICULTY). */
  enemiesPerRoom: 3,
  /** Radius (world units) of the spawn ring around a room's centre. */
  spawnSpread: 1.5,
  /** META PR2 — ARMORED-chaser gating. When 'armored-chaser' is UNLOCKED, substitute up
   *  to `armoredPerRoom` chaser slots for the armored variant from depth `armoredMinDepth`
   *  onward (never the leading slot — >= 1 plain chaser always remains; total count
   *  unchanged). Locked / shallower depth → 0 armored → spawns identical to today. */
  armoredMinDepth: 3,
  armoredPerRoom: 1,
  /** BRUISER (the HEAVY) gating — BASE roster (always present, no unlock): substitute up
   *  to `bruiserPerRoom` chaser slots for the bruiser from depth `bruiserMinDepth` onward
   *  (never the leading slot — >= 1 plain chaser remains; total count unchanged). Deeper
   *  than the armored gate (the player needs the toolkit to kite it), and HARD-CAPPED at 1
   *  per room — one Heavy is a threat; it can NEVER swarm (even under Heat-Crowd). Shallower
   *  depth → 0 bruisers → spawns identical to today. By-feel. */
  bruiserMinDepth: 5,
  bruiserPerRoom: 1,
} as const;

/** The kinds of room a floor deals out (see src/game/RoomKinds.ts). */
export const ROOM_KINDS = {
  /** How many rooms of each kind a floor gets, and from which depth. What is left
   *  over stays a plain fight. A floor has about ten rooms, two of them without one. */
  deck: [
    { kind: 'champion', fromDepth: 1, count: 1 },
    { kind: 'ambush', fromDepth: 1, count: 2 },
    { kind: 'nest', fromDepth: 2, count: 1 },
    { kind: 'crossfire', fromDepth: 3, count: 2 },
  ],
  /** Distance of a corner spawn from both walls, world units. */
  cornerInset: 1.1,
  /** How far toward the middle a second enemy in the same corner stands, 0 to 1. */
  cornerStep: 0.35,
  /** Ambush: the later waves as a share of the room's usual count. The next wave
   *  comes when this many enemies are left, so there is no lull. */
  secondWave: 0.7,
  thirdWave: 0.5,
  thirdWaveFromDepth: 5,
  waveWhenLeft: 1,
  minWave: 2,
  /** From this depth every other enemy of a wave is a beetle. */
  lightFromDepth: 2,
  /** A later enemy stands still this long, seconds, so nobody is hit from nowhere.
   *  It never steps out closer to the hero than `waveClear`, world units. */
  waveArrive: 0.7,
  waveClear: 2.6,
  /** Nest: beetles on top of the room's usual count. */
  nestExtra: 2,
  /** Crossfire: the fewest cultists in the corners. */
  minShooters: 2,
  /** Champion: how many usual enemies it stands in for, and what it is worth. */
  championCosts: 2,
  heavyChampionFromDepth: 4,
  championHealth: 2.6,
  championDamage: 1.25,
  /** Drawn this much larger. Its reach and its hit circle stay those of its type. */
  championSize: 1.35,
} as const;

/**
 * Depth-based difficulty scaling (Phase 7c) — the ONE existing enemy type only
 * (no new AI; that's Phase 7.5). Drives off run.depth. Depth 1 = baseline
 * (multipliers = 1.0, count = ENCOUNTER.enemiesPerRoom), so floor 1 is unchanged.
 *
 * Curve (all GENTLE, linear in depth so it's smooth + monotonic, no spikes):
 *   enemiesPerRoom(d) = min(POOL.enemies, base + floor((d-1) * perDepth))
 *   mult(d)           = 1 + (d-1) * perDepthMult
 *
 * "More sometimes, harder sometimes": count rises a LITTLE (every ~2 depths) and
 * caps at the pool, while the stat multipliers carry the ramp afterwards. Tuned
 * for a good run to reach ~depth 5-6 (e.g. depth 5: ~5 enemies, ~1.7x HP, ~1.5x
 * damage, ~1.16x speed). Speed scales SMALL on purpose — fast enemies get unfair
 * quickly. Powerups CARRY across floors (7a), so the player also strengthens with
 * depth; these values are meant to out-scale that GENTLY, not trivially — the
 * knobs Craig tunes from playtest.
 */
export const DIFFICULTY = {
  /** Extra enemies per room per depth (floored). 0.5 => +1 every 2 depths. */
  enemiesPerRoomPerDepth: 0.5,
  /** Enemy max-health multiplier added per depth. */
  healthMultPerDepth: 0.18,
  /** Enemy attack-damage multiplier added per depth. */
  damageMultPerDepth: 0.12,
  /** Enemy move-speed multiplier added per depth (kept small — see above). */
  speedMultPerDepth: 0.04,
  // --- Spawn MIX (Phase 7.5): ranged enemies SUBSTITUTE for chasers within the
  // per-room count (they don't add density — keeps the count curve meaningful).
  // Deterministic count rule (no RNG), so same seed+depth => identical spawns.
  /** First depth a ranged enemy can appear (>= 2 so floor 1 is pure chaser, and
   *  the player learns the chaser + builds a toolkit before the first sniper). */
  rangedMinDepth: 3,
  /** Ranged count at rangedMinDepth. */
  rangedBase: 1,
  /** Additional ranged enemies per depth beyond rangedMinDepth (floored). 0.34 =>
   *  +1 every ~3 floors. Always clamped to leave >= 1 chaser in the room. */
  rangedPerDepth: 0.34,
  // --- Swarmer mix (Phase 7.6): SUBSTITUTE for chasers too, filling slots LEFT
  // after chasers (>=1) and ranged. Deterministic, no RNG. POOL.enemies stays 8.
  /** First depth a swarmer can appear (4 => the player meets types one at a time:
   *  chaser @1, ranged @3, swarmer @4). All three can share a room from depth 4. */
  swarmerMinDepth: 4,
  /** Swarmer count at swarmerMinDepth. */
  swarmerBase: 2,
  /** Additional swarmers per depth beyond swarmerMinDepth (floored). 0.5 => +1
   *  every 2 floors. Clamped so chasers + ranged + swarmers leave >= 1 chaser. */
  swarmerPerDepth: 0.5,
  // --- Boss (Phase 8): HP/damage reuse the mult curves above; these add the
  // boss-specific depth rules. Shallow bosses are a gentle teach (single phase);
  // the two-phase escalation arrives deeper.
  /** First depth the boss runs TWO phases (escalate at 50% HP). Below it the boss
   *  is single-phase (never escalates) — a lighter teaching fight. */
  bossTwoPhaseMinDepth: 3,
} as const;

/**
 * META LAYER 3 — HEAT (player-authored challenge). Each modifier is a pure RunConfig
 * input the sim multiplies into an EXISTING difficulty value (base rank 0 = identity =
 * today exactly — the regression floor). Heat hardens the WORLD, never the player
 * (power-neutral, inverted). FAIR-not-cheap: these raise the skill demand (still fully
 * dodgeable/survivable), never add unavoidable punishment. All by-feel; tune on replay.
 */
export const HEAT = {
  /** WIN-DEPTH W — reaching depth W (deepestDepth >= W) is the "win" that unlocks the
   *  Heat system + records highestHeatWin. ⚠️ The descent was ENDLESS — this is the
   *  FIRST win-line ever, UNVALIDATED. THE #1 by-feel tune target: does reaching 8 feel
   *  like an achievement or a slog? Craig validates by playing to 8; if it's a slog it
   *  drops (one constant). */
  unlockDepth: 8,
  /** Enemy ATTACK-DAMAGE added per Hard Labor rank (×: 1 + rank × this). */
  hardLaborPerRank: 0.15,
  /** Enemy MOVE-SPEED added per Swift Death rank. Kept small (speed compounds harder). */
  swiftDeathPerRank: 0.1,
  /** Enemy MAX-HEALTH added per Thick Skin rank. */
  thickSkinPerRank: 0.2,
  /** Extra enemies/room per Crowd rank (added to enemiesPerRoomForDepth). */
  crowdPerRank: 1,
  /** Max ranks per modifier (the menu stepper ceiling). */
  maxRankStat: 3, // Hard Labor / Swift Death / Thick Skin
  maxRankCrowd: 2, // Crowd (the riskiest — fewer ranks)
  /** Heat points each rank is worth (the menu total). */
  heatPerRankStat: 1,
  heatPerRankCrowd: 2,
  /** Short Fuse / Shield Wall are on-or-off rules: one rank, worth 2 Heat. */
  maxRankRule: 1,
  heatPerRankRule: 2,
  /** SHORT FUSE — an enemy at or below this share of the health its kind has on this floor lights up. */
  fuseBelow: 0.35,
  /** SHORT FUSE — seconds a lit enemy runs at the hero before it bursts (the ring shows this long). */
  fuseSec: 1.5,
  /** SHORT FUSE — a lit enemy's run speed (below the hero's 7, so the hero leaves its reach on foot). */
  fuseSpeed: 5,
  /** SHORT FUSE — burst radius; the floor ring is drawn at this radius. */
  fuseReach: 2.2,
  /** SHORT FUSE — burst damage at depth 1 (a ghoul's blow); scaled by damageMultForDepth and Hard Labor. */
  fuseDamage: 18,
  /** ⚠️ CROWD CLARITY CAP — enemies/room never exceed this (readability + below the
   *  shared POOL.enemies of 8). Bounds the one count-based modifier up front. */
  maxEnemiesPerRoom: 7,
  /** highestHeatWin threshold that unlocks fireRate via the Heat path (the L3→L1 proof:
   *  an ALTERNATE route to the 30-wildfire-kill grind). */
  fireRateRewardHeat: 2,
} as const;

/** Descent rules for the stairs that open in the boss room when the boss dies. */
export const DESCENT = {
  /** Maximum player-to-stairs distance (world units) that counts toward the wait. */
  contactRadius: 0.9,
  /** Seconds on the open stairs before they take the hero down. */
  holdSec: 0.6,
  /** Deterministic next-floor seed stride: nextSeed = seed + stride*depth
   *  (32-bit, via Math.imul). The golden-ratio constant, as used by dropSeed. */
  seedStride: 0x9e3779b9,
  /** Floor-TRANSITION reveal (juice): a brief downward wipe that COVERS the floor
   *  swap — the cover is at full opacity the first frame the new floor would paint
   *  (so the swap is never shown uncovered: cover, not trail), then the dark sweeps
   *  DOWNWARD off the new floor over `revealSec`. Render/app-layer only (HUD overlay
   *  driven by the seed change); the sim/floor-load is unchanged. Reduce-motion
   *  swaps the directional wipe for a plain opacity fade. Seconds. */
  revealSec: 0.4,
  /** Descend FLOURISH: a violet (stairs-coloured) particle burst at the new-floor
   *  spawn as you arrive, flaring through the bloom under the receding cover. */
  burstCount: 20,
} as const;

/** Descent-stairs VISUALS (render-only; no gameplay effect). */
export const STAIRS = {
  /** Floor ring radius / tube, world units. */
  ringRadius: 0.7,
  ringTube: 0.12,
  /** Ring height above the floor, world units. */
  ringHeight: 0.06,
  /** Progress disc radius and height above the floor, world units. */
  discRadius: 0.58,
  discHeight: 0.04,
  /** Scale-pulse amplitude + speed (rad/s) so the active exit throbs. */
  pulseAmp: 0.12,
  pulseRate: 4,
  /** Translucency of the floor ring. */
  ringOpacity: 0.9,
  /** Billboarded "DESCEND" glyph height above the floor + on-screen size. */
  glyphHeight: 1.6,
  glyphSize: 1.1,
} as const;

export const ALTAR = {
  /** First floor that can hold an altar after the unlock. */
  fromDepth: 2,
  /** Distance from the centre that counts as standing on the altar. */
  radius: 0.9,
  /** Seconds the hero must stay within reach to trade. */
  holdSec: 1.2,
  /** Offset for altar placement and offers, independent of other floor rolls. */
  seedOffset: 0x7f4a7c15,
  /** Height of the stone above the floor. */
  stoneHeight: 0.14,
  /** Thickness of the glowing rim on the stone. */
  rimTube: 0.05,
  /** Gap above the stone to keep the progress disc from flickering. */
  discLift: 0.01,
  /** Segments around the stone, rim and progress disc. */
  segments: 32,
  /** Cross-section segments in the glowing rim. */
  rimSides: 8,
  /** Rim brightness before a deal is available. */
  dimGlow: 0.24,
  /** Brightness variation while a deal is available. */
  pulseAmp: 0.25,
  /** Speed of the rim pulse in radians per second. */
  pulseRate: 4,
  /** Sparks released when a trade goes through. */
  burstCount: 18,
} as const;

/** GOLDEN CHESTS (risk/reward loot). A chest spawns in 1-2 non-spawn, non-boss rooms
 *  per floor; opening it (contact, only once the room is CLEARED) pops TWO linked
 *  pickups — walk over one, the other vanishes (the spatial 1-of-2 choice). PR1 =
 *  always loot; PR2 adds the mimic roll. All by-feel. */
export const CHEST = {
  /** Chests per floor (inclusive range, picked per seed). */
  minPerFloor: 1,
  maxPerFloor: 2,
  /** Open reach by contact, world units (added to PLAYER.radius). */
  openReach: 0.7,
  /** Spatial offset of each of the 2 popped pickups from the chest centre, world
   *  units. The pair is spread PERPENDICULAR to the player's approach (see
   *  Chest.popLoot), so both land equidistant off to the sides — neither in the
   *  player's path. MUST exceed the collection reach (PICKUP.radius + PLAYER.radius
   *  = 0.85) so neither pick is in range at spawn regardless of approach (the
   *  position half of the instant-collect fix; PICKUP.spawnGrace is the timing half). */
  pickupOffset: 1.2,
  /** Spark burst emitted on opening (the lid-pop tell). */
  openBurst: 18,
  // --- MIMIC (PR-C): a chance the chest is a MIMIC — a strong enemy bursts out. ---
  /** Chance an opened chest is a MIMIC instead of loot (seeded chestRng). By-feel:
   *  frequent enough to make every chest a real gamble, rare enough they're usually
   *  worth opening. */
  mimicChance: 0.22,
  /** Mimic = a buffed CHASER: HP × this (over the depth-scaled HP) + damage × the
   *  next. NORMAL speed (you're locked in — a fast mimic would be unfair): a tanky
   *  "uh oh", not a speedster. */
  mimicHpMult: 2.5,
  mimicDamageMult: 1.25,
  /** Telegraph window, seconds: the mimic spawns STUNNED (AI frozen, can't damage)
   *  for this long while the chest wobbles + bursts — a fair beat to react. After it
   *  expires the mimic's normal chase + attack-telegraph apply. Also the render
   *  wobble duration. */
  wobbleDuration: 0.35,
  // --- RENDER (render-only): a beveled chest = a BASE box + a hinged LID + trim band
  //     + a front clasp, gold with an emissive "treasure" glow. ---
  /** Footprint (width/depth) of the chest body, world units. */
  bodySize: 0.7,
  /** Base box height, world units. */
  baseHeight: 0.42,
  /** v2 DOMED lid: a faceted half-barrel (a cylinder laid on its side along the chest
   *  width) — the curved silhouette is the #1 chest cue. radius = how tall the dome
   *  rises above the seam; segments = facet count (low-poly, matches the iso look). */
  lidRadius: 0.26,
  lidSegments: 12,
  /** v2 dark-METAL banding/lock (two-tone): vertical front STRAPS (width, x-inset from
   *  centre, how far they stand proud of the face) + the seam band + a front LOCK. */
  strapWidth: 0.1,
  strapInset: 0.22,
  strapProud: 0.04,
  /** Hover baseline (chest centre height above the floor) + bob amplitude/rate. */
  bodyHeight: 0.35,
  bobAmp: 0.05,
  bobRate: 3,
  /** Gentle idle SWAY (rotation oscillation, radians + rate) — reads as a chest
   *  beckoning, not a spinning coin. Stilled when reduce-motion is on. */
  swayAmp: 0.12,
  swayRate: 1.6,
  /** Emissive glow: base intensity + an idle PULSE (amplitude/rate) so the unopened
   *  chest says "valuable, come get me". The pulse stills on reduce-motion; the base
   *  glow stays (it's not motion). */
  emissive: 0.4,
  trimEmissive: 0.12,
  glowPulseAmp: 0.22,
  glowPulseRate: 2.2,
  /** THE OPEN MOMENT (render-only, frame-diffed off the sim `opened`): the lid flings
   *  open over `openDuration` seconds to `lidOpenAngle` radians, with a brief scale
   *  POP — anticipation (closed+glowing) -> pop (lid+burst) -> reveal (the 2 picks).
   *  MIMIC-READY: PR-C adds a sim wobble signal that the renderer plays here BEFORE
   *  the lid opens (the structure — group + hinged lid pivot — already supports it). */
  openDuration: 0.45,
  lidOpenAngle: 2.2,
  openPopScale: 0.15,
  /** MIMIC burst (render-only): while the chest is mimic-fighting (the wobbleDuration
   *  tell), it SHAKES — position jitter (world units) + a rotation buzz (radians) —
   *  then hides, revealing the (stunned) mimic. Stilled under reduce-motion. */
  wobbleAmp: 0.07,
  wobbleRot: 0.22,
  wobbleFreqX: 0.05,
  wobbleFreqY: 0.07,
  wobbleFreqRot: 0.06,
} as const;

/** Within-run drops. Health + seven powerups: four LEVELED weapon tracks (Phase 9:
 *  melee, ranged, pierce, knockback — stack to tier III) and three binary DASH
 *  toggles (extra-charge, faster-recharge, dash-strike). Reset on death. */
export const DROP = {
  /** Chance a slain enemy drops anything (seeded roll). Tuned DOWN from 0.45 —
   *  drops were too frequent (every kill rolls: regular enemies + the boss +
   *  player-killed adds). By-feel; re-tune on replay. */
  chance: 0.3,
  /** Of the drops that happen, the share that are HEALTH (rest = a powerup, picked
   *  by the weighted roll — see Pickup.rollDrop). Raised 0.6 -> 0.78 -> 0.85: GOLDEN
   *  CHESTS (#70) AND the meta lean are now the deliberate powerup/effect sources, so
   *  the FLOOR leans further toward health and floor powerups get rarer still (the
   *  ~0.22 powerup branch -> ~0.15) — they stop doubling up with chests + the lean.
   *  By-feel; re-tune on replay. */
  healthShare: 0.85,
  /** Suppress a rolled HEALTH drop when the player is at/above this fraction of
   *  max HP — a health pickup at (near-)full just clamps to max, so spawning one
   *  is useless litter that reads as drop spam. The roll still happens (seed-
   *  deterministic); only the SPAWN is skipped (see Encounter.rollAndSpawnDrop).
   *  Makes health drops appear when you actually need them. By-feel. */
  healthSuppressAboveFrac: 0.9,
  /** Phase 9 SCARCITY — per-level ACCEPTANCE probability for a rolled POWERUP,
   *  indexed by the player's CURRENT level in that track (the level you'd advance
   *  FROM). Reaching tier III is EARNED without a stingy entry: 0->I always (entry
   *  quick), I->II 60%, II->III 30%, already-maxed (3) 0% (reject — no wasted
   *  drop). Binary powerups read as level 0 (unowned) or max (owned), so an owned
   *  repeat is rejected too. A reject = no spawn (post-roll filter beside the
   *  health suppression). Replaces the decay idea; by-feel. */
  powerupAcceptByLevel: [1.0, 0.6, 0.3, 0.0],
  /** SYNERGY ARC — drop WEIGHTING (decision D). The powerup roll is no longer
   *  uniform: each kind is picked in proportion to its weight. Stat-tracks (melee,
   *  ranged, pierce, knockback, extraCharge, fasterRecharge, dashStrike) use
   *  trackWeight; on-hit EFFECT axes (lifesteal, + future burn/chain/crit) use the
   *  smaller effectWeight, so effects are UNCOMMON / build-defining rather than
   *  common stat top-ups. ORTHOGONAL to powerupAcceptByLevel: weight = how often a
   *  KIND is picked; acceptance = whether a top-up at the current level spawns.
   *  By-feel — re-tune as more effects join the pool. */
  trackWeight: 1,
  effectWeight: 0.4,
  /** META LAYER 2 — RUN-START LEAN: the drop-weight MULTIPLIER applied to the run's
   *  chosen lean kind (config.runStart) in rollDrop's weighted walk. >1 = that kind is
   *  rolled more often (the Hades "persuade" — a steered build DIRECTION). POWER-NEUTRAL:
   *  it shifts WHICH kind is picked, never the drop COUNT (the walk consumes one rng draw
   *  either way) — so the difficulty curve is unchanged, only the distribution. By-feel. */
  leanWeightMult: 3,
  /** HP a health pickup restores (capped at max). */
  healAmount: 30,
  /** Knockback impulse a KNOCKBACK-melee hit applies (world units/sec). Much
   *  stronger than the base MELEE.knockback shove so the upgraded swing reads as
   *  a launcher — the behaviour change is felt, not a subtle stat nudge. (Now the
   *  tier-I force in KNOCKBACK_LEVELS — kept here for back-reference.) */
  meleeKnockback: 18,
} as const;

// ============================================================================
// ESCALATING POWERUPS (Phase 9). Each weapon stat has LEVELS 0..3 (cap III). LEVEL
// 0 IS THE NO-POWERUP BASE — an un-upgraded run is byte-identical to before. Each
// array is indexed by level (length 4). Per the no-magic-numbers rule, melee
// damage scales as a MULTIPLIER over TUNING.meleeDamage so the ?debug slider still
// drives the base at every level; ranged keeps TUNING.rangedDamage per shot and
// escalates the COUNT instead.
// ============================================================================
/** MELEE level → damage multiplier (over TUNING.meleeDamage) + reach/arc growth.
 *  Default slider (34) yields 34 / 51 / 68 / 85 damage. Reach + arc only widen at
 *  the cap (III) so the top tier visibly swings bigger, not just harder. */
export const MELEE_LEVELS = {
  damageMult: [1, 1.5, 2, 2.5],
  /** MELEE.range multiplier per level (cap III reaches further). */
  reachMult: [1, 1, 1, 1.18],
  /** MELEE.halfArc multiplier per level (cap III sweeps wider). */
  arcMult: [1, 1, 1, 1.18],
} as const;

/** RANGED level → number of projectiles per shot (a spread). Level 0 = 1 (single
 *  shot, unchanged); each level adds one. Damage stays TUNING.rangedDamage/shot —
 *  the COUNT is the escalation (crowd DPS + pierce synergy). */
export const RANGED_LEVELS = {
  shots: [1, 2, 3, 4],
  /** Angle between neighbouring shots, radians. Small enough that the middle pair of an
   *  even count still hits what the player aims at from across a room: with a wider
   *  fan the first RANGED level sent both its shots past the target. */
  stepAngle: 0.1,
} as const;

/** META PR2 (track-dimension UNLOCK): FIRE-RATE level → ranged shot-cooldown multiplier.
 *  Level 0 = ×1 (RANGED.cooldown unchanged — base runs fire exactly as today); higher
 *  levels shorten the interval (III ≈ 40% faster). A genuinely NEW axis: fire rate was
 *  fixed (only RANGED_LEVELS' shot COUNT scaled). POWER-NEUTRAL re: meta — meta only
 *  UNLOCKS the option; it's an in-run track re-earned via pickups, reset on death, capped
 *  III, exactly like the others. By-feel, playtest-tunable. */
export const FIRE_RATE_LEVELS = {
  cooldownMult: [1, 0.85, 0.72, 0.6],
} as const;

/** PIERCE level → MAX DISTINCT ENEMIES a bolt damages before it despawns. Level 0
 *  = 1 (first-hit-stops, no pierce — unchanged); I = 2, II = 3, III = Infinity
 *  (the pre-Phase-9 infinite pass-through, now the cap). The reframing of "more
 *  pierce" as a counted resource IS the escalation axis (pass-through was maxed). */
export const PIERCE_LEVELS = {
  maxHits: [1, 2, 3, Infinity],
} as const;

export const KNOCKBACK_LEVEL_2_FORCE = 26;
export const KNOCKBACK_LEVEL_3_FORCE = 34;

/** KNOCKBACK level → melee shove force (world units/sec). Level 0 = MELEE.knockback
 *  (base, unchanged); I = the old powerup force (DROP.meleeKnockback), II/III grow.
 *  PR1 scales FORCE only — stun (II) + AoE (III) land in PR2 on top of these. */
export const KNOCKBACK_LEVELS = {
  force: [MELEE.knockback, DROP.meleeKnockback, KNOCKBACK_LEVEL_2_FORCE, KNOCKBACK_LEVEL_3_FORCE],
  /** PR2: STUN duration (seconds) applied on a melee knockback hit at level >= 2.
   *  Flat for II + III (III's extra is the AoE, not a longer stun). Long enough to
   *  open space / make the enemy miss a beat, short enough not to perma-lock.
   *  By-feel. Bosses are stun-immune (never set). */
  stunDuration: 0.25,
  /** PR2: level-III AoE radius (world units) from the player centre — a shockwave
   *  slightly wider than the swing (MELEE.range 1.7) that shoves + stuns ALL
   *  in-range enemies (out-of-arc ones take NO damage — crowd-control). By-feel. */
  aoeRadius: 2.5,
} as const;

/** DEFENSIVE TRACKS — the in-run defensive build axis (BASE pool) filling the all-offense
 *  powerup gap. POWER-NEUTRAL by the finite pool: you level defense INSTEAD of offense
 *  (the can't-max-both guardrail), so it's a LEAN, not added power. Both reset to 0 on
 *  death and carry across descent, like every track. */
export const DEFENSE = {
  /** DAMAGE-REDUCTION per level (LINEAR, not compounding): incoming damage is scaled by
   *  (1 − drPerLevel × drLevel). Capped by POWERUP_MAX_LEVEL (3) → max 24% at tier III —
   *  a meaningful lean, never an off-switch. Applied in damagePlayer AFTER Heat's spawn-time
   *  damage scaling, so it mitigates the Heat-boosted hit (the natural order, no special-case). */
  drPerLevel: 0.08,
  /** MAX-HP per level: playerMaxHealth = PLAYER_COMBAT.maxHealth + hpPerLevel × hpLevel →
   *  +45 at tier III (100 → 145). On gain the added amount is also healed onto current HP so
   *  it's felt immediately (mirrors the extra-charge refill). */
  hpPerLevel: 15,
} as const;

/** Hard cap on every powerup level (tier III). applyPickup clamps to this. */
export const POWERUP_MAX_LEVEL = 3;

/** Pickup tuning. */
export const PICKUP = {
  /** Touch-collection radius, world units. */
  radius: 0.45,
  /** PRESENTATION GRACE (seconds) a pickup is VISIBLE but NOT yet collectable after
   *  spawn. Set ONLY on GOLDEN-CHEST picks (see Chest.popLoot) so the spatial 1-of-2
   *  CHOICE always presents before either can be grabbed — even if the player is
   *  parked on a pick. Floor drops get 0 (instant-grab on walk-over, as before). The
   *  geometry-independent guard against the #70 instant-collect (contact-open puts a
   *  pick in collection range at spawn). By-feel. */
  spawnGrace: 0.4,
  /** Visual size (render), world units. */
  size: 0.35,
  /** Hover height above the floor (render), world units. */
  height: 0.5,
  /** Hover bob amplitude + speed (render-only). */
  bob: 0.12,
  bobRate: 3,
  /** Y-axis spin speed (radians per ms), render-only. */
  spinRate: 0.002,
  /** RENDER-ONLY: extra scale a pickup pulses to while its spawnGrace is counting
   *  down — the brief "presenting / choose one" beckon on GOLDEN-CHEST picks before
   *  they become collectable. 0 = no swell. By-feel. */
  presentPulse: 0.4,
  /** RENDER-ONLY: pulse speed (radians per ms) during spawnGrace. By-feel. */
  presentPulseRate: 0.012,
  /** Floating type-icon (cross / arrow / burst) sprite size, world units. */
  iconSize: 0.7,
  /** Height of the floating icon above the pickup cube, world units. */
  iconOffset: 0.6,
} as const;

/** On-collect floating toast ("+HP" / "PIERCE" / "KNOCKBACK") — render-only
 *  feedback so the player learns what they grabbed. Pooled sprites that rise
 *  and fade. */
export const TOAST = {
  count: 8,
  /** Toast height (world units); width follows the texture aspect. */
  size: 0.9,
  /** Rise speed, world units per second. */
  rise: 1.8,
  /** Lifetime, seconds. */
  lifetime: 0.9,
  /** Initial height above the collected pickup, world units. */
  startOffset: 0.8,
} as const;

/**
 * PICKUP POP (juice, render-only) — on the collect frame-diff (active true→false +
 * collected) the pickup mesh plays a brief kind-coloured pop (a quick scale-overshoot-
 * then-collapse, like the kill-pop, + an emissive flare that fades) instead of an
 * instant hide. ⚠️ Deliberately SUBTLE — a powerup collect ALSO fires the rising toast
 * (co-located) + the HUD chip flare, so the pop must be a PUNCTUATING accent that
 * LAYERS with them, not a showy burst that competes at the same spot. For health
 * pickups (no chip, toast-only) it's the main punchy collect cue. Gated by reduce-motion
 * (the scale-up is motion → stilled to a brief emissive flash, which is INFORMATION).
 */
export const PICKUP_POP = {
  /** On-collect pop duration, seconds. SHORT (a quick accent, not a lingering burst). */
  popDuration: 0.2,
  /** Peak overshoot above full size during the up-phase (subtle on purpose). */
  popOvershoot: 0.5,
  /** Fraction of the duration spent popping UP before the collapse to 0. */
  popUpFrac: 0.35,
  /** Emissive intensity at the pop's peak (fades back to VFX.pickupEmissive) — the
   *  flare that reads even under reduce-motion (where the scale is gated). */
  flashEmissive: 2.6,
} as const;

/**
 * WILDFIRE discovery cue (juice, render-only) — the ONE invisible synergy that lacks
 * its own world tell: burn × chain (fire SPREAD by a chain arc, finishing an enemy).
 * The first wildfire kill of a run (state.run.wildfireKills 0→1) flashes a one-shot,
 * world-space "WILDFIRE!" label at the kill — teaching the combo ONCE, then quiet (a
 * burn+chain build triggers it constantly; re-armed on run reset). World-space (not a
 * HUD element) so it reads at the combo location, never fills the screen, and can't
 * shift the HUD baseline. Reduce-motion keeps the label (info) + fade, gates the rise.
 */
export const WILDFIRE_CUE = {
  /** Lifetime of the one-shot label, seconds (fade-in / hold / fade-out within this). */
  lifetime: 1.4,
  /** Rise speed, world units per second (gated under reduce-motion — fade only). */
  rise: 1.2,
  /** Initial height above the wildfire kill, world units. */
  startOffset: 1.0,
  /** Label height (world units); width follows the texture aspect. */
  size: 1.1,
  /** Fraction of lifetime spent fading IN (quick reveal). */
  fadeInFrac: 0.15,
  /** Fraction of lifetime at which fade-OUT begins (hold ends). */
  fadeOutStart: 0.65,
} as const;

/** Locked-door barrier visuals (render-only). */
export const BARRIER = {
  /** Pooled barrier boxes (>= max doorway cells of any single room). */
  renderMax: 48,
  /** Translucency of the barrier. */
  opacity: 0.62,
  /** Bar height, thickness and distance from the cell centre (in tiles). */
  height: 0.95,
  barRadius: 0.06,
  barOffset: 0.25,
  /** Thickness of the thin lit floor patch the bars stand on, world units. */
  patchThickness: 0.02,
} as const;

/** Hit-spark particles (pure, deterministic spread — no RNG in the sim). */
export const PARTICLE = {
  lifetime: 0.4,
  speed: 5,
  /** Per-step drag multiplier (sim runs at fixed SIM_DT). */
  drag: 0.9,
  /** Particles emitted per enemy hit. */
  hitCount: 7,
  /** Directional HIT spray cone (juice PR-2), radians (~120°). The hit burst fans
   *  AWAY along the knockback vector (sparks fly off the impact side) instead of a
   *  uniform ring, so a hit reads "struck FROM the player". Wide enough not to look
   *  sparse, narrow enough to read directional. By-feel. */
  hitSpread: 2.1,
  /** Particles emitted on a CRIT hit (synergy arc PR4) — a bigger burst (≈2× the
   *  normal hit) so a crit READS as a crit, not just more damage. */
  critCount: 16,
  /** Particles emitted on enemy death. */
  deathCount: 16,
  /** "Whiff" sparks emitted when a dash dodges a hit (the dodge burst). */
  dodgeCount: 12,
} as const;

/**
 * KILL feel (juice PR-1) — a kill should read as "enemy DIES", not "enemy
 * vanishes". Two parts:
 *  - the DEATH POP (render-only): on the active→false frame-diff the figure plays
 *    a fast scale-overshoot-then-collapse-to-0 instead of an instant hide. FAST +
 *    small so a dead enemy's pop never occludes a live threat behind it. Gated by
 *    reduce-motion (the pop is motion — stilled to an instant hide; the colored
 *    burst, which is INFORMATION, stays).
 *  - the death BURST tint (sim-side, deterministic): the burst is coloured to the
 *    dead enemy's body hue (see ENEMY_DEATH_TINT) so a kill reads "THAT enemy
 *    died" instead of the uniform white hit-spark, and the bright hue flares
 *    through the bloom (PR-C). NO per-kill screen shake (a swarm would rattle into
 *    nausea + lose telegraphs — shake stays for player-hit / boss-death).
 */
export const KILL = {
  /** Death-pop duration, seconds. SHORT so it never lingers/occludes (<150ms). */
  popDuration: 0.13,
  /** Peak overshoot above full size during the up-phase (0.35 = +35%). */
  popOvershoot: 0.35,
  /** Fraction of the duration spent popping UP before the collapse to 0. */
  popUpFrac: 0.32,
} as const;

/**
 * SPAWN scale-IN (juice, render-only) — an enemy SCALES in (0→full) on the
 * active false→true frame-diff instead of popping in at full size. FAST + ease-out
 * so most of the size lands in the first couple frames: the enemy reads as
 * present-and-incoming instantly, so the scale-in NEVER hides a threat (a telegraph
 * wind-up is a separate, longer, GROWING tell that still reads). Gated by
 * reduce-motion (instant full size — the scale-in is pure motion).
 */
export const SPAWN = {
  /** Enemy spawn scale-in duration, seconds (~9 frames @60). */
  scaleInDuration: 0.15,
} as const;

/**
 * Per-enemy-type DEATH-BURST tint (sim tags each death particle; the renderer maps
 * it to a shared material). Each is the type's BODY hue LIFTED toward white — so it
 * reads as that enemy's colour (identity/clarity) while being bright enough to
 * FLARE through the bloom. Plain hex numbers (no three/DOM) → the pure sim can read
 * them deterministically. Tint 0 elsewhere = the default white spark (hits/dodge).
 */
export const ENEMY_DEATH_TINT: Record<EnemyType, number> = {
  chaser: 0xff8095, // bright pink-red (body 0xff4466)
  armored: 0xc8d4e6, // bright steel (body 0x9aa6b8)
  ranged: 0xff5570, // bright crimson (body 0xcc1133)
  swarmer: 0xff8a55, // bright vermilion (body 0xff4422)
  bruiser: 0xc77add, // bright bruise-purple (body 0x8a4a9c)
  boss: 0xff5a72, // bright maroon-red (body 0x7a1020) — boss death juiced later
  bossadd: 0xffb066, // bright ember (body 0xff8a3c)
};

/** CHAIN-arc bolt render (synergy arc PR3). Cosmetic-in-sim like particles: the sim
 *  spawns an arc segment (endpoints + a timer), the renderer draws + fades a line. */
export const CHAIN_ARC = {
  /** How long an arc bolt stays visible, seconds (a brief flash). */
  lifetime: 0.18,
  /** Y height the line is drawn at (world units), so it reads above the floor. */
  height: 0.6,
} as const;

/** CHEST CHOICE legibility (render-only): a tether LINE between the two paired picks
 *  + a "CHOOSE ONE" billboard above their midpoint, so the pick-1-of-2 reads
 *  UNMISTAKABLY as a choice (not "collect both"). Driven purely by existing sim state
 *  (two active pickups sharing a pairId); when the choice resolves the pair is gone and
 *  these vanish automatically. NO sim coupling. */
export const CHEST_CHOICE = {
  /** Y height the tether line is drawn at (world units) — at the pickups' hover band. */
  linkHeight: 0.5,
  /** Base opacity of the tether line. */
  linkOpacity: 0.7,
  /** The in-world prompt. The game mostly avoids text; this is the justified exception. */
  labelText: 'CHOOSE ONE',
  /** Billboard label height (world units) and its lift above the pair midpoint. */
  labelSize: 0.55,
  labelHeight: 1.35,
  /** Opacity pulse (rad/ms) + floor — a gentle breathe drawing the eye to the choice.
   *  STILLED under reduce-motion (held at full opacity, no pulse). */
  labelPulseRate: 0.005,
  labelPulseMin: 0.6,
} as const;

/** Screen shake decay window, seconds (magnitude is TUNING.shake). */
export const SHAKE = {
  duration: 0.25,
} as const;

/**
 * Fake blob shadows (lighting PR-B) — a flat, soft-edged dark disc laid on the
 * floor under each floating entity for GROUNDING + depth. NOT a real shadowMap
 * (that's the mobile-perf killer: a depth pass + PCF per light, scaling with
 * entity count). Each blob is one pooled transparent quad sharing a single
 * radial-alpha texture + one CircleGeometry — near-zero cost, no render pass, no
 * light interaction. COSMETIC: follows the rendered position only, adds no sim
 * state. Subtle by design (soft, semi-transparent) so it grounds an entity
 * WITHOUT muddying it — the entity stays the brightest thing on the floor.
 * All static (position-only, no pulse) → no reduce-motion gating. By-feel dials.
 */
export const BLOB = {
  /** Height above the floor (floor plane y=0, grid y=0.01) — just clear of both
   *  to avoid z-fighting. */
  y: 0.02,
  /** Circle tessellation (cheap; a disc needs little). */
  segments: 24,
  /** Radial-alpha texture: fraction of the radius held at near-full alpha before
   *  the soft falloff begins (a soft core, not a hard ring). */
  coreStop: 0.35,
  /** Alpha at the core stop (centre is 1; edge is 0). */
  coreAlpha: 0.85,
  /** Per-entity disc radius (world units) + peak opacity. Radii track each
   *  silhouette's footprint; opacities stay subtle so a blob never out-reads its
   *  entity. Boss is broad; pickups small (they float — the blob grounds them). */
  player: { radius: 0.55, opacity: 0.34 },
  enemy: { radius: 0.5, opacity: 0.3 },
  boss: { radius: 1.7, opacity: 0.4 },
  pickup: { radius: 0.32, opacity: 0.22 },
} as const;

/** Render-only VFX dimensions (no gameplay effect). */
export const VFX = {
  /** Dash afterimage count. */
  trailLength: 6,
  /** Height above the floor for projectiles / sparks, world units. */
  projectileHeight: 0.55,
  /** The hero's crossbow bolt, drawn along its flight. */
  boltLength: 0.6,
  boltWidth: 0.13,
  /** Hit-spark cube size, world units. */
  particleSize: 0.12,
  particleHeight: 0.5,
  /** Glow of a whole-figure state, in the state's own colour: the hero's dash
   *  i-frames, a burning enemy, a boss that deflects or staggers. */
  invulnEmissive: 0.85,
  /** Glow of a wind-up, a stun or a freeze: softer, the pose tells the rest. */
  stateEmissive: 0.28,
  /** Scale-pulse amplitude during i-frames / a dodge (a subtle "powered" throb). */
  invulnPulse: 0.14,
  /** Scale-pulse speed during i-frames / a dodge, radians per second. */
  invulnPulseRate: 16,
  /** Emissive intensity at the peak of a successful-dodge confirmation flash. */
  dodgeEmissive: 1.3,
  /** Dash trail afterimage peak opacity. */
  trailOpacity: 0.35,
  /** Enemy telegraph max scale boost (1 + this at full wind-up). */
  telegraphScale: 0.2,
  /** Stunned-enemy "dazed" sway: rotation.z amplitude (radians) + rate (per-ms for
   *  performance.now()). Render-only feel for the Phase 9 PR2 stun tell. */
  stunSwayAmp: 0.22,
  stunSwayRate: 0.018,
  /** Melee arc indicator Y position above the floor, world units. */
  meleeArcHeight: 0.05,
  /** Melee arc indicator peak opacity. */
  meleeArcOpacity: 0.5,
  /** CRISP hit-flash PEAK emissive (juice PR-2): the enemy flashes brightest at the
   *  impact instant then decays fast (quadratic) to rest over the flash
   *  window — a sharp, bloom-flaring punch instead of a flat white hold. Brief by
   *  design (clarity): it's the impact frame, not a wash. */
  hitFlashPeak: 1.2,
  /** CRIT-flare PEAK emissive (juice PR-3): brighter/hotter than a normal hit so a
   *  crit is SEEN — a strong gold (PALETTE.crit) bloom flare on the crit-struck enemy
   *  for CRIT.flashDuration, then it falls back to the normal hit-flash decay. Damped
   *  to hitFlashPeak under reduce-motion (a photosensitivity courtesy). */
  critFlashPeak: 2,
  /** Emissive intensity of pickup meshes. */
  pickupEmissive: 0.8,
} as const;

/**
 * How the figures move and catch the light (render-only). Their shapes are drawn
 * in src/rendering/figures.ts. Angles are radians: an arm at 0 hangs down, and a
 * positive angle swings it forward and then up.
 */
export const FIGURE = {
  /** Drawn size against the collision radii: larger reads better on a phone. */
  size: 1.18,
  /** Brightness at the foot of every piece, against 1 at its top. */
  footShade: 0.55,
  roughness: 0.75,
  /** Glow of a figure in its own colour, so it stays readable in a dark corner. */
  glow: { player: 0.14, enemy: 0.18, boss: 0.2, bossPhase2: 0.5 },
  gait: {
    /** Steps keep time with the ground: this many radians per world unit walked. */
    radiansPerUnit: 3.4,
    /** Speed (units per second) at which the stride is at its longest. */
    fullSpeed: 3.2,
    legSwing: 0.75,
    armSwing: 0.45,
    bob: 0.07,
    /** Legs that turn sideways instead of swinging (the beetle). */
    crawlSwing: 0.45,
    ease: 14,
    /** Shorter than this in one frame is standing still; longer is a jump. */
    minStep: 0.0005,
    maxStep: 1.2,
  },
  /** Slow rise and fall of a figure that floats. */
  hover: { height: 0.12, amp: 0.06, rate: 0.004 },
  cape: { rest: -0.12, perSpeed: -0.75, flutter: 0.1, flutterRate: 0.014 },
  /** Player arms: the sword at rest, the sweep of a swing, the bow while firing. */
  player: {
    armR: 0.3,
    armL: 0.15,
    swingFrom: -1.35,
    swingTo: 1.15,
    /** Part of the melee cooldown for the sweep, then for the return. */
    sweepPart: 0.3,
    returnPart: 0.55,
    swingLean: 0.22,
    bowUp: 1.45,
    recoil: 0.35,
    /** Seconds the bow stays up after a shot, and how fast it comes up or down. */
    bowHold: 0.45,
    armEase: 22,
  },
  championRing: { radius: 0.78, tube: 0.045 },
  /** HEAT signs (Shield Wall plate, Short Fuse ring + glow). Cosmetic: the sim never reads them. */
  heatSigns: {
    /** Plate: distance of the curved steel plate from the enemy's centre, its height, its
     *  sweep (radians) and the height of its middle above the floor. */
    plateRadius: 0.62,
    plateHeight: 0.7,
    plateArc: 1.5,
    plateY: 0.55,
    /** Plate colours: steel at rest, near white while a bolt was just stopped. */
    plateColor: 0x9aa6b8,
    plateBlockedColor: 0xf2f6ff,
    /** Fuse ring: tube thickness (its radius is HEAT.fuseReach) and its lift above the floor. */
    ringTube: 0.05,
    ringY: 0.03,
    /** Lit glow: strength at its dimmest / brightest, and the pulse rate (rad/s) at the
     *  start and the end of the fuse (it quickens toward the burst). */
    glowMin: 0.35,
    glowMax: 1.1,
    pulseRateStart: 8,
    pulseRateEnd: 30,
  },
  /** How far a dead figure falls over while it pops, radians. */
  deathFall: 1.3,
  /** Forward lean (radians) while dashing — the figure tips into the burst. */
  dashLean: 0.4,
  /** Lean ease rate toward the target lean, per second (exp smoothing). */
  leanLerp: 16,
  /** Wind-up and blow of each enemy. A wind-up must read from across the room. */
  poses: {
    chaser: {
      rest: { armL: 0.75, armR: 0.6, lean: 0.12 },
      windUp: { armL: 2.7, armR: 2.7, lean: -0.3 },
      hit: { armL: 0.7, armR: 0.7, lean: 0.55 },
    },
    armored: {
      rest: { armL: 0.1, armR: 0.35, lean: 0 },
      windUp: { armL: -0.3, armR: 2.9, lean: -0.22 },
      hit: { armL: -0.4, armR: 0.3, lean: 0.4 },
    },
    ranged: {
      rest: { armL: 0.3, armR: 1.4, lean: 0.05 },
      windUp: { armL: 2.3, armR: 2.1, lean: -0.22 },
      hit: { armL: 1.5, armR: 0.75, lean: 0.3 },
    },
    swarmer: {
      rest: { armL: 0, armR: 0, lean: 0 },
      windUp: { armL: 0, armR: 0, lean: -0.5 },
      hit: { armL: 0, armR: 0, lean: 0.25 },
    },
    bruiser: {
      rest: { armL: 0.15, armR: 0.45, lean: 0.08 },
      windUp: { armL: 2.2, armR: 3, lean: -0.32 },
      hit: { armL: 0.6, armR: 0.35, lean: 0.55 },
    },
    bossadd: {
      rest: { armL: 0, armR: 0, lean: 0 },
      windUp: { armL: 0, armR: 0, lean: -0.6 },
      hit: { armL: 0, armR: 0, lean: 0.6 },
    },
    boss: {
      rest: { armL: 0.2, armR: 0.55, lean: 0.05 },
      windUp: { armL: 2, armR: 2.9, lean: -0.25 },
      hit: { armL: 0.5, armR: 0.2, lean: 0.42 },
    },
  },
} as const;

/** Colours of the figures. Each enemy keeps the hue its kind has in PALETTE, so
 *  chaser red, steel, crimson, orange and violet still tell them apart. */
export const FIGURE_COLORS = {
  shadow: 0x0c0a12,
  leather: 0x6b4630,
  wood: 0x7a5636,
  brass: 0xe0aa48,
  steel: 0xc4d2de,
  bone: 0xeadfc4,
  stone: 0x8d8a94,
  eyeHot: 0xffd24a,
  eyeCold: 0x8fe6ff,
  flame: 0xff8a2c,

  heroCloth: 0x22c9a4,
  heroTrim: 0x8affe4,
  heroCape: 0x14806f,
  heroScarf: 0xffb648,
  heroTrousers: 0x2b3c4c,
  heroEyes: 0xeafffa,
  heroBlade: 0xa8fff0,
  heroBolt: 0x66d9ff,

  ghoul: 0xf04a5e,
  ghoulDark: 0x8e2440,
  plate: 0xaab6c8,
  plateDark: 0x5d6a80,
  knightPlume: 0xff4466,
  robe: 0xb4163a,
  robeTrim: 0x5e1030,
  staffOrb: 0xff3c5c,
  beetle: 0xff5a26,
  beetleDark: 0x6e2016,
  beetleGlow: 0xffc24a,
  ogre: 0xa45fba,
  ogreDark: 0x6b3a80,
  ogreBelly: 0xc99ad6,
  bossPlate: 0x75647c,
  bossCloth: 0x9c1c30,
  bossCape: 0xb81c34,
} as const;

// ============================================================================
// DUNGEON (Phase 4) — deterministic BSP room-and-corridor generator. All tuning
// here; the generator (src/game/Dungeon.ts) is pure and seeded.
// ============================================================================
export const DUNGEON = {
  /** Floor size in tiles. */
  tilesX: 48,
  tilesY: 40,
  /** A BSP region won't split on an axis if a half would be below this. */
  minLeaf: 10,
  /** Recursion depth cap (<= 2^maxDepth leaves). */
  maxDepth: 4,
  /** Split position jitter: the split fraction is 0.5 ± up to this. */
  splitJitter: 0.12,
  /** Minimum room side, tiles (minLeaf must be >= minRoom + 2*roomPadding). */
  minRoom: 6,
  /** Gap (tiles) between a room and its BSP leaf edges — keeps the outer ring
   *  solid and rooms off the leaf seams. */
  roomPadding: 1,
  /** Corridor thickness, tiles. */
  corridorWidth: 2,
  /** Min room side (tiles) for a room to qualify as the BOSS room — it must hold
   *  the big boss (radius ~1.4) with play room under the room-rect clamp. With
   *  minRoom 6 every room qualifies; this is a defensive fit-filter for future
   *  bigger bosses / smaller rooms (then the farthest-LARGEST fitting room wins). */
  bossMinRoomSide: 5,
  /** Acceptance bounds for the generated room count (asserted by tests). */
  minRooms: 4,
  maxRooms: 16,
  /** Default floor seed used at startup. */
  defaultSeed: 1,
} as const;

/**
 * Minimap overlay (Phase: render-only). A small top-right canvas schematic of
 * the floor — corridors dim, rooms brighter, the player as a dot, the current
 * room highlighted. Sizes in CSS px; colours are canvas strings (reusing the
 * CSS palette where it fits). No gameplay effect.
 */
export const MINIMAP = {
  /** Square box edge, CSS px. */
  size: 128,
  /** Inner padding before the floor schematic, CSS px. */
  padding: 6,
  /** Player marker radius, CSS px. */
  dotRadius: 3,
  /** Chest square side before turning the map, CSS px. */
  chestMarkSize: 3.5,
  /** Altar ring radius, CSS px. */
  altarMarkRadius: 2,
  /** Pink stroke of the altar ring, CSS px. */
  altarMarkWidth: 1.25,
  /** Dark edge around each mark, CSS px. */
  markEdgeWidth: 0.75,
  colors: {
    bg: 'rgba(10, 10, 18, 0.55)',
    border: 'rgba(51, 255, 204, 0.3)',
    corridor: '#23233a',
    room: '#3b3b63',
    /** Current-room highlight (accent-tinted, translucent). */
    currentRoom: 'rgba(255, 51, 102, 0.35)',
    player: CSS_PALETTE.player,
    /** Cleared room tint (teal, subtle — "done"). */
    clearedRoom: 'rgba(51, 255, 204, 0.18)',
    /** Active (locked) room tint (amber — "fighting"). */
    activeRoom: 'rgba(255, 204, 51, 0.28)',
    /** Stairs room once active (violet — "the way down", matches PALETTE.stairs). */
    stairsRoom: 'rgba(180, 100, 255, 0.55)',
    /** BOSS room while the boss LIVES (warm crimson — "the climax / destination",
     *  boss-family). Distinct from the amber active tint + the transient accent-red
     *  current-room highlight, and bolder so the destination reads persistent. Once
     *  the boss dies the stairs pin here (#50) and stairsRoom takes over — an
     *  automatic boss-red -> violet handoff (see Minimap.draw). */
    bossRoom: 'rgba(200, 40, 55, 0.5)',
    /** Gold for a shut chest, including a chest that will open as a mimic. */
    chestMark: `#${PALETTE.chest.toString(16)}`,
    /** Pink for an altar that has yet to trade. */
    altarMark: `#${PALETTE.altarGlow.toString(16)}`,
    /** Dark outline for contrast against room tints. */
    markEdge: `#${PALETTE.chestMetal.toString(16)}`,
  },
} as const;

/** A short tune for one moment of play (see AUDIO.tunes). */
export interface Tune {
  /** Pitch of semitone 0, Hz. */
  freq: number;
  type: OscillatorType;
  gain: number;
  /** How long each note rings, seconds. */
  decay: number;
  /** Low-pass, Hz; 0 = none. */
  cutoff: number;
  /** [semitones, start in seconds] per note. */
  notes: readonly (readonly [number, number])[];
}

// ============================================================================
// AUDIO (Phase: combat-core SFX) — synthesized Web Audio voices, render-layer
// only (src/audio/). No audio files, ever. Frequencies in Hz, times in seconds,
// levels are linear gain 0..1. All hand-tuned; the ?debug panel can reach these
// later. The voice cap + coalesce keep a multi-kill frame from clipping.
// ============================================================================
export const AUDIO = {
  /** Master output level (the mute GainNode rides on top of this). */
  master: 0.5,
  /** Per-trigger pitch jitter, in semitones (± this), so repeats don't grate. */
  pitchJitterSemis: 1.5,
  /** Per-trigger linear-gain variance (± this fraction) for the same reason. */
  gainJitter: 0.12,
  /** Max simultaneous voices; triggers beyond this are dropped (burst safety). */
  voiceCap: 12,
  /** Same-type coalesce window, seconds: a 2nd same-type trigger within this is
   *  dropped (a multi-kill frame becomes one fatter sound, not N stacked). */
  coalesceSec: 0.04,
  /** Extra time (seconds) past the end of a gain envelope before stopping the
   *  voice node — lets exponentialRamp reach its target so there's no click. */
  voiceStopPad: 0.02,

  /** Player ACTION blips — bright square/triangle, short envelope. */
  blip: {
    /** Attack + decay envelope, seconds. */
    attack: 0.005,
    decay: 0.09,
    /** Per-event base frequency (Hz) + waveform. An optional `cutoff` adds a
     *  low-pass to that voice, shaving harsh upper harmonics. */
    // SHOOT: dropped from 660 (shrill ice-pick) to a punchy mid-low laser that
    // sits BELOW the melee swing (420) so it doesn't pierce. Stays SQUARE for an
    // electronic "ranged" character (distinct from the triangle melee), with a
    // low-pass to tame the square's shrill 5th+ harmonics, and a touch quieter —
    // ranged fires fast, so less prominent = less repetition fatigue. Pitch
    // jitter still applies, so rapid fire doesn't machine-gun identically.
    shoot: { freq: 360, type: 'square' as OscillatorType, gain: 0.18, cutoff: 1600 },
    swing: { freq: 420, type: 'triangle' as OscillatorType, gain: 0.26 },
    dash: { freq: 300, type: 'triangle' as OscillatorType, gain: 0.24 },
  },

  /** CONTACT impacts — white-noise burst + low sine thump, fast decay. */
  impact: {
    /** Noise burst + sine envelope, seconds. */
    attack: 0.002,
    decay: 0.14,
    /** Low-end body frequency (Hz) per event + blend gains. */
    hit: { sineFreq: 180, noiseGain: 0.22, sineGain: 0.18 },
    death: { sineFreq: 110, noiseGain: 0.3, sineGain: 0.28, decay: 0.22 },
    hurt: { sineFreq: 90, noiseGain: 0.28, sineGain: 0.32, decay: 0.18 },
  },

  /** Dodge-NEGATE "whiff" — a soft filtered down-chirp (you AVOIDED the hit, so
   *  it's airy, not an impact). */
  whiff: {
    freqStart: 900,
    freqEnd: 360,
    decay: 0.16,
    gain: 0.16,
    type: 'sine' as OscillatorType,
    /** Low-pass cutoff (Hz) to keep it soft. */
    cutoff: 1200,
  },

  /** Short tunes for moments: [semitones above `freq`, start in seconds] per note. */
  tunes: {
    /** The doors shut: a low stone slam. */
    seal: { freq: 73.4, type: 'sawtooth', gain: 0.2, decay: 0.45, cutoff: 420, notes: [[0, 0], [1, 0.06]] },
    /** An ambush wave arrives: two even knocks, then a higher one. */
    ambush: { freq: 330, type: 'triangle', gain: 0.16, decay: 0.12, cutoff: 0, notes: [[0, 0], [0, 0.08], [6, 0.16]] },
    /** The boss wakes: a falling growl. */
    boss: { freq: 73.4, type: 'sawtooth', gain: 0.26, decay: 0.9, cutoff: 620, notes: [[6, 0], [0, 0.22], [-5, 0.44]] },
    /** The boss enters its second half: a low roar that rises at the end. */
    bossAngry: { freq: 73.4, type: 'sawtooth', gain: 0.2, decay: 0.4, cutoff: 700, notes: [[0, 0], [-2, 0.1], [5, 0.22]] },
    /** The boss winds up: a low, rough rise. */
    slamSoon: { freq: 110, type: 'sawtooth', gain: 0.17, decay: 0.10, cutoff: 900, notes: [[0, 0], [3, 0.09], [7, 0.18]] },
    /** A bruiser winds up: two rising notes. */
    heavySoon: { freq: 196, type: 'triangle', gain: 0.13, decay: 0.115, cutoff: 0, notes: [[0, 0], [5, 0.105]] },
    /** A bolt is coming: a quick, high chirp. */
    boltSoon: { freq: 880, type: 'square', gain: 0.09, decay: 0.075, cutoff: 2400, notes: [[0, 0], [3, 0.058]] },
    /** A shot deflects off the boss's armor: a short metal ring. */
    blocked: { freq: 1250, type: 'triangle', gain: 0.075, decay: 0.07, cutoff: 2400, notes: [[0, 0], [1, 0]] },
    /** The boss's shield gives way: a rough, falling break. */
    shieldDown: { freq: 392, type: 'sawtooth', gain: 0.18, decay: 0.11, cutoff: 1400, notes: [[0, 0], [-5, 0.06], [-12, 0.12]] },
    /** The room is won: the doors open on a rising chord. */
    clear: { freq: 293.7, type: 'triangle', gain: 0.2, decay: 0.5, cutoff: 0, notes: [[0, 0], [7, 0.08], [12, 0.16]] },
    /** A power is yours. */
    power: { freq: 440, type: 'triangle', gain: 0.2, decay: 0.45, cutoff: 0, notes: [[0, 0], [5, 0.07], [9, 0.14], [12, 0.21]] },
    /** Health back. */
    heal: { freq: 523.3, type: 'sine', gain: 0.2, decay: 0.3, cutoff: 0, notes: [[0, 0], [4, 0.09]] },
    /** A chest opens. */
    chest: { freq: 196, type: 'triangle', gain: 0.22, decay: 0.3, cutoff: 0, notes: [[0, 0], [5, 0.05], [12, 0.12]] },
    /** Down the stairs to the next floor. */
    stairs: { freq: 293.7, type: 'sine', gain: 0.24, decay: 0.8, cutoff: 0, notes: [[12, 0], [7, 0.12], [3, 0.24], [0, 0.36]] },
    /** The run is lost. */
    lose: { freq: 146.8, type: 'triangle', gain: 0.28, decay: 1.2, cutoff: 0, notes: [[7, 0], [3, 0.3], [0, 0.6], [-12, 0.6]] },
    /** The run is won. */
    win: { freq: 293.7, type: 'triangle', gain: 0.24, decay: 1.1, cutoff: 0, notes: [[0, 0], [4, 0.14], [7, 0.28], [12, 0.42], [16, 0.56], [19, 0.56]] },
  } satisfies Record<string, Tune>,

  /** The limiter at the very end: many sounds at once get softer instead of cracking. */
  limiter: { threshold: -10, knee: 8, ratio: 12, attack: 0.003, release: 0.18 },
} as const;

// ============================================================================
// BOSS (Phase 8) — bespoke two-phase boss. Per-attack timings live in ENEMY_TYPES
// .boss (the baseline slam); this block holds the GIMMICK + phase-2 amplification
// + framework knobs. Gimmicks #2 (adds) and #3 (knockback-interrupt) will slot in
// as future attack-table entries — only #1 (positioning) exists now.
// ============================================================================
export const BOSS = {
  /** DEPTH-1 carve-out (gentle INTRO fight). The depth-1 boss is the single-phase
   *  gimmick-1 teach, so it uses these flat overrides instead of the depth curve
   *  (base × mult). Depth >= 2 is untouched: it keeps ENEMY_TYPES.boss.maxHealth /
   *  attackDamage × the 7c mults (see bossHpForDepth / bossDamageForDepth). Both
   *  by-feel — tuned on replay. */
  depth1Health: 210, // vs the 300 a deeper boss starts from. 140 fell in about 6 seconds of steady hits
  depth1Damage: 8, // below the 14 a deeper boss starts from: headroom to LEARN the weak-side dance
  /** FINAL BOSS carve-out at the win-depth W (HEAT.unlockDepth) — the INVERSE of the
   *  depth-1 gentle override: a distinguished, climactic test. Beefier than the depth-8
   *  curve (which would be 300 × 2.26 ≈ 678 HP / 14 × 1.84 ≈ 26 dmg) so the final fight
   *  reads as THE climax, not just another boss — paired with the 'final' COMBINED
   *  gimmick (summon + cleave) for the difficulty, with the stats supporting a longer
   *  hard-but-fair fight (a maxed depth-8 build can win it). Both by-feel — Craig tunes
   *  on replay (play to 8 + win). */
  finalHealth: 850, // +25% over the depth-8 curve (678): the longest fight of the run
  finalDamage: 30, // above the curve (26): hard, but a longer fight has to forgive more mistakes
  /** GIMMICK #1 — directional shield. Damage only counts when the hit comes from
   *  within this arc (radians, full width) centred on the VULNERABLE angle; hits
   *  from outside are blocked. ~120° vulnerable wedge — generous but you must get
   *  behind it. */
  vulnerableArc: (2 * Math.PI) / 3,
  /** The vulnerable angle rotates at this rate (radians/sec) so the player must
   *  keep repositioning (tests dash + positioning). */
  vulnerableRotateRate: 0.7,
  /** Phase-2 rotates the weak-point faster (escalation). */
  vulnerableRotatePhase2Mult: 1.6,
  /** Damage multiplier for a blocked (armored-side) hit — 0 = fully negated. The
   *  blocked hit still flashes the shield colour so the tell reads. */
  blockedDamageMult: 0,

  /** PHASE 2 amplification (at <= 50% HP, depth >= bossTwoPhaseMinDepth): the SAME
   *  slam, escalated — NOT new moves. */
  phase2: {
    /** Telegraph shrinks (faster wind-up) — still readable, just tighter. */
    telegraphMult: 0.7,
    /** Slam reach grows (bigger AoE). */
    reachMult: 1.3,
  },

  /** GIMMICK #2 — SUMMON ADDS. A phase-2-only attack-table entry (so single-phase
   *  bosses never summon) that spawns a FINITE, telegraphed wave of weak adds in a
   *  LINE on the player->boss axis (pierce reward). GATED: it no-ops while a wave
   *  is still alive, so there's never more than one wave and no instant respawn —
   *  pressure, not a grind. Killing the boss despawns the wave (the fight ends).
   *  Adds are tuned in ENEMY_TYPES.bossadd; these are the summon's count/cadence/
   *  geometry. */
  summon: {
    /** Adds per wave (finite). boss(1) + count must stay <= POOL.enemies (8). */
    count: 3,
    /** Wind-up before the adds appear, seconds (reuses the boss telegraph render). */
    telegraph: 0.8,
    /** Strike window (the adds spawn on the first strike frame), seconds. */
    strike: 0.2,
    /** Recovery after summoning before the next attack, seconds. */
    recover: 0.7,
    /** Spacing between adds along the spawn line, world units (a column a single
     *  pierce shot can skewer). */
    lineSpacing: 0.9,
    /** Distance from the boss centre to the wave's near end, world units (just
     *  outside the boss body so adds don't spawn inside it). */
    lineOffset: 1.8,
  },

  /** GIMMICK #3 — CLEAVE: the signature heavy strike of the knockback-interrupt
   *  boss. A LONGER, clearly-telegraphed wind-up (the interrupt WINDOW) hitting a
   *  bigger AoE for more damage than the slam — the "punish the big windup" attack.
   *  A weak-side knockback-track hit during the telegraph CANCELS it (see
   *  BOSS.interrupt). DODGEABLE like the slam if you can't / don't interrupt. All
   *  by-feel — tune on playtest (the telegraph length IS the interrupt window). */
  cleave: {
    /** Wind-up before the cleave lands, seconds — longer than the slam's 0.9 so the
     *  tell (and the interrupt opportunity) is unmistakable. Phase 2 shrinks it via
     *  phase2.telegraphMult (tighter window, no new knob). */
    telegraph: 1.3,
    /** Active strike window, seconds (matches the slam). */
    strike: 0.2,
    /** Recovery after the cleave before the next attack, seconds. */
    recover: 0.9,
    /** Reach multiplier on the slam's (attackReach + radius) — a bigger AoE so the
     *  heavy attack feels heavy (still dash-dodgeable). */
    reachMult: 1.25,
    /** Damage multiplier on the depth-scaled boss attackDamage — hits harder than
     *  the slam (the cost of eating a windup you could have read). */
    damageMult: 1.5,
  },

  /** GIMMICK #3 — INTERRUPT reward. A successful cancel drops the boss into a
   *  SHIELD-DOWN stagger: for this long (seconds) the vulnerable-arc check is
   *  bypassed, so hits land from ANY angle — the free-hit payoff for reading the
   *  tell. By-feel (rewarding but not a stun-lock). */
  interrupt: {
    staggerDuration: 1.2,
  },
} as const;

export const DANGER_MARK = {
  /** Above the floor grid and below the boss's weak-side wedge. */
  height: 0.018,
  /** Pale fill showing the entire threatened area. */
  areaOpacity: 0.16,
  /** Stronger fill showing how far the wind-up has progressed. */
  progressOpacity: 0.24,
  /** Opacity of the outline marking the edge to step past. */
  edgeOpacity: 0.60,
  /** Number of sides before clipping to the room. */
  points: 96,
} as const;

/** BOSS render tuning (Phase 8) — the bespoke single boss mesh (rendering layer
 *  only; the pure sim reads ENEMY_TYPES.boss + BOSS). Dimensions are world units;
 *  the body radius comes from ENEMY_TYPES.boss.radius so the silhouette matches
 *  the collision/clamp footprint. */
export const BOSS_VFX = {
  /** Glow of a landed hit at the moment of impact. It fades within the flash and lies over
   *  the boss's own colours, so a stream of hits never turns it into a white shape. */
  hitGlow: 0.4,
  /** WEAK-SIDE ARC (gimmick #1 tell) — a glowing FLOOR WEDGE spanning the true
   *  BOSS.vulnerableArc (120°), tracking the rotating vulnerableAngle. It replaces the
   *  old tiny orbiting box (which marked a POINT not the arc, occluded behind the body,
   *  and used the telegraph amber). Inner/outer radii (world units) frame the boss base
   *  so the hittable wedge reads from ABOVE — "stand in the glow / hit the glowing side". */
  weakArcInner: 1.5,
  weakArcOuter: 2.35,
  /** Height (y) of the floor wedge — just above the floor so it reads as a decal. */
  weakArcHeight: 0.06,
  /** Radial segments along the wedge (smooth curved band). */
  weakArcSegments: 48,
  /** Floor ring radius around the base (reads "arena boss"). */
  ringRadius: 1.3,
  /** Floor ring tube thickness. */
  ringTube: 0.12,
  /** Extra scale at the peak of a slam telegraph (grows then strikes). */
  telegraphScale: 0.22,
  /** Weak-arc glow BREATHE: opacity floor↔ceiling the steady glow pulses between (it
   *  draws the eye). The pulse is cosmetic MOTION → reduce-motion holds the ceiling
   *  (steady, still fully legible — the arc is INFORMATION, kept). */
  weakArcOpacityMin: 0.5,
  weakArcOpacityMax: 0.88,
  /** Weak-arc breathe rate (per-ms frequency for performance.now()). */
  weakArcPulseRate: 0.006,
} as const;

export const HEALTH_MARK = {
  fromHealth: 100,
  width: 1.05,
  height: 0.12,
  // Floor-to-bar distances for the figures, allowing room for wind-ups.
  lift: {
    chaser: 2.4,
    armored: 2.15,
    ranged: 2.3,
    swarmer: 0.9,
    bruiser: 3,
    bossadd: 1.4,
    mimic: 1.55,
    boss: 0,
  },
  trackColor: PALETTE.background,
  fillColor: PALETTE.enemyBossPhase2,
} as const;

export const DASH_RING = {
  /** Outer radius around the hero's feet, in world units. */
  radius: 0.9,
  /** Width of the band, in world units. */
  width: 0.1,
  /** Height above other floor marks, including the boss's weak-side wedge. */
  height: BOSS_VFX.weakArcHeight + 0.01,
  /** Fixed number of segments revealed during recharge. */
  segments: 48,
  /** Opacity of the full circle behind the progress arc. */
  trackOpacity: 0.18,
  /** Opacity of the arc marking the recovered portion. */
  fillOpacity: 0.5,
  /** Seconds to show the full ring at peak brightness. */
  readyHold: 0.10,
  /** Seconds for the full ring to fade out after the hold. */
  fadeTime: 0.24,
} as const;

// ============================================================================
// THE LOOK OF A FLOOR (render-only). The floor is one merged mesh whose light is
// baked into vertex colours when the floor is built, so lamps cost nothing per
// frame. See src/rendering/dungeonMesh.ts (pure) and DungeonRenderer.ts.
// ============================================================================

/** The colours and air of one stretch of the descent. Stone stays DARK and low in
 *  saturation: bright, saturated colour belongs to the hero, enemies and drops. */
export interface FloorTheme {
  name: string;
  /** First depth that uses this theme. */
  fromDepth: number;
  /** The void around the floor. */
  background: number;
  floor: number;
  wall: number;
  wallTop: number;
  /** Thin worn edge along the top of a wall. */
  trim: number;
  /** Lamp glass + the light it bakes onto the stone. */
  lamp: number;
  /** Drifting specks. */
  mote: number;
  /** Vertical speed of the specks, world units/sec (negative falls). */
  moteRise: number;
}

/** In order of depth. The last one is the final boss's floor (HEAT.unlockDepth). */
export const FLOOR_THEMES: readonly FloorTheme[] = [
  { name: 'THE CRYPT', fromDepth: 1, background: 0x07070f, floor: 0x4a4a68, wall: 0x4b4b78, wallTop: 0x6a6a9c, trim: 0x9a9ad0, lamp: 0x6f9bff, mote: 0x8fb0ff, moteRise: 0.12 },
  { name: 'THE OVERGROWTH', fromDepth: 3, background: 0x050b09, floor: 0x47564a, wall: 0x43604f, wallTop: 0x5d8066, trim: 0x94b88c, lamp: 0x9be07a, mote: 0xb8f090, moteRise: 0.2 },
  { name: 'THE FOUNDRY', fromDepth: 5, background: 0x0d0706, floor: 0x5a4c48, wall: 0x6a4c44, wallTop: 0x8a665a, trim: 0xc29a84, lamp: 0xff8038, mote: 0xff9a50, moteRise: 0.9 },
  { name: 'THE FROST VAULT', fromDepth: 7, background: 0x050a10, floor: 0x5a6c7c, wall: 0x5a7288, wallTop: 0x86a2b8, trim: 0xc8dcec, lamp: 0x9adcff, mote: 0xe4f4ff, moteRise: -0.5 },
  { name: 'THE LAST THRONE', fromDepth: 8, background: 0x090406, floor: 0x50424c, wall: 0x56404e, wallTop: 0x7a5a68, trim: 0xd0a468, lamp: 0xffb45a, mote: 0xffcc80, moteRise: 0.35 },
];

export const DUNGEON_LOOK = {
  /** Height of a wall BEHIND a floor, seen from the camera. */
  wallTall: 1.7,
  /** Height of a wall in FRONT of a floor. Low, so it can never hide the hero, an
   *  enemy or a wind-up behind it. */
  wallLow: 0.32,
  /** How far the outer walls run down into the void, world units. */
  drop: 5,
  /** Width of the worn edge on top of a wall and its lift above the top. */
  trimWidth: 0.07,
  trimLift: 0.004,
  /** Stone-to-stone brightness variation (plus or minus). */
  tileVariation: 0.09,
  /** Light left in a floor corner that touches walls (1 = no shading). */
  cornerShade: 0.5,
  /** Light left at the foot of a wall. */
  wallFootShade: 0.55,
  /** Lamps: least distance between two, world units; reach and strength of the glow. */
  lampSpacing: 5,
  lampReach: 4.6,
  lampStrength: 2.4,
  /** Lamp body: height on the wall, size, distance from the wall face. */
  lampHeight: 1.05,
  lampSize: 0.17,
  lampProud: 0.1,
  /** Vertical stretch of the lamp gem (taller than wide, like a hung lantern). */
  lampStretch: 1.6,
  /** Glow of the lamp glass. Above BLOOM.threshold, so it blooms. */
  lampGlow: 1.7,
  /** Light around the hero: full inside `near`, down to `far` light at `farDist`. */
  heroLight: 1.25,
  farLight: 0.5,
  nearDist: 2.5,
  farDist: 11,
  /** Ambient light on the floor before lamps. */
  baseLight: 0.62,
  /** Edge length of the generated stone textures, px, and the tiles they span. */
  textureSize: 512,
  textureTiles: 4,
  /** Floor markings under the spawn and in the boss room. */
  sigilOpacity: 0.4,
  sigilY: 0.012,
  spawnSigilRadius: 1.6,
  bossSigilRadius: 2.7,
} as const;

/** Drifting specks around the hero (one draw call). */
export const MOTES = {
  count: 90,
  /** Side and height of the box they live in, world units. */
  box: 22,
  height: 5,
  /** On-screen size in CSS px, and peak opacity. */
  size: 2.6,
  opacity: 0.55,
  /** Sideways sway, world units, and its rate, radians/sec. */
  sway: 0.5,
  swayRate: 0.6,
} as const;

/** One floor's music: a key, a mode, a tempo, four chords and a melody. */
export interface FloorPiece {
  fromDepth: number;
  bpm: number;
  /** Pitch of scale degree 0, Hz. */
  root: number;
  /** Semitones of the scale. */
  scale: readonly number[];
  /** The chord of each bar, as a scale degree. */
  chords: readonly number[];
  /** Boss melody over the four bars: [step, scale degree, length in steps]. */
  melody: readonly (readonly [number, number, number])[];
}

/** How one instrument of the score sounds. */
export interface ScoreVoice {
  type: OscillatorType | 'noise';
  gain: number;
  attack: number;
  release: number;
  /** Keeps its level for the note's length (else it fades from the start). */
  held: boolean;
  /** Low-pass for tones, high-pass for noise, Hz; 0 = none. */
  cutoff: number;
  /** Also feeds the echo. */
  echo: boolean;
}

/** The music (see src/audio/score.ts). The five pieces follow FLOOR_THEMES. */
export const SCORE = {
  stepsPerBar: 16,
  /** Level of the music under the sound effects. */
  volume: 0.75,
  /** Notes are booked this far ahead, seconds: longer than a slow frame. */
  lookaheadSec: 0.25,
  /** Gap before the first note after a start or a pause, seconds. */
  startSec: 0.05,
  /** Time constant of the fade when the music is switched, seconds. */
  fadeSec: 0.15,
  /** A fade can't reach 0 on a curve; it ends here. */
  silence: 0.0001,
  /** Chance of a bell on each even step while no fight is on. */
  bellChance: 0.42,
  noiseSec: 0.5,
  echo: { sec: 0.34, feedback: 0.38 },
  kick: { from: 130, to: 44, sec: 0.09 },
  voices: {
    pad: { type: 'sawtooth', gain: 0.045, attack: 0.5, release: 0.9, held: true, cutoff: 520, echo: false },
    bell: { type: 'sine', gain: 0.1, attack: 0.005, release: 0.9, held: false, cutoff: 0, echo: true },
    arp: { type: 'triangle', gain: 0.075, attack: 0.005, release: 0.12, held: false, cutoff: 2400, echo: false },
    bass: { type: 'sawtooth', gain: 0.17, attack: 0.008, release: 0.08, held: false, cutoff: 480, echo: false },
    lead: { type: 'square', gain: 0.06, attack: 0.02, release: 0.2, held: true, cutoff: 1700, echo: true },
    kick: { type: 'sine', gain: 0.4, attack: 0.002, release: 0.1, held: false, cutoff: 0, echo: false },
    snare: { type: 'noise', gain: 0.1, attack: 0.002, release: 0.08, held: false, cutoff: 1400, echo: false },
    hat: { type: 'noise', gain: 0.035, attack: 0.001, release: 0.03, held: false, cutoff: 7000, echo: false },
  } as Record<'pad' | 'bell' | 'arp' | 'bass' | 'lead' | 'kick' | 'snare' | 'hat', ScoreVoice>,
  pieces: [
    // The Crypt: D minor, slow and hollow.
    { fromDepth: 1, bpm: 88, root: 146.83, scale: [0, 2, 3, 5, 7, 8, 10], chords: [0, 5, 3, 4],
      melody: [[0, 4, 6], [6, 3, 2], [8, 2, 8], [16, 5, 6], [22, 4, 2], [24, 2, 8], [32, 3, 6], [38, 4, 2], [40, 5, 8], [48, 4, 12], [60, 1, 4]] },
    // The Overgrowth: A dorian, a little brighter and always moving.
    { fromDepth: 3, bpm: 96, root: 110, scale: [0, 2, 3, 5, 7, 9, 10], chords: [0, 3, 6, 0],
      melody: [[0, 7, 4], [4, 6, 4], [8, 4, 8], [16, 5, 4], [20, 6, 4], [24, 7, 8], [32, 8, 6], [38, 6, 2], [40, 4, 8], [48, 2, 4], [52, 3, 4], [56, 4, 8]] },
    // The Foundry: C phrygian, iron and pressure.
    { fromDepth: 5, bpm: 108, root: 130.81, scale: [0, 1, 3, 5, 7, 8, 10], chords: [0, 1, 0, 6],
      melody: [[0, 0, 3], [3, 1, 3], [6, 0, 2], [8, 4, 8], [16, 5, 3], [19, 4, 3], [22, 3, 2], [24, 1, 8], [32, 0, 3], [35, 1, 3], [38, 4, 2], [40, 7, 8], [48, 6, 8], [56, 3, 8]] },
    // The Frost Vault: E minor without its darkest step, high and thin.
    { fromDepth: 7, bpm: 92, root: 164.81, scale: [0, 2, 3, 7, 10], chords: [0, 3, 4, 2],
      melody: [[0, 5, 8], [8, 4, 8], [16, 6, 8], [24, 3, 8], [32, 7, 8], [40, 5, 8], [48, 4, 6], [54, 3, 2], [56, 2, 8]] },
    // The Last Throne: D harmonic minor, the first floor's key come back armed.
    { fromDepth: 8, bpm: 116, root: 146.83, scale: [0, 2, 3, 5, 7, 8, 11], chords: [0, 5, 3, 4],
      melody: [[0, 7, 4], [4, 4, 2], [6, 7, 2], [8, 9, 8], [16, 9, 4], [20, 7, 4], [24, 5, 8], [32, 7, 4], [36, 8, 4], [40, 10, 8], [48, 11, 4], [52, 8, 4], [56, 6, 8]] },
  ] as readonly FloorPiece[],
} as const;
