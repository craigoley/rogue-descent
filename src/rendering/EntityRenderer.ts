/**
 * Renders all dynamic entities — player + enemies as procedural humanoid FIGURES
 * (CylinderGeometry body + SphereGeometry head + a front visor "eye" indicator),
 * plus projectiles, hit-sparks, the melee swing and the dash trail.
 *
 * Everything is POOLED exactly as the placeholder cubes were: a fixed set of
 * meshes/groups created ONCE in the constructor and only shown/hidden, moved,
 * rotated, scaled and recoloured each frame from the (read-only) game state.
 * Nothing allocates geometry or materials per frame. Positions INTERPOLATE
 * between each entity's previous and current sim-step position by the frame
 * `alpha`. This layer never mutates game state.
 *
 * FACING (the iso trap — a bare cylinder looks the same from many angles):
 *  - Player figure faces the aim, the current sword swing, or the last step.
 *  - Enemies face the player, and a committed ogre faces down its leap.
 *  - A bright front visor makes the facing unambiguous from the iso camera.
 *
 * Game (x, y) maps to three (x, z); the floor is y = 0.
 */

import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RingGeometry,
  type Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameState } from '../game/GameState';
import { roomGivenUp } from '../game/Encounter';
import type { BossGimmick } from '../game/Boss';
import { guards, type Enemy } from '../game/Enemy';
import { altarDeal, type AltarDeal } from '../game/Altar';
import { riposteReady } from '../game/Player';
import type { InputIntent } from '../game/Input';
import type { PickupKind } from '../game/Pickup';
import {
  ALTAR,
  BARRIER,
  BLOB,
  BOSS,
  BOSS_DEATH,
  BOSS_VFX,
  CHAIN_ARC,
  CHEST,
  CHEST_CHOICE,
  CRIT,
  DESCENT,
  ENEMY_COMMON,
  ENEMY_PROJ,
  ENEMY_TYPES,
  FIGURE,
  HEAT,
  KILL,
  MELEE,
  PALETTE,
  PICKUP,
  PICKUP_POP,
  POOL,
  RANGED,
  RIPOSTE,
  ROOM,
  ROOM_KINDS,
  SPAWN,
  STAIRS,
  TOAST,
  VFX,
  WILDFIRE_CUE,
  type EnemyType,
} from '../utils/constants';
import { lerp, type Vec2 } from '../utils/math';
import { addBossWeapons, buildShape, makeFigure, type BossWeapon, type Figure } from './figures';
import { advanceGait, attackPose, heroFacing, legSwing, newGait, posesFor, resetGait, walkBob, type Gait, type Pose } from './figureMotion';
import { DROP_COLOR, POWER_TEXT } from './powerText';
import { bossHitGlow, enemyState, pickupPopScale, popScale, shouldCueWildfire, spawnInScale } from './feedbackFx';
import { DangerMarks } from './DangerMarks';
import { openChoice } from './PickupInfo';

/** The hue of each kind: its glow, and what tells the kinds apart. */
const ENEMY_BODY_COLOR: Record<EnemyType, number> = {
  chaser: PALETTE.enemy,
  armored: PALETTE.enemyArmored,
  ranged: PALETTE.enemyRanged,
  swarmer: PALETTE.enemySwarmer,
  bruiser: PALETTE.enemyBruiser,
  boss: PALETTE.enemyBoss,
  bossadd: PALETTE.enemyBossAdd,
};
/** Pooled figure kinds — the boss is excluded (bespoke single mesh, not pooled);
 *  the boss-add (gimmick #2) IS pooled like the base enemies. */
const ENEMY_KINDS: EnemyType[] = ['chaser', 'armored', 'ranged', 'swarmer', 'bruiser', 'bossadd'];

/** Trash-kill pop (PR-1). */
function killPopScale(timerRemaining: number): number {
  return popScale(timerRemaining, KILL.popDuration, KILL.popOvershoot, KILL.popUpFrac);
}
/** Boss death pop (PR-5) — slower + grander, scaling the bespoke boss mesh. */
function bossPopScale(timerRemaining: number): number {
  return popScale(timerRemaining, BOSS_DEATH.popDuration, BOSS_DEATH.popOvershoot, BOSS_DEATH.popUpFrac);
}

/** 0xRRGGBB -> '#rrggbb' for canvas drawing (reuses PALETTE, no new colours). */
const cssHex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

/** A small square icon texture drawn once (per-kind glyph: cross / arrow / burst). */
function iconTexture(draw: (g: CanvasRenderingContext2D, s: number) => void): CanvasTexture {
  const s = 64;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const g = c.getContext('2d');
  if (g) draw(g, s);
  const t = new CanvasTexture(c);
  t.needsUpdate = true;
  return t;
}

/** A wide text-pill texture for the on-collect toast. Returns texture + aspect. */
function textTexture(text: string, color: string): { tex: CanvasTexture; aspect: number } {
  const w = 256;
  const h = 64;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = 'rgba(0,0,0,0.5)';
    g.beginPath();
    g.roundRect(2, 8, w - 4, h - 16, 18);
    g.fill();
    g.font = 'bold 34px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    g.fillStyle = color;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 2);
  }
  const tex = new CanvasTexture(c);
  tex.needsUpdate = true;
  return { tex, aspect: w / h };
}

/** A thick ＋ cross filling the icon canvas (health). */
function drawCross(g: CanvasRenderingContext2D, s: number, color: string): void {
  const t = s * 0.26; // arm thickness
  const m = s * 0.16; // margin
  g.fillStyle = color;
  g.fillRect(s / 2 - t / 2, m, t, s - 2 * m); // vertical
  g.fillRect(m, s / 2 - t / 2, s - 2 * m, t); // horizontal
}

/** ARMOR / DAMAGE-REDUCTION (defensive axis): a heraldic shield — flat top, tapering
 *  to a point (reads "plate / mitigation"). */
function drawShield(g: CanvasRenderingContext2D, s: number, color: string): void {
  const m = s * 0.18;
  const w = s - 2 * m;
  const cx = s / 2;
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(m, m); // top-left
  g.lineTo(s - m, m); // top-right
  g.lineTo(s - m, m + w * 0.42); // right shoulder
  g.lineTo(cx, s - m); // taper to the point
  g.lineTo(m, m + w * 0.42); // left shoulder
  g.closePath();
  g.fill();
}

/** LIFESTEAL (synergy arc): a heart — two top lobes + a point (heal-on-hit). */
function drawHeart(g: CanvasRenderingContext2D, s: number, color: string): void {
  const m = s * 0.18;
  const w = s - 2 * m;
  const top = m + w * 0.3; // y of the lobe centres
  const r = w * 0.25; // lobe radius
  g.fillStyle = color;
  g.beginPath();
  g.arc(m + r, top, r, Math.PI, 0); // left lobe
  g.arc(s - m - r, top, r, Math.PI, 0); // right lobe
  g.lineTo(s / 2, s - m); // down to the point
  g.closePath();
  g.fill();
}

/** BURN (synergy arc): a flame — a teardrop tip over a rounded base (DoT/on fire). */
function drawFlame(g: CanvasRenderingContext2D, s: number, color: string): void {
  const m = s * 0.2;
  const cx = s / 2;
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(cx, m); // top tip
  g.quadraticCurveTo(s - m, s * 0.5, cx, s - m); // right side down to the base
  g.quadraticCurveTo(m, s * 0.5, cx, m); // left side back to the tip
  g.closePath();
  g.fill();
}

/** CHAIN (synergy arc): a lightning bolt — a zig-zag stroke (arc-to-nearby). */
function drawChain(g: CanvasRenderingContext2D, s: number, color: string): void {
  const m = s * 0.2;
  g.strokeStyle = color;
  g.lineWidth = Math.max(1, s * 0.12);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(s * 0.62, m);
  g.lineTo(s * 0.4, s * 0.5);
  g.lineTo(s * 0.58, s * 0.5);
  g.lineTo(s * 0.36, s - m);
  g.stroke();
}

/** CRIT (synergy arc finale): a 4-point sparkle star — the "jackpot" crit hit. */
function drawStar(g: CanvasRenderingContext2D, s: number, color: string): void {
  const cx = s / 2;
  const cy = s / 2;
  const o = s * 0.42; // outer radius
  const i = s * 0.15; // inner waist
  g.fillStyle = color;
  g.beginPath();
  for (let k = 0; k < 8; k++) {
    const ang = (k / 8) * Math.PI * 2 - Math.PI / 2;
    const r = k % 2 === 0 ? o : i;
    const x = cx + Math.cos(ang) * r;
    const y = cy + Math.sin(ang) * r;
    if (k === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  g.fill();
}

/** FREEZE (meta PR1): a 6-spoke snowflake — the icy slow effect. */
function drawSnowflake(g: CanvasRenderingContext2D, s: number, color: string): void {
  const cx = s / 2;
  const cy = s / 2;
  const r = s * 0.4;
  g.strokeStyle = color;
  g.lineWidth = Math.max(1, s * 0.1);
  g.lineCap = 'round';
  for (let k = 0; k < 6; k++) {
    const ang = (k / 6) * Math.PI * 2;
    const ex = cx + Math.cos(ang) * r;
    const ey = cy + Math.sin(ang) * r;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(ex, ey);
    g.stroke();
    // little barbs near the tip
    const bx = cx + Math.cos(ang) * r * 0.6;
    const by = cy + Math.sin(ang) * r * 0.6;
    for (const da of [-0.5, 0.5]) {
      g.beginPath();
      g.moveTo(bx, by);
      g.lineTo(bx + Math.cos(ang + da) * r * 0.25, by + Math.sin(ang + da) * r * 0.25);
      g.stroke();
    }
  }
}

/** A right-pointing arrow filling the icon canvas (PIERCE — shots pass THROUGH).
 *  Long shaft + head reads as penetration, distinct from the burst silhouette. */
function drawArrow(g: CanvasRenderingContext2D, s: number, color: string): void {
  const cy = s / 2;
  const th = s * 0.16; // shaft thickness
  g.fillStyle = color;
  g.fillRect(s * 0.1, cy - th / 2, s * 0.5, th); // shaft
  g.beginPath(); // head
  g.moveTo(s * 0.54, cy - s * 0.26);
  g.lineTo(s * 0.92, cy);
  g.lineTo(s * 0.54, cy + s * 0.26);
  g.closePath();
  g.fill();
}

/** A radiating burst filling the icon canvas (KNOCKBACK — melee launches enemies
 *  outward). Eight spokes read as an outward shove, distinct from the arrow. */
function drawBurst(g: CanvasRenderingContext2D, s: number, color: string): void {
  const c = s / 2;
  const inner = s * 0.1;
  const outer = s * 0.42;
  g.strokeStyle = color;
  g.lineWidth = s * 0.11;
  g.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    g.beginPath();
    g.moveTo(c + Math.cos(a) * inner, c + Math.sin(a) * inner);
    g.lineTo(c + Math.cos(a) * outer, c + Math.sin(a) * outer);
    g.stroke();
  }
}

/** A double right-chevron (EXTRA-CHARGE — a second dash / "more dashes"). Two
 *  stacked chevrons read as "+1", distinct from the single pierce arrow. */
function drawDoubleChevron(g: CanvasRenderingContext2D, s: number, color: string): void {
  g.strokeStyle = color;
  g.lineWidth = s * 0.14;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const ox of [s * 0.28, s * 0.52]) {
    g.beginPath();
    g.moveTo(ox, s * 0.24);
    g.lineTo(ox + s * 0.2, s * 0.5);
    g.lineTo(ox, s * 0.76);
    g.stroke();
  }
}

/** A circular recharge arrow (FASTER-RECHARGE — charges refill quicker). A near-
 *  full ring with an arrowhead reads as "cycle/refill", distinct from the burst. */
function drawRecharge(g: CanvasRenderingContext2D, s: number, color: string): void {
  const c = s / 2;
  const r = s * 0.3;
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineWidth = s * 0.12;
  g.lineCap = 'round';
  g.beginPath();
  g.arc(c, c, r, -Math.PI * 0.35, Math.PI * 1.35); // open ring (gap top-right)
  g.stroke();
  // Arrowhead at the ring's open (top) end.
  const ax = c + Math.cos(-Math.PI * 0.35) * r;
  const ay = c + Math.sin(-Math.PI * 0.35) * r;
  const h = s * 0.16;
  g.beginPath();
  g.moveTo(ax + h, ay);
  g.lineTo(ax - h * 0.4, ay - h);
  g.lineTo(ax - h * 0.4, ay + h);
  g.closePath();
  g.fill();
}

/** A diagonal blade with trailing speed-lines (DASH-STRIKE — a dash that cuts
 *  through enemies). The slash + motion lines read as "attack on the move",
 *  distinct from the extra-charge chevrons and the faster-recharge ring. */
function drawBladeDash(g: CanvasRenderingContext2D, s: number, color: string): void {
  g.strokeStyle = color;
  g.lineCap = 'round';
  // The blade: a thick slash from lower-left to upper-right.
  g.lineWidth = s * 0.16;
  g.beginPath();
  g.moveTo(s * 0.26, s * 0.74);
  g.lineTo(s * 0.74, s * 0.26);
  g.stroke();
  // Two trailing speed-lines behind it (lower-left), thinner.
  g.lineWidth = s * 0.08;
  for (const o of [s * 0.12, s * 0.24]) {
    g.beginPath();
    g.moveTo(s * 0.14, s * 0.62 + o * 0.0);
    g.lineTo(s * 0.14 + o, s * 0.62 - o);
    g.stroke();
  }
}

/** An upright blade with a crossguard (MELEE level — the swing gets stronger).
 *  A sword silhouette reads as the melee weapon, distinct from the dash-strike
 *  diagonal slash and the knockback burst. */
function drawSword(g: CanvasRenderingContext2D, s: number, color: string): void {
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineCap = 'round';
  g.lineWidth = s * 0.13;
  g.beginPath(); // blade
  g.moveTo(s * 0.5, s * 0.16);
  g.lineTo(s * 0.5, s * 0.7);
  g.stroke();
  g.beginPath(); // crossguard
  g.moveTo(s * 0.34, s * 0.66);
  g.lineTo(s * 0.66, s * 0.66);
  g.stroke();
  g.beginPath(); // pommel
  g.moveTo(s * 0.5, s * 0.7);
  g.lineTo(s * 0.5, s * 0.84);
  g.stroke();
}

/** Three stacked right-arrows (RANGED level — multishot spread). The fan of
 *  arrows reads as "more shots", distinct from the single pierce arrow. */
function drawMultishot(g: CanvasRenderingContext2D, s: number, color: string): void {
  g.strokeStyle = color;
  g.lineWidth = s * 0.1;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const cy of [s * 0.28, s * 0.5, s * 0.72]) {
    g.beginPath(); // a short right-pointing arrow
    g.moveTo(s * 0.2, cy);
    g.lineTo(s * 0.66, cy);
    g.moveTo(s * 0.52, cy - s * 0.1);
    g.lineTo(s * 0.66, cy);
    g.lineTo(s * 0.52, cy + s * 0.1);
    g.stroke();
  }
}

/** FIRE-RATE (meta PR2): staggered horizontal speed-streaks → reads "rapid / faster",
 *  distinct from the multishot arrows + the dash chevrons. */
function drawFireRate(g: CanvasRenderingContext2D, s: number, color: string): void {
  g.strokeStyle = color;
  g.lineWidth = s * 0.12;
  g.lineCap = 'round';
  const streaks: [number, number, number][] = [
    [0.46, 0.3, 0.84], // [x0, cy(frac), x1] — top streak, shorter
    [0.2, 0.5, 0.84], // middle, longest
    [0.38, 0.7, 0.84], // bottom, medium
  ];
  for (const [x0, cyf, x1] of streaks) {
    g.beginPath();
    g.moveTo(s * x0, s * cyf);
    g.lineTo(s * x1, s * cyf);
    g.stroke();
  }
}

function drawRiposte(g: CanvasRenderingContext2D, s: number, color: string): void {
  drawSword(g, s, color);
  g.lineWidth = s * 0.07;
  g.beginPath();
  g.arc(s * 0.5, s * 0.5, s * 0.45, 0, Math.PI * 2);
  g.stroke();
}

const DROP_GLYPH: Record<PickupKind, (g: CanvasRenderingContext2D, s: number, color: string) => void> = {
  health: drawCross,
  melee: drawSword,
  ranged: drawMultishot,
  pierce: drawArrow,
  knockback: drawBurst,
  extraCharge: drawDoubleChevron,
  fasterRecharge: drawRecharge,
  dashStrike: drawBladeDash,
  lifesteal: drawHeart,
  burn: drawFlame,
  chain: drawChain,
  crit: drawStar,
  freeze: drawSnowflake,
  fireRate: drawFireRate,
  maxHp: drawCross, // +HP-capacity — the medical cross (toast label disambiguates from health)
  damageReduction: drawShield,
  riposte: drawRiposte,
};
const DROP_KINDS: PickupKind[] = [
  'health',
  'melee',
  'ranged',
  'pierce',
  'knockback',
  'extraCharge',
  'fasterRecharge',
  'dashStrike',
  'lifesteal',
  'burn',
  'chain',
  'crit',
  'freeze',
  'fireRate',
  'maxHp',
  'damageReduction',
  'riposte',
];

/** Seconds a phase lasts, to know how far into it an enemy is. A kind that lacks a
 *  phase (the boss reads its own attack table) counts as at its end. */
function phaseProgress(e: Enemy): number {
  const spec = ENEMY_TYPES[e.type];
  const total = e.phase === 'chase' ? 0 : spec[e.phase];
  return total > 0 ? 1 - e.timer / total : 1;
}

/** A champion is drawn larger than its kind. */
const drawnSize = (e: Enemy): number => (e.champion ? ROOM_KINDS.championSize : 1);

/** Colour a whole figure for a combat state, glowing in that same colour. */
function paint(fig: Figure, color: number, glow: number): void {
  fig.bodyMat.color.setHex(color);
  fig.bodyMat.emissive.setHex(color);
  fig.bodyMat.emissiveIntensity = glow;
}

/** Back to the figure's own colours, with a faint glow in its hue. */
function paintRest(fig: Figure, hue: number, glow: number): void {
  fig.bodyMat.color.setHex(WHITE);
  fig.bodyMat.emissive.setHex(hue);
  fig.bodyMat.emissiveIntensity = glow;
}
const WHITE = 0xffffff;

/** Which weapon the boss carries: the fight's gimmick, visible before it starts. */
const BOSS_WEAPON: Record<BossGimmick, BossWeapon> = {
  positioning: 'hammer',
  adds: 'staff',
  knockback: 'axe',
  final: 'greatsword',
};
const BOSS_WEAPONS = Object.values(BOSS_WEAPON);

export class EntityRenderer {
  private readonly dangerMarks: DangerMarks;
  private readonly player: Figure;
  private readonly playerGait = newGait();
  /** Sword sweep direction flips with every swing; the bow stays up after a shot. */
  private swingSide: 1 | -1 = 1;
  private prevMeleeCd = 0;
  private prevRangedCd = 0;
  private bowTimer = 0;
  private readonly enemyGaits: Gait[] = [];
  /** The gold ring under a room's champion (never more than one at a time). */
  private readonly championRing: Mesh;
  /** Heat signs, one per enemy slot: the Shield Wall plate and the Short Fuse floor ring. */
  private readonly heatPlates: Mesh[] = [];
  private readonly heatRings: Mesh[] = [];
  private readonly plateRestMat = new MeshBasicMaterial({
    color: FIGURE.heatSigns.plateColor,
    side: DoubleSide,
  });
  private readonly plateBlockedMat = new MeshBasicMaterial({
    color: FIGURE.heatSigns.plateBlockedColor,
    side: DoubleSide,
  });
  private readonly bossGait = newGait();
  /** Reused scratch for a pose — no per-frame allocation. */
  private readonly pose: Pose = { armL: 0, armR: 0, lean: 0 };
  private playerLean = 0;
  private lastNow = 0;

  /** Fake blob shadows (lighting PR-B) — flat soft discs under floating entities
   *  for grounding. Pooled in parallel with each entity pool; share ONE radial-
   *  alpha texture + ONE CircleGeometry (built in initBlobShadows). Cosmetic:
   *  positioned from the rendered location each frame, never read by the sim. */
  private blobGeo!: CircleGeometry;
  private playerBlob!: Mesh;
  private readonly enemyBlobs: Mesh[] = [];
  private bossBlob!: Mesh;
  private readonly pickupBlobs: Mesh[] = [];

  /** One figure pool PER enemy type (slot i mirrors enemy-pool slot i); the
   *  matching-type figure is shown, the other-type figure at i is hidden. */
  private readonly enemyFigs: Record<EnemyType, Figure[]> = { chaser: [], armored: [], ranged: [], swarmer: [], bruiser: [], boss: [], bossadd: [] };
  private readonly mimicFig: Figure;
  private mimicSlot = -1;
  /** Bespoke single boss mesh (Phase 8): a large armored body + head, a glowing
   *  WEAK-SIDE ARC (gimmick #1 tell — a floor wedge tracking the vulnerable angle)
   *  and a floor ring. Not pooled. */
  private readonly bossGroup: Group;
  private readonly bossFig: Figure;
  private readonly bossWeapons: Record<BossWeapon, Group>;
  /** Weak-side floor wedge: spans BOSS.vulnerableArc, baked flat; tracks the rotating
   *  vulnerableAngle each frame via rotation.y (gimmick #1 "hit the glowing side" tell). */
  private readonly bossWeakArc: Mesh;
  private readonly bossWeakArcMat: MeshBasicMaterial;
  /** Telegraph-tell tracking: the active attack's FULL telegraph duration, captured
   *  on entry so the wind-up scale ramp is correct for any attack (slam vs the
   *  longer cleave) AND phase 2's shortened wind-up. e.timer is monotonic, so its
   *  first value on entering 'telegraph' IS the max; reset when the phase leaves. */
  private bossPrevPhase = '';
  private bossPhaseMax = 0;
  private readonly projectiles: Mesh[] = [];
  /** Ranged-enemy bolts (scarlet spheres) — own pool, distinct from player shots. */
  private readonly enemyProjectiles: Mesh[] = [];
  private readonly particles: Mesh[] = [];
  /** Chain-arc bolts (synergy arc PR3) — pooled 2-point lines, one per ChainArc slot;
   *  each has its own material so it can fade independently. */
  private readonly chainArcs: Line[] = [];
  /** Golden chests (PR-B) — pooled 3D chests (base + hinged lid + trim + clasp). The
   *  group bobs/sways/glows while closed; on open (frame-diffed) the lid flings open. */
  private readonly chests: Group[] = [];
  private readonly altar: Group;
  private readonly altarRim: Mesh<TorusGeometry, MeshBasicMaterial>;
  private readonly altarProgress: Mesh<CircleGeometry, MeshBasicMaterial>;
  private readonly deal: AltarDeal = { give: 'melee', get: 'ranged', level: 0 };
  /** Per-chest lid PIVOT groups (rotate to fling the lid open). */
  private readonly chestLids: Group[] = [];
  /** Shared gold material (its emissive pulses globally for the idle glow). */
  private chestGoldMat!: MeshStandardMaterial;
  /** Frame-diff state for the open animation (render-only — the sim has no timer):
   *  previous `opened` flag + the wall-clock ms the open began (-1 = not opening). */
  private readonly chestPrevOpened: boolean[] = [];
  private readonly chestOpenStart: number[] = [];
  /** Accessibility reduce-motion (set by main.ts from Settings, like HUD): stills the
   *  chest idle bob/sway/glow-pulse AND the death POP (the pop is motion; the colored
   *  death burst, being information, is kept). Discrete reveals stay. */
  private reduceMotion = false;
  /** Death POP (juice PR-1): per enemy-slot render state. `enemyPrevActive` frame-
   *  diffs active→false to start a pop; `enemyDyingTimer` counts the pop down so the
   *  dead figure scale-overshoots-then-vanishes before it's hidden. Render-only. */
  private readonly enemyPrevActive: boolean[] = [];
  private readonly enemyDyingTimer: number[] = [];
  /** The room that was active at the end of the last syncEnemies() (-1 = none), so the
   *  next frame can tell a fight given up from a fight won (roomGivenUp). */
  private lastActiveRoom = -1;
  /** Spawn SCALE-IN (juice, B): per enemy-slot, frame-diff active→true sets this to
   *  SPAWN.scaleInDuration; it counts down so the figure scales 0→full (ease-out).
   *  Multiplied on top of the slot's base render scale. Render-only; reduce-motion
   *  leaves it at 0 (instant full size). */
  private readonly enemySpawnTimer: number[] = [];
  /** Boss death-POP (juice PR-5): the bespoke boss mesh isn't a pooled figure, so it
   *  gets its own frame-diff. `bossWasAlive` + the captured last position drive a
   *  grander pop when the boss vanishes (state.boss is nulled the death frame). */
  private bossWasAlive = false;
  private bossDyingTimer = 0;
  private bossDeathX = 0;
  private bossDeathY = 0;
  /** Death-burst tint → shared material cache (built lazily, ≤ a handful of colors,
   *  one-time each — NO per-particle/per-frame allocation). Key 0 = the white spark. */
  private readonly particleMats = new Map<number, MeshBasicMaterial>();
  private readonly trail: Mesh[] = [];
  private readonly trailX: number[] = [];
  private readonly trailY: number[] = [];
  private readonly meleeGroup: Group;
  private readonly meleeMat: MeshBasicMaterial;
  private readonly meleeSector: Mesh;
  private readonly riposteDisc: Mesh;
  private readonly pickups: Mesh[] = [];
  private readonly pickupMats: MeshStandardMaterial[] = [];
  private readonly barriers: Mesh[] = [];
  /** Descent stairs shown once the boss falls (one exit per floor). */
  private readonly stairsRing: Mesh;
  private readonly stairsProgress: Mesh<CircleGeometry, MeshBasicMaterial>;
  private readonly stairsLabel: Sprite;
  // Floating type-icons above each pickup (billboarded — always face the camera).
  private readonly pickupIcons: Sprite[] = [];
  /** One shared icon material per drop kind (cross / arrow / burst). */
  private iconMats!: Record<PickupKind, SpriteMaterial>;
  /** Render-side snapshot of pickup liveness, to detect collection (-> toast + pop). */
  private readonly prevPickupActive: boolean[] = [];
  /** Pickup POP (juice, C): per pickup-slot, the collect frame-diff (active→false +
   *  collected) sets this to PICKUP_POP.popDuration; while >0 the pickup mesh plays a
   *  kind-coloured scale-overshoot-then-collapse + emissive flare instead of an instant
   *  hide. Render-only; reduce-motion keeps the emissive flash but skips the scale. */
  private readonly pickupPopTimer: number[] = [];
  // On-collect toasts ("+HP" / "PIERCE" / "KNOCKBACK") — pooled, per-toast material.
  private readonly toasts: Sprite[] = [];
  private readonly toastLife: number[] = [];
  /** One shared toast texture per drop kind. */
  private toastTex!: Record<PickupKind, CanvasTexture>;
  private toastAspect = 4;
  /** WILDFIRE discovery cue (juice, A): a single world-space "WILDFIRE!" label, fired
   *  ONCE per run on the first wildfire kill (state.run.wildfireKills 0→1) at the kill
   *  position, then quiet until the counter resets (new run). `wildfireLabel` is the
   *  pooled sprite; `wildfireLife` counts its rise+fade; `prevWildfireKills` + `wildfireCued`
   *  drive the once-per-run latch (re-armed when the counter drops on a new run). */
  private wildfireLabel!: Sprite;
  private wildfireAspect = 4;
  private wildfireLife = 0;
  private prevWildfireKills = 0;
  private wildfireCued = false;
  // CHEST CHOICE legibility (#chest-clarity): per-pair tether LINE + "CHOOSE ONE"
  // billboard, keyed off two active pickups sharing a pairId. Pooled to the max
  // simultaneous pairs (floor(POOL.pickups / 2)). Driven purely by sim state — when
  // the choice resolves the pair is gone and these hide automatically.
  private readonly pairLinks: Line[] = [];
  private readonly pairLabels: Sprite[] = [];
  /** Shared "CHOOSE ONE" label material (one prompt, pulsed together). */
  private pairLabelMat!: SpriteMaterial;

  /** Reused scratch for the resolved aim direction — no per-frame allocation. */
  private readonly aim: Vec2 = { x: 0, y: 0 };

  constructor(scene: Scene) {
    this.dangerMarks = new DangerMarks(scene);
    // --- Player figure ---
    const heroShape = buildShape('player');
    this.player = makeFigure(heroShape, PALETTE.player, FIGURE.glow.player);
    scene.add(this.player.group);

    // --- Dash trail: faded ghosts of the player BODY (shared geometry) ---
    for (let i = 0; i < VFX.trailLength; i++) {
      const m = new Mesh(
        heroShape.body.solid,
        new MeshBasicMaterial({ color: PALETTE.player, transparent: true, opacity: 0 }),
      );
      m.scale.setScalar(FIGURE.size);
      m.visible = false;
      this.trail.push(m);
      this.trailX.push(0);
      this.trailY.push(0);
      scene.add(m);
    }

    // --- Enemy figures: one pool PER type (shared geometry per type, per-enemy
    // materials). Slot i has a figure of every kind; syncEnemies shows the one that
    // matches the enemy in that slot. ---
    for (const kind of ENEMY_KINDS) {
      const shape = buildShape(kind);
      for (let i = 0; i < POOL.enemies; i++) {
        const fig = makeFigure(shape, ENEMY_BODY_COLOR[kind], FIGURE.glow.enemy);
        fig.group.visible = false;
        this.enemyFigs[kind].push(fig);
        scene.add(fig.group);
      }
    }
    this.mimicFig = makeFigure(buildShape('mimic'), PALETTE.chest, FIGURE.glow.enemy);
    this.mimicFig.group.visible = false;
    scene.add(this.mimicFig.group);
    this.championRing = new Mesh(
      new TorusGeometry(FIGURE.championRing.radius, FIGURE.championRing.tube, 6, 32).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ color: PALETTE.crit }),
    );
    this.championRing.visible = false;
    scene.add(this.championRing);
    // Heat signs: made once per enemy slot, shared geometry, toggled in syncHeatSigns.
    {
      const H = FIGURE.heatSigns;
      const plateGeo = new CylinderGeometry(H.plateRadius, H.plateRadius, H.plateHeight, 10, 1, true, Math.PI / 2 - H.plateArc / 2, H.plateArc);
      const ringGeo = new TorusGeometry(HEAT.fuseReach, H.ringTube, 6, 48).rotateX(-Math.PI / 2);
      const ringMat = new MeshBasicMaterial({ color: PALETTE.enemyTelegraph });
      for (let i = 0; i < POOL.enemies; i++) {
        const plate = new Mesh(plateGeo, this.plateRestMat);
        plate.visible = false;
        scene.add(plate);
        this.heatPlates.push(plate);
        const ring = new Mesh(ringGeo, ringMat);
        ring.visible = false;
        scene.add(ring);
        this.heatRings.push(ring);
      }
    }
    // Seed per-slot death-pop + spawn scale-in state (one entry per enemy pool slot).
    for (let i = 0; i < POOL.enemies; i++) {
      this.enemyPrevActive.push(false);
      this.enemyDyingTimer.push(0);
      this.enemySpawnTimer.push(0);
      this.enemyGaits.push(newGait());
    }

    // --- Projectiles (pooled, shared material) ---
    const projGeo = new BoxGeometry(VFX.boltLength, VFX.boltWidth, VFX.boltWidth);
    const projMat = new MeshBasicMaterial({ color: PALETTE.projectile });
    for (let i = 0; i < POOL.projectiles; i++) {
      const m = new Mesh(projGeo, projMat);
      m.visible = false;
      this.projectiles.push(m);
      scene.add(m);
    }

    // --- Enemy bolts (pooled, shared material): scarlet SPHERES — a distinct
    // shape from the player's blue bolt, so "incoming red ball" never reads as
    // "my shot". ---
    const eProjGeo = new SphereGeometry(ENEMY_PROJ.radius, 10, 10);
    const eProjMat = new MeshBasicMaterial({ color: PALETTE.enemyProjectile });
    for (let i = 0; i < POOL.enemyProjectiles; i++) {
      const m = new Mesh(eProjGeo, eProjMat);
      m.visible = false;
      this.enemyProjectiles.push(m);
      scene.add(m);
    }

    // --- Hit-spark particles (pooled). The default WHITE spark is the tint-0
    // material; death bursts swap to a per-hue material from the lazy cache. ---
    const partGeo = new BoxGeometry(VFX.particleSize, VFX.particleSize, VFX.particleSize);
    const partMat = new MeshBasicMaterial({ color: PALETTE.spark });
    this.particleMats.set(0, partMat); // tint 0 = white spark (hits / dodge / player death)
    for (let i = 0; i < POOL.particles; i++) {
      const m = new Mesh(partGeo, partMat);
      m.visible = false;
      this.particles.push(m);
      scene.add(m);
    }

    // --- Chain-arc bolts (pooled lines; synergy arc PR3). Each is a 2-vertex line
    // with its own transparent material so it fades by life/maxLife independently. ---
    for (let i = 0; i < POOL.chainArcs; i++) {
      const geo = new BufferGeometry();
      geo.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 0, 0, 0], 3));
      const mat = new LineBasicMaterial({ color: PALETTE.chainArc, transparent: true, opacity: 0 });
      const line = new Line(geo, mat);
      line.visible = false;
      this.chainArcs.push(line);
      scene.add(line);
    }

    // --- CHEST CHOICE legibility: a warm-gold tether LINE + a shared "CHOOSE ONE"
    // billboard per paired set. Pooled to the max concurrent pairs. The line color is
    // chest-gold (NOT the cyan chain bolt) so it never reads as combat. ---
    const pairSlots = Math.floor(POOL.pickups / 2);
    const chooseLabel = textTexture(CHEST_CHOICE.labelText, cssHex(PALETTE.pairLink));
    this.pairLabelMat = new SpriteMaterial({ map: chooseLabel.tex, transparent: true, depthTest: false });
    for (let i = 0; i < pairSlots; i++) {
      const geo = new BufferGeometry();
      geo.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 0, 0, 0], 3));
      const mat = new LineBasicMaterial({ color: PALETTE.pairLink, transparent: true, opacity: CHEST_CHOICE.linkOpacity });
      const line = new Line(geo, mat);
      line.visible = false;
      this.pairLinks.push(line);
      scene.add(line);

      const label = new Sprite(this.pairLabelMat);
      label.scale.set(CHEST_CHOICE.labelSize * chooseLabel.aspect, CHEST_CHOICE.labelSize, 1);
      label.visible = false;
      this.pairLabels.push(label);
      scene.add(label);
    }

    // --- Golden chests (v2): the ICONOGRAPHIC chest — a BASE box + a DOMED lid (a
    // faceted barrel/half-cylinder, the #1 chest cue) + dark-METAL two-tone banding
    // (a seam band + two vertical front straps) + a front LOCK. Gold body with the
    // emissive "treasure" glow (on the gold, not the metal); dark iron-bronze metal
    // for contrast. The domed lid is a cylinder laid on its side inside the hinge
    // PIVOT (back-top edge) so the existing open-fling + mimic-wobble animate it
    // unchanged. Geometries shared across the pool; one Group per chest. ---
    const bs = CHEST.bodySize;
    const baseGeo = new BoxGeometry(bs, CHEST.baseHeight, bs);
    // Domed lid: a cylinder (axis laid along the chest WIDTH via rotation.z) so the top
    // curves — the lower half tucks into the base, the upper half is the visible dome.
    const lidGeo = new CylinderGeometry(CHEST.lidRadius, CHEST.lidRadius, bs, CHEST.lidSegments);
    // Dark-metal detail (shared): seam band, a vertical strap, the lock.
    const seamGeo = new BoxGeometry(bs * 1.06, CHEST.baseHeight * 0.16, bs * 1.06);
    const strapGeo = new BoxGeometry(CHEST.strapWidth, CHEST.baseHeight, CHEST.strapProud);
    const lockGeo = new BoxGeometry(bs * 0.2, CHEST.baseHeight * 0.5, CHEST.strapProud * 1.6);
    this.chestGoldMat = new MeshStandardMaterial({
      color: PALETTE.chest,
      emissive: PALETTE.chest,
      emissiveIntensity: CHEST.emissive,
    });
    const metalMat = new MeshStandardMaterial({
      color: PALETTE.chestMetal,
      emissive: PALETTE.chestMetal,
      emissiveIntensity: CHEST.trimEmissive,
    });
    const frontZ = -bs / 2 - CHEST.strapProud / 2; // proud of the front face (z = -bs/2)
    for (let i = 0; i < POOL.chests; i++) {
      const group = new Group();
      // Gold base box, sitting on the group floor (origin y = 0).
      const base = new Mesh(baseGeo, this.chestGoldMat);
      base.position.y = CHEST.baseHeight / 2;
      // Dark seam band at the lid/base join.
      const seam = new Mesh(seamGeo, metalMat);
      seam.position.y = CHEST.baseHeight;
      // Two vertical straps down the front face.
      const strapL = new Mesh(strapGeo, metalMat);
      strapL.position.set(-CHEST.strapInset, CHEST.baseHeight / 2, frontZ);
      const strapR = new Mesh(strapGeo, metalMat);
      strapR.position.set(CHEST.strapInset, CHEST.baseHeight / 2, frontZ);
      // Front LOCK, centred on the seam — the cue that kills "is it a chest?".
      const lock = new Mesh(lockGeo, metalMat);
      lock.position.set(0, CHEST.baseHeight, -bs / 2 - CHEST.strapProud * 0.8);
      // Hinge pivot at the BACK-top edge; the domed lid sits forward of it (cylinder
      // on its side: rotation.z puts the axis along X = the chest width).
      const lidPivot = new Group();
      lidPivot.position.set(0, CHEST.baseHeight, bs / 2);
      const lid = new Mesh(lidGeo, this.chestGoldMat);
      lid.rotation.z = Math.PI / 2;
      lid.position.set(0, 0, -bs / 2);
      lidPivot.add(lid);
      group.add(base, seam, strapL, strapR, lock, lidPivot);
      group.visible = false;
      this.chests.push(group);
      this.chestLids.push(lidPivot);
      this.chestPrevOpened.push(false);
      this.chestOpenStart.push(-1);
      scene.add(group);
    }

    const stone = new Mesh(
      new CylinderGeometry(ALTAR.radius, ALTAR.radius, ALTAR.stoneHeight, ALTAR.segments),
      new MeshStandardMaterial({ color: PALETTE.altarStone }),
    );
    stone.position.y = ALTAR.stoneHeight / 2;
    const rimRadius = ALTAR.radius - ALTAR.rimTube;
    this.altarRim = new Mesh(
      new TorusGeometry(rimRadius, ALTAR.rimTube, ALTAR.rimSides, ALTAR.segments).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ color: PALETTE.altarGlow, toneMapped: false }),
    );
    this.altarRim.position.y = ALTAR.stoneHeight;
    this.altarProgress = new Mesh(
      new CircleGeometry(rimRadius - ALTAR.rimTube, ALTAR.segments).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ color: PALETTE.altarGlow, toneMapped: false }),
    );
    this.altarProgress.position.y = ALTAR.stoneHeight + ALTAR.discLift;
    this.altar = new Group();
    this.altar.add(stone, this.altarRim, this.altarProgress);
    this.altar.visible = false;
    scene.add(this.altar);

    // --- Melee swing (flat sector, oriented via a parent group) ---
    // Uses the dedicated melee verb colour (no longer aliases the player body).
    this.meleeMat = new MeshBasicMaterial({ color: PALETTE.melee, transparent: true, opacity: 0 });
    this.meleeSector = new Mesh(
      new CircleGeometry(MELEE.range, 18, -MELEE.halfArc, MELEE.halfArc * 2),
      this.meleeMat,
    );
    this.riposteDisc = new Mesh(new CircleGeometry(RIPOSTE.radius * ROOM.tileSize), this.meleeMat);
    this.meleeSector.rotation.x = this.riposteDisc.rotation.x = -Math.PI / 2;
    this.meleeGroup = new Group();
    this.meleeGroup.add(this.meleeSector, this.riposteDisc);
    this.showRiposteSwing(false);
    this.meleeGroup.visible = false;
    scene.add(this.meleeGroup);

    // --- Pickups (pooled; per-pickup material so health/buff can recolour) ---
    const pickGeo = new BoxGeometry(PICKUP.size, PICKUP.size, PICKUP.size);
    for (let i = 0; i < POOL.pickups; i++) {
      const mat = new MeshStandardMaterial({
        color: PALETTE.pickupHealth,
        emissive: PALETTE.pickupHealth,
        emissiveIntensity: VFX.pickupEmissive,
        roughness: 0.4,
      });
      const m = new Mesh(pickGeo, mat);
      m.visible = false;
      this.pickups.push(m);
      this.pickupMats.push(mat);
      scene.add(m);
    }

    // --- Pickup type-icons: a billboard glyph per kind (cross = health, arrow =
    // pierce, burst = knockback) so the drop's MEANING reads at a glance, not
    // just its colour. One shared material per kind; one pooled sprite per slot. ---
    this.iconMats = {} as Record<PickupKind, SpriteMaterial>;
    for (const kind of DROP_KINDS) {
      const mat = new SpriteMaterial({ transparent: true });
      mat.map = iconTexture((g, s) => DROP_GLYPH[kind](g, s, cssHex(DROP_COLOR[kind])));
      this.iconMats[kind] = mat;
    }
    for (let i = 0; i < POOL.pickups; i++) {
      const sp = new Sprite(this.iconMats.health);
      sp.scale.set(PICKUP.iconSize, PICKUP.iconSize, 1);
      sp.visible = false;
      this.pickupIcons.push(sp);
      this.prevPickupActive.push(false);
      this.pickupPopTimer.push(0);
      scene.add(sp);
    }

    // --- On-collect toasts (pooled; each its own material so they fade
    // independently). One shared texture per kind, swapped onto a toast on fire. ---
    this.toastTex = {} as Record<PickupKind, CanvasTexture>;
    for (const kind of DROP_KINDS) {
      const t = textTexture(POWER_TEXT[kind].name, cssHex(DROP_COLOR[kind]));
      this.toastTex[kind] = t.tex;
      this.toastAspect = t.aspect; // identical for all (fixed 256x64 canvas)
    }
    for (let i = 0; i < TOAST.count; i++) {
      const sp = new Sprite(new SpriteMaterial({ transparent: true, opacity: 0, depthTest: false }));
      sp.scale.set(TOAST.size * this.toastAspect, TOAST.size, 1);
      sp.visible = false;
      sp.renderOrder = 10;
      this.toasts.push(sp);
      this.toastLife.push(0);
      scene.add(sp);
    }

    // --- WILDFIRE discovery cue (A): one world-space label, fired once per run on the
    // first wildfire kill. Hot-ember text (reusing the toast pill texture), drawn above
    // everything so it reads through the fight; hidden until triggered. ---
    {
      const t = textTexture('WILDFIRE!', cssHex(PALETTE.enemyBurning));
      this.wildfireAspect = t.aspect;
      const mat = new SpriteMaterial({ map: t.tex, transparent: true, opacity: 0, depthTest: false });
      this.wildfireLabel = new Sprite(mat);
      this.wildfireLabel.scale.set(WILDFIRE_CUE.size * this.wildfireAspect, WILDFIRE_CUE.size, 1);
      this.wildfireLabel.visible = false;
      this.wildfireLabel.renderOrder = 11; // above toasts
      scene.add(this.wildfireLabel);
    }

    // --- Locked-door barriers (pooled; shared translucent material) ---
    // Each cell is a small grid of glowing bars over a lit floor patch: it reads as
    // "shut" and, unlike a solid block, never hides what stands behind it.
    const barParts: BufferGeometry[] = [];
    const o = ROOM.tileSize * BARRIER.barOffset;
    for (const [bx, bz] of [[-o, -o], [-o, o], [o, -o], [o, o]]) {
      barParts.push(new CylinderGeometry(BARRIER.barRadius, BARRIER.barRadius, BARRIER.height, 6).translate(bx, BARRIER.height / 2, bz));
    }
    barParts.push(
      new BoxGeometry(ROOM.tileSize, BARRIER.patchThickness, ROOM.tileSize).translate(0, BARRIER.patchThickness / 2, 0),
    );
    const barGeo = mergeGeometries(barParts);
    const barMat = new MeshBasicMaterial({
      color: PALETTE.barrier,
      transparent: true,
      opacity: BARRIER.opacity,
    });
    for (let i = 0; i < BARRIER.renderMax; i++) {
      const m = new Mesh(barGeo, barMat);
      m.visible = false;
      this.barriers.push(m);
      scene.add(m);
    }

    // Descent stairs: a floor ring, progress disc and billboarded "DESCEND" glyph.
    this.stairsRing = new Mesh(
      new TorusGeometry(STAIRS.ringRadius, STAIRS.ringTube, 8, 32),
      new MeshBasicMaterial({ color: PALETTE.stairs, transparent: true, opacity: STAIRS.ringOpacity }),
    );
    this.stairsRing.rotation.x = -Math.PI / 2; // lay flat on the floor
    this.stairsRing.visible = false;
    this.stairsProgress = new Mesh(
      new CircleGeometry(STAIRS.discRadius).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ color: PALETTE.stairs, toneMapped: false }),
    );
    this.stairsProgress.visible = false;
    scene.add(this.stairsRing, this.stairsProgress);

    // --- Bespoke BOSS mesh (Phase 8): a large armored body + head, a bright
    // WEAK-POINT marker that orbits to the vulnerable side (gimmick #1 tell), and
    // a floor ring. One per floor (the boss room); shown only while it lives. ---
    {
      this.bossFig = makeFigure(buildShape('boss'), PALETTE.enemyBoss, FIGURE.glow.boss);
      this.bossWeapons = addBossWeapons(this.bossFig);
      // The WEAK-SIDE ARC: a bright green floor wedge spanning the TRUE vulnerable arc
      // (BOSS.vulnerableArc, 120°), so the player sees WHERE the weak side is AND HOW
      // WIDE the hittable wedge is — "stand in the glow". RingGeometry's thetaStart/
      // thetaLength make the annular sector; centred on local theta 0 (thetaStart =
      // -arc/2) so a single rotation.y in syncBoss aims it at the sim's vulnerableAngle.
      // The flatness is BAKED into the geometry (rotateX) so that per-frame rotation.y
      // cleanly spins the wedge in the floor plane (no Euler-order coupling). Unlit +
      // bright (MeshBasicMaterial) so it flares through the bloom like the other tells.
      this.bossWeakArcMat = new MeshBasicMaterial({
        color: PALETTE.enemyBossWeak,
        transparent: true,
        opacity: BOSS_VFX.weakArcOpacityMax,
        side: DoubleSide,
        depthWrite: false,
      });
      const weakArcGeo = new RingGeometry(
        BOSS_VFX.weakArcInner,
        BOSS_VFX.weakArcOuter,
        BOSS_VFX.weakArcSegments,
        1,
        -BOSS.vulnerableArc / 2,
        BOSS.vulnerableArc,
      );
      weakArcGeo.rotateX(-Math.PI / 2); // lay flat on the floor (baked, not via mesh.rotation)
      this.bossWeakArc = new Mesh(weakArcGeo, this.bossWeakArcMat);
      this.bossWeakArc.position.y = BOSS_VFX.weakArcHeight;
      this.bossWeakArc.renderOrder = 1; // draw over the floor decal cleanly
      const ring = new Mesh(
        new TorusGeometry(BOSS_VFX.ringRadius, BOSS_VFX.ringTube, 8, 32),
        new MeshBasicMaterial({ color: PALETTE.enemyBoss, transparent: true, opacity: 0.5 }),
      );
      ring.rotation.x = -Math.PI / 2;
      this.bossGroup = this.bossFig.group;
      this.bossGroup.add(this.bossWeakArc, ring);
      this.bossGroup.visible = false;
      scene.add(this.bossGroup);
    }

    const descendLabel = textTexture('DESCEND', cssHex(PALETTE.stairs));
    this.stairsLabel = new Sprite(
      new SpriteMaterial({ map: descendLabel.tex, transparent: true, depthTest: false }),
    );
    this.stairsLabel.scale.set(STAIRS.glyphSize * descendLabel.aspect, STAIRS.glyphSize, 1);
    this.stairsLabel.visible = false;
    this.stairsLabel.renderOrder = 10;
    scene.add(this.stairsLabel);

    this.initBlobShadows(scene);
  }

  /** Build the shared blob-shadow texture + geometry once, then the per-entity
   *  blob pools (parallel to the figure/pickup pools). One texture + one geometry
   *  are shared across every blob; only the per-type material (opacity) and the
   *  per-mesh scale (radius) + position differ. */
  private initBlobShadows(scene: Scene): void {
    // Shared radial-alpha texture: opaque black core fading to transparent edge —
    // the soft shadow falloff. Generated once on a small canvas.
    const px = 64;
    const cv = document.createElement('canvas');
    cv.width = cv.height = px;
    const ctx = cv.getContext('2d')!;
    const g = ctx.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2);
    g.addColorStop(0, `rgba(0,0,0,${BLOB.coreAlpha})`);
    g.addColorStop(BLOB.coreStop, `rgba(0,0,0,${BLOB.coreAlpha})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, px, px);
    const tex = new CanvasTexture(cv);

    // Unit disc (radius 1), laid flat per-mesh via rotation.x; radius set by scale.
    this.blobGeo = new CircleGeometry(1, BLOB.segments);

    // One material per entity type (shared across that type's pool). Unlit,
    // transparent, depthWrite off so blobs never occlude each other or z-fight.
    const makeMat = (opacity: number): MeshBasicMaterial =>
      new MeshBasicMaterial({ map: tex, color: 0x000000, transparent: true, opacity, depthWrite: false });
    const playerMat = makeMat(BLOB.player.opacity);
    const enemyMat = makeMat(BLOB.enemy.opacity);
    const bossMat = makeMat(BLOB.boss.opacity);
    const pickupMat = makeMat(BLOB.pickup.opacity);

    const makeBlob = (mat: MeshBasicMaterial, radius: number): Mesh => {
      const m = new Mesh(this.blobGeo, mat);
      m.rotation.x = -Math.PI / 2; // lay the disc flat on the floor (XZ plane)
      m.scale.setScalar(radius);
      m.position.y = BLOB.y;
      m.visible = false;
      m.renderOrder = -1; // draw under the entities (after the opaque floor)
      scene.add(m);
      return m;
    };

    this.playerBlob = makeBlob(playerMat, BLOB.player.radius);
    this.bossBlob = makeBlob(bossMat, BLOB.boss.radius);
    for (let i = 0; i < POOL.enemies; i++) this.enemyBlobs.push(makeBlob(enemyMat, BLOB.enemy.radius));
    for (let i = 0; i < POOL.pickups; i++) this.pickupBlobs.push(makeBlob(pickupMat, BLOB.pickup.radius));
  }

  /** Sync all meshes to the interpolated game state. Read-only on `state`. */
  sync(state: GameState, alpha: number, intent: InputIntent): void {
    const now = performance.now();
    const frameDt = this.lastNow === 0 ? 1 / 60 : Math.min(0.1, (now - this.lastNow) / 1000);
    this.lastNow = now;

    const p = state.player;
    const px = lerp(p.prevX, p.x, alpha);
    const py = lerp(p.prevY, p.y, alpha);

    // --- Player figure ---
    this.player.group.position.set(px, 0, py);
    this.player.group.visible = p.alive;
    // Blob shadow on the floor under the player (grounds the figure).
    this.playerBlob.position.set(px, BLOB.y, py);
    this.playerBlob.visible = p.alive;

    const aim = heroFacing(p, intent, this.aim);
    this.player.group.rotation.y = Math.atan2(-aim.y, aim.x);

    // State recolour/emissive (priority: hit-flash > dodge > i-frame glow >
    // Riposte > resting). Same legibility contract as the cube (PR #11) — applied to the
    // whole figure via the shared body/head material; the cube STAYS VISIBLE.
    const invuln = p.iframeTimer > 0;
    const dodging = p.dodgeFxTimer > 0;
    if (p.hitFlashTimer > 0) paint(this.player, PALETTE.hitFlash, VFX.invulnEmissive);
    else if (dodging) paint(this.player, PALETTE.dodge, VFX.dodgeEmissive);
    else if (invuln) paint(this.player, PALETTE.invuln, VFX.invulnEmissive);
    else if (riposteReady(p)) paint(this.player, PALETTE.melee, VFX.invulnEmissive);
    else paintRest(this.player, PALETTE.player, FIGURE.glow.player);

    // "Powered" throb while invulnerable / mid-dodge (render-only clock).
    const pulse =
      invuln || dodging
        ? 1 + VFX.invulnPulse * (0.5 + 0.5 * Math.sin(now * 0.001 * VFX.invulnPulseRate))
        : 1;
    this.player.group.scale.setScalar(pulse);

    // Dash lean — the figure tips forward (toward local +x = front) during the
    // committed burst, eased so it isn't a pop.
    const targetLean = p.dashTimer > 0 ? FIGURE.dashLean : 0;
    this.playerLean += (targetLean - this.playerLean) * (1 - Math.exp(-FIGURE.leanLerp * frameDt));
    this.movePlayer(p, px, py, now, frameDt);

    this.syncTrail(p, px, py);
    const mimicWobbling = this.syncChests(state, now);
    this.syncEnemies(state, alpha, px, py, now, frameDt, mimicWobbling);
    this.syncHeatSigns(state, alpha);
    this.syncBoss(state, alpha, px, py, now, frameDt);
    this.dangerMarks.sync(state, alpha);
    this.syncProjectiles(state, alpha);
    this.syncEnemyProjectiles(state, alpha);
    this.syncParticles(state);
    this.syncChainArcs(state);
    this.syncAltar(state);
    this.syncMelee(p, px, py, aim.x, aim.y);
    this.syncPickups(state, now, frameDt);
    this.syncPairChoice(state, now);
    this.syncToasts(frameDt);
    this.syncBarriers(state);
    this.syncStairs(state, now);
  }

  /** Heat signs: a steel plate in front of each enemy that stops bolts (Shield Wall), brighter
   *  while a bolt was just stopped, and a ring on the floor at the burst reach around each
   *  lit enemy (Short Fuse). Pure read of the sim: nothing here feeds back. */
  private syncHeatSigns(state: GameState, alpha: number): void {
    const H = FIGURE.heatSigns;
    for (let i = 0; i < this.heatPlates.length; i++) {
      const e = state.enemies[i];
      const plate = this.heatPlates[i];
      const ring = this.heatRings[i];
      plate.visible = false;
      ring.visible = false;
      if (!e || !e.active || e.type === 'boss') continue;
      const ex = lerp(e.prevX, e.x, alpha);
      const ey = lerp(e.prevY, e.y, alpha);
      if (guards(e, state.config.heat)) {
        const px = state.player.x;
        const py = state.player.y;
        plate.position.set(ex, H.plateY, ey);
        plate.rotation.y = Math.atan2(-(py - ey), px - ex); // the same facing as the figure
        plate.scale.setScalar(drawnSize(e));
        plate.material = e.blockTimer > 0 ? this.plateBlockedMat : this.plateRestMat;
        plate.visible = true;
      }
      if (e.fuse > 0) {
        ring.position.set(ex, H.ringY, ey);
        ring.visible = true;
      }
    }
  }

  /** The hero's limbs: steps under the body, the sword sweep, the bow, the cape. */
  private movePlayer(p: GameState['player'], px: number, py: number, now: number, dt: number): void {
    const f = this.player;
    const P = FIGURE.player;
    this.walk(f, this.playerGait, px, py, now, dt);

    // A cooldown that went up means the swing or the shot happened this frame.
    if (p.meleeCdTimer > this.prevMeleeCd) this.swingSide = this.swingSide === 1 ? -1 : 1;
    if (p.rangedCdTimer > this.prevRangedCd) this.bowTimer = P.bowHold;
    this.prevMeleeCd = p.meleeCdTimer;
    this.prevRangedCd = p.rangedCdTimer;

    const swing = Math.sin(this.playerGait.step) * this.playerGait.amount * FIGURE.gait.armSwing;
    let lean = this.playerLean;
    f.armR.rotation.set(0, 0, P.armR - swing);
    if (p.meleeCdTimer > 0) {
      const t = 1 - p.meleeCdTimer / MELEE.cooldown;
      const from = this.swingSide === 1 ? P.swingFrom : P.swingTo;
      const to = this.swingSide === 1 ? P.swingTo : P.swingFrom;
      const sweep = Math.min(1, t / P.sweepPart);
      const back = Math.max(0, Math.min(1, (t - P.sweepPart) / P.returnPart));
      f.armR.rotation.y = lerp(lerp(from, to, sweep), 0, back);
      f.armR.rotation.z = P.armR;
      f.inner.rotation.y = f.armR.rotation.y * P.swingLean;
      lean += P.swingLean * (1 - back);
    } else {
      f.inner.rotation.y = 0;
    }
    f.inner.rotation.z = -lean;

    this.bowTimer = Math.max(0, this.bowTimer - dt);
    const kick = this.bowTimer > 0 ? P.recoil * Math.max(0, 1 - (P.bowHold - this.bowTimer) / RANGED.cooldown) : 0;
    const armL = this.bowTimer > 0 ? P.bowUp + kick : P.armL + swing;
    f.armL.rotation.z += (armL - f.armL.rotation.z) * (1 - Math.exp(-P.armEase * dt));
  }

  /** Steps, bob and cape, shared by the hero, the enemies and the boss. */
  private walk(f: Figure, g: Gait, x: number, y: number, now: number, dt: number): void {
    advanceGait(g, x, y, f.group.rotation.y, dt);
    const swing = legSwing(g);
    f.hips.rotation.y = g.turn;
    f.legL.rotation.z = swing;
    f.legR.rotation.z = -swing;
    f.inner.position.y = walkBob(g);
    const C = FIGURE.cape;
    const flutter = this.reduceMotion ? 0 : Math.sin(now * C.flutterRate) * C.flutter * g.amount;
    f.cape.rotation.z = C.rest + C.perSpeed * g.amount * Math.max(0, g.forward) + flutter;
  }

  /** An enemy's limbs: its steps, and the wind-up and blow of its attack. */
  private moveEnemy(f: Figure, e: Enemy, g: Gait, x: number, y: number, now: number, dt: number): void {
    this.walk(f, g, x, y, now, dt);
    const pose = attackPose(this.pose, posesFor(e.type), e.phase, phaseProgress(e));
    const swing = Math.sin(g.step) * g.amount * FIGURE.gait.armSwing;
    f.armL.rotation.z = pose.armL + swing;
    f.armR.rotation.z = pose.armR - swing;
    f.inner.rotation.z = -pose.lean;
    if (e.type === 'swarmer') {
      // A beetle crawls: its legs turn sideways, and they stay on the floor.
      const crawl = Math.sin(g.step * 2) * g.amount * FIGURE.gait.crawlSwing;
      f.legL.rotation.set(0, crawl, 0);
      f.legR.rotation.set(0, -crawl, 0);
    } else if (e.type === 'ranged' || e.type === 'bossadd') {
      const H = FIGURE.hover;
      f.inner.position.y = H.height + (this.reduceMotion ? 0 : Math.sin(now * H.rate + x) * H.amp);
    }
  }

  /** Show the open exit and its hold progress. */
  private syncStairs(state: GameState, now: number): void {
    const s = state.stairs;
    this.stairsRing.visible = s.active;
    // DESCEND would lie across CHOOSE ONE: it waits until the boss's choice is made.
    this.stairsLabel.visible = s.active && openChoice(state.pickups, s.roomIndex) === null;
    this.stairsProgress.visible = s.active && s.held > 0;
    if (!s.active) return;
    const pulse = 1 + STAIRS.pulseAmp * (0.5 + 0.5 * Math.sin(now * 0.001 * STAIRS.pulseRate));
    this.stairsRing.position.set(s.x, STAIRS.ringHeight, s.y);
    this.stairsRing.scale.setScalar(pulse);
    this.stairsLabel.position.set(s.x, STAIRS.glyphHeight, s.y);
    if (this.stairsProgress.visible) {
      this.stairsProgress.position.set(s.x, STAIRS.discHeight, s.y);
      this.stairsProgress.scale.setScalar(s.held / DESCENT.holdSec);
    }
  }

  private syncAltar(state: GameState): void {
    const altar = state.altar;
    this.altar.visible = altar.roomIndex >= 0;
    if (!this.altar.visible) return;
    this.altar.position.set(altar.x, 0, altar.y);

    const canTrade = state.rooms[altar.roomIndex].phase === 'cleared' && altarDeal(state, this.deal) !== null;
    const rim = this.altarRim.material.color;
    if (altar.got !== null) rim.setHex(PALETTE.altarSpent);
    else {
      const glow = this.reduceMotion ? 1 : 1 + ALTAR.pulseAmp * Math.sin(this.lastNow * 0.001 * ALTAR.pulseRate);
      rim.setHex(PALETTE.altarGlow).multiplyScalar(canTrade ? glow : ALTAR.dimGlow);
    }

    this.altarProgress.visible = canTrade && altar.held > 0;
    if (this.altarProgress.visible) this.altarProgress.scale.setScalar(altar.held / ALTAR.holdSec);
  }

  private syncPickups(state: GameState, now: number, frameDt: number): void {
    const bob = Math.sin(now * 0.001 * PICKUP.bobRate) * PICKUP.bob;
    for (let i = 0; i < this.pickups.length; i++) {
      const pk = state.pickups[i];
      const m = this.pickups[i];
      const icon = this.pickupIcons[i];

      // Collection = active last frame, inactive now. A pickup deactivates two ways:
      // COLLECTED (taken → pk.collected) or DISCARDED (a rejected pair-sibling, the
      // #70 1-of-2 link). Toast + POP ONLY the collected one — else the discarded sibling
      // also announces itself ("both toasts" bug). Fire a rising "+HP" / "PIERCE" toast.
      if (this.prevPickupActive[i] && !pk.active && pk.collected) {
        this.spawnToast(pk.x, pk.y, pk.kind);
        // Pickup POP (C): arm the on-collect pop (kind-coloured). A SUBTLE accent that
        // layers with the toast (co-located) + the HUD chip flare — not a competing burst.
        this.pickupPopTimer[i] = PICKUP_POP.popDuration;
      }
      this.prevPickupActive[i] = pk.active;

      if (!pk.active) {
        // Pickup POP (C): while the pop runs, keep the mesh visible playing a kind-
        // coloured scale-overshoot-then-collapse + an emissive flare that fades, instead
        // of an instant hide. reduce-motion pins the scale (motion gated) but keeps the
        // emissive flash (information). pk.kind / pk.x / pk.y persist until the slot recycles.
        if (this.pickupPopTimer[i] > 0) {
          this.pickupPopTimer[i] = Math.max(0, this.pickupPopTimer[i] - frameDt);
          const tr = this.pickupPopTimer[i];
          const frac = tr / PICKUP_POP.popDuration; // 1 → 0
          const color = DROP_COLOR[pk.kind];
          m.visible = true;
          m.position.set(pk.x, PICKUP.height + bob, pk.y);
          m.scale.setScalar(this.reduceMotion ? 1 : pickupPopScale(tr));
          const mat = this.pickupMats[i];
          mat.color.setHex(color);
          mat.emissive.setHex(color);
          mat.emissiveIntensity = VFX.pickupEmissive + (PICKUP_POP.flashEmissive - VFX.pickupEmissive) * frac;
          icon.visible = false;
          this.pickupBlobs[i].visible = false;
        } else {
          m.visible = false;
          icon.visible = false;
          this.pickupBlobs[i].visible = false;
        }
        continue;
      }
      this.pickupPopTimer[i] = 0; // live again → cancel any lingering pop on this slot
      const color = DROP_COLOR[pk.kind];
      m.visible = true;
      m.position.set(pk.x, PICKUP.height + bob, pk.y);
      // Blob stays on the FLOOR (not at the bob height) — grounds the float.
      this.pickupBlobs[i].position.set(pk.x, BLOB.y, pk.y);
      this.pickupBlobs[i].visible = true;
      m.rotation.y = now * PICKUP.spinRate;
      // PRESENTATION beckon: while a pick is in its spawn grace (chest 1-of-2 choice,
      // not yet collectable) it swells + pulses so the "choose one" reads clearly.
      const present = pk.spawnGrace > 0 ? 1 + PICKUP.presentPulse * (0.5 + 0.5 * Math.sin(now * PICKUP.presentPulseRate)) : 1;
      m.scale.setScalar(present);
      const mat = this.pickupMats[i];
      mat.color.setHex(color);
      mat.emissive.setHex(color);
      mat.emissiveIntensity = VFX.pickupEmissive; // resting (restore after a pop left it raised)

      // Floating type-icon (the legibility win): cross = health, arrow = pierce,
      // burst = knockback.
      icon.visible = true;
      icon.material = this.iconMats[pk.kind];
      icon.position.set(pk.x, PICKUP.height + PICKUP.iconOffset + bob, pk.y);
    }
  }

  /** Activate a pooled toast at (x, y) for the collected kind. */
  private spawnToast(x: number, y: number, kind: PickupKind): void {
    for (let i = 0; i < this.toasts.length; i++) {
      if (this.toastLife[i] > 0) continue;
      const sp = this.toasts[i];
      const m = sp.material as SpriteMaterial;
      m.map = this.toastTex[kind];
      m.needsUpdate = true;
      sp.position.set(x, PICKUP.height + TOAST.startOffset, y);
      sp.visible = true;
      this.toastLife[i] = TOAST.lifetime;
      return;
    }
  }

  /** Rise + fade active toasts. */
  private syncToasts(frameDt: number): void {
    for (let i = 0; i < this.toasts.length; i++) {
      if (this.toastLife[i] <= 0) continue;
      this.toastLife[i] -= frameDt;
      const sp = this.toasts[i];
      const m = sp.material as SpriteMaterial;
      if (this.toastLife[i] <= 0) {
        sp.visible = false;
        m.opacity = 0;
        continue;
      }
      const t = this.toastLife[i] / TOAST.lifetime; // 1 -> 0
      sp.position.y += TOAST.rise * frameDt;
      m.opacity = t; // fade out as it rises
    }
  }

  private syncBarriers(state: GameState): void {
    // Show barriers across the active (locked) room's doorways; hide otherwise.
    const ts = state.room.tileSize;
    let n = 0;
    if (state.activeRoom >= 0 && state.activeRoom < state.rooms.length) {
      const cells = state.rooms[state.activeRoom].doorCells;
      n = Math.min(cells.length, this.barriers.length);
      for (let i = 0; i < n; i++) {
        const c = cells[i];
        const m = this.barriers[i];
        m.position.set((c.tx + 0.5) * ts, 0, (c.ty + 0.5) * ts);
        m.visible = true;
      }
    }
    for (let i = n; i < this.barriers.length; i++) this.barriers[i].visible = false;
  }

  private syncTrail(p: GameState['player'], px: number, py: number): void {
    for (let i = this.trail.length - 1; i > 0; i--) {
      this.trailX[i] = this.trailX[i - 1];
      this.trailY[i] = this.trailY[i - 1];
    }
    this.trailX[0] = px;
    this.trailY[0] = py;

    const show = p.dashTimer > 0 || p.iframeTimer > 0;
    for (let i = 0; i < this.trail.length; i++) {
      const m = this.trail[i];
      if (!show) {
        m.visible = false;
        continue;
      }
      m.visible = true;
      m.position.set(this.trailX[i], 0, this.trailY[i]);
      m.rotation.y = this.player.group.rotation.y;
      (m.material as MeshBasicMaterial).opacity = VFX.trailOpacity * (1 - i / this.trail.length);
    }
  }

  private syncEnemies(
    state: GameState,
    alpha: number,
    px: number,
    py: number,
    now: number,
    frameDt: number,
    mimicWobbling: boolean,
  ): void {
    const list = state.enemies;
    this.championRing.visible = false;
    this.mimicFig.group.visible = false;
    // A live mimic gets the shared figure ahead of any lingering death pop.
    if (!list[this.mimicSlot]?.mimic) this.mimicSlot = -1;
    const prevMimicSlot = this.mimicSlot;
    for (let i = 0; i < list.length; i++) {
      if (list[i].active && list[i].mimic) {
        this.mimicSlot = i;
        break;
      }
    }
    // WILDFIRE cue (A): captured position of a chain-lit enemy that died THIS frame
    // (the wildfire kill), used to place the one-shot label. -1 = none captured.
    let wfX = NaN;
    let wfY = NaN;
    // Enemies of a room the hero just left were sent away, not slain: they vanish at once
    // and do not fall over. After a restart an old room number meeting the rooms of the
    // new floor gives the same answer, which is right too. Asked once, before the loop.
    const gaveUp = roomGivenUp(this.lastActiveRoom, state);
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      // Death-POP trigger (frame-diff active→false). The boss is excluded (its
      // death is juiced separately); reduce-motion skips the pop (motion) — the
      // colored burst (information) still fires from the sim regardless.
      const justDied = this.enemyPrevActive[i] && !e.active;
      if (justDied && e.type !== 'boss' && !this.reduceMotion && !gaveUp) {
        this.enemyDyingTimer[i] = KILL.popDuration;
      }
      // WILDFIRE cue (A): a chain-SPREAD enemy (ignitedByChain) dying this frame IS the
      // wildfire kill that ticks state.run.wildfireKills — capture where to flash the label.
      if (justDied && e.ignitedByChain) {
        wfX = e.x;
        wfY = e.y;
      }
      // Spawn SCALE-IN trigger (B): a genuine inactive→active edge (=== false, so the
      // frame-1 undefined state never false-triggers). Render-only motion → gated by
      // reduce-motion (enemies appear at full size instantly, like the kill-pop skip).
      // A chest can also reuse the last normal enemy's slot in its death step.
      if (e.active && (this.enemyPrevActive[i] === false || (e.mimic && i !== prevMimicSlot))) {
        resetGait(this.enemyGaits[i], e.x, e.y);
        if (!this.reduceMotion) this.enemySpawnTimer[i] = SPAWN.scaleInDuration;
      }
      this.enemyPrevActive[i] = e.active;

      // The boss is a bespoke mesh (syncBoss), not a pooled figure — hide every
      // pooled-kind figure at this slot and skip (no enemyFigs.boss pool exists).
      if (e.type === 'boss') {
        for (const kind of ENEMY_KINDS) this.enemyFigs[kind][i].group.visible = false;
        this.enemyBlobs[i].visible = false; // the boss uses its own (larger) blob
        continue;
      }
      // Show the figure matching this slot's enemy type; hide every other kind's
      // figure at this slot (slots are reused across types as the pool recycles).
      const fig = e.mimic ? this.mimicFig : this.enemyFigs[e.type][i];
      for (const kind of ENEMY_KINDS) {
        if (e.mimic || kind !== e.type) this.enemyFigs[kind][i].group.visible = false;
      }
      if (!e.active) {
        this.enemyBlobs[i].visible = false;
        if (e.mimic && i !== this.mimicSlot) continue;
        // Play the death pop on the dead figure until it elapses, then hide. The
        // dead enemy isn't moving, so (e.x, e.y) is its final position. If the slot
        // recycles (active→true) the normal branch below takes over → pop aborts.
        if (this.enemyDyingTimer[i] > 0) {
          this.enemyDyingTimer[i] = Math.max(0, this.enemyDyingTimer[i] - frameDt);
          fig.group.visible = true;
          fig.group.position.set(e.x, 0, e.y);
          fig.group.scale.setScalar(killPopScale(this.enemyDyingTimer[i]) * drawnSize(e));
          fig.inner.rotation.z = FIGURE.deathFall * (1 - this.enemyDyingTimer[i] / KILL.popDuration);
        } else {
          fig.group.visible = false;
        }
        continue;
      }
      // Active → cancel any lingering pop on this slot (it's a live enemy now).
      this.enemyDyingTimer[i] = 0;
      const revealed = !e.mimic || !mimicWobbling;
      fig.group.visible = revealed;
      const ex = lerp(e.prevX, e.x, alpha);
      const ey = lerp(e.prevY, e.y, alpha);
      fig.group.position.set(ex, 0, ey);
      this.enemyBlobs[i].position.set(ex, BLOB.y, ey);
      this.enemyBlobs[i].visible = revealed;

      // Keep a committed leap pointed along its fixed direction.
      const dx = px - ex;
      const dy = py - ey;
      if (e.type === 'bruiser' && (e.phase === 'telegraph' || e.phase === 'strike')) {
        fig.group.rotation.y = Math.atan2(-e.lungeDirY, e.lungeDirX);
      } else if (dx * dx + dy * dy > 1e-6) {
        fig.group.rotation.y = Math.atan2(-dy, dx);
      }

      this.moveEnemy(fig, e, this.enemyGaits[i], ex, ey, now, frameDt);

      // Recolour priority: hit flash > lit fuse > stun > wind-up > burn > freeze > rest.
      const windUp = e.phase === 'telegraph' ? phaseProgress(e) : 0;
      if (e.champion) {
        this.championRing.position.set(ex, BLOB.y, ey);
        this.championRing.visible = true;
      }
      let scale = 1 + VFX.telegraphScale * windUp;
      if (e.flashTimer > 0) {
        if (e.critFlashTimer > 0) {
          // CRIT FLARE (juice PR-3): a hotter GOLD flash, brighter than a normal hit,
          // so a crit is SEEN — it spikes the bloom for its brief window then falls
          // back to the normal hit-flash decay. Damped to the normal peak under
          // reduce-motion (a photosensitivity courtesy; the gold colour still tells).
          const cr = e.critFlashTimer / CRIT.flashDuration; // 1 → 0
          paint(fig, PALETTE.crit, (this.reduceMotion ? VFX.hitFlashPeak : VFX.critFlashPeak) * cr);
        } else {
          // Crisp PEAK (juice PR-2): brightest at the impact instant, decaying fast
          // (quadratic) — a sharp bloom-flaring punch.
          const fr = e.flashTimer / ENEMY_COMMON.flash; // 1 at impact → 0 at end
          paint(fig, PALETTE.hitFlash, VFX.hitFlashPeak * fr * fr);
        }
      } else if (e.fuse > 0) {
        // SHORT FUSE (Heat): the wind-up colour glows, quicker the nearer the burst;
        // steady under Reduce Motion (no flicker).
        const elapsed = HEAT.fuseSec - e.fuse;
        const G = FIGURE.heatSigns;
        // Integrate the rising rate over the time the fuse has actually burned.
        const phase = elapsed * (G.pulseRateStart + (G.pulseRateEnd - G.pulseRateStart) * elapsed / (2 * HEAT.fuseSec));
        const wave = this.reduceMotion ? 1 : 0.5 + 0.5 * Math.sin(phase);
        paint(fig, PALETTE.enemyTelegraph, G.glowMin + (G.glowMax - G.glowMin) * wave);
      } else {
        switch (enemyState(e)) {
          case 'stunned':
            paint(fig, PALETTE.enemyStunned, VFX.stateEmissive);
            fig.inner.rotation.z += Math.sin(now * VFX.stunSwayRate) * VFX.stunSwayAmp;
            scale = 1;
            break;
          case 'windUp':
            paint(fig, PALETTE.enemyTelegraph, VFX.stateEmissive * windUp);
            break;
          case 'burning':
            paint(fig, PALETTE.enemyBurning, VFX.invulnEmissive);
            break;
          case 'frozen':
            paint(fig, PALETTE.enemyFrozen, VFX.stateEmissive);
            break;
          case 'rest':
            paintRest(fig, e.mimic ? PALETTE.chest : ENEMY_BODY_COLOR[e.type], FIGURE.glow.enemy);
            break;
        }
      }
      fig.group.scale.setScalar(scale * drawnSize(e));

      // Spawn SCALE-IN (B): multiply the ease-out factor (0→1) ON TOP of whatever base
      // scale the branch above set, so the enemy scales in from nothing on spawn. Fast
      // (SPAWN.scaleInDuration) → done well before any telegraph/strike, so it never
      // hides an incoming threat. reduce-motion never arms the timer (full size at once).
      if (revealed && this.enemySpawnTimer[i] > 0) {
        this.enemySpawnTimer[i] = Math.max(0, this.enemySpawnTimer[i] - frameDt);
        fig.group.scale.multiplyScalar(spawnInScale(this.enemySpawnTimer[i]));
      }
    }

    // WILDFIRE discovery cue (A): re-arm on a run reset (the counter drops to 0), then
    // fire ONCE on the first wildfire kill of the run at the captured kill position
    // (fallback: the player, if somehow no chain-lit death was seen this frame).
    const wk = state.run.wildfireKills;
    if (wk < this.prevWildfireKills) this.wildfireCued = false; // new run → re-arm
    if (shouldCueWildfire(this.prevWildfireKills, wk, this.wildfireCued)) {
      this.spawnWildfireLabel(Number.isNaN(wfX) ? px : wfX, Number.isNaN(wfY) ? py : wfY);
      this.wildfireCued = true;
    }
    this.prevWildfireKills = wk;
    this.lastActiveRoom = state.activeRoom;
    this.syncWildfireLabel(frameDt);
  }

  /** Fire the one-shot WILDFIRE label at (x, y) — the world position of the wildfire
   *  kill. Resets its life so the rise+fade replays. */
  private spawnWildfireLabel(x: number, y: number): void {
    this.wildfireLabel.position.set(x, PICKUP.height + WILDFIRE_CUE.startOffset, y);
    this.wildfireLabel.visible = true;
    this.wildfireLife = WILDFIRE_CUE.lifetime;
  }

  /** Advance the WILDFIRE label: fade-in / hold / fade-out across its lifetime, rising
   *  as it goes. reduce-motion keeps the fade (info) but pins the height (no rise). */
  private syncWildfireLabel(frameDt: number): void {
    if (this.wildfireLife <= 0) return;
    this.wildfireLife -= frameDt;
    const mat = this.wildfireLabel.material as SpriteMaterial;
    if (this.wildfireLife <= 0) {
      this.wildfireLabel.visible = false;
      mat.opacity = 0;
      return;
    }
    const age = 1 - this.wildfireLife / WILDFIRE_CUE.lifetime; // 0 → 1
    const fi = WILDFIRE_CUE.fadeInFrac;
    const fo = WILDFIRE_CUE.fadeOutStart;
    const opacity = age < fi ? age / fi : age > fo ? (1 - age) / (1 - fo) : 1;
    mat.opacity = Math.max(0, Math.min(1, opacity));
    if (!this.reduceMotion) this.wildfireLabel.position.y += WILDFIRE_CUE.rise * frameDt;
  }

  /** Position + recolour the bespoke boss mesh from state.boss + its pooled Enemy.
   *  Shows the rotating weak-side ARC (gimmick #1 tell — the green floor wedge), the
   *  phase-2 escalation tint, the slam telegraph grow, the clean-hit flash, and the
   *  armored-side DEFLECT clink (off blockedFlash). */
  private syncBoss(state: GameState, alpha: number, px: number, py: number, now: number, frameDt: number): void {
    const boss = state.boss;
    const e = boss ? state.enemies[boss.slot] : null;
    if (!boss || !e || !e.active) {
      this.bossBlob.visible = false;
      this.bossWeakArc.visible = false; // no weak-side tell once the boss is dead/popping
      // Boss death-POP (juice PR-5): the death frame nulls state.boss, so detect the
      // transition via bossWasAlive and play a grand pop at the captured position.
      if (this.bossWasAlive) {
        this.bossDyingTimer = BOSS_DEATH.popDuration;
        this.bossWasAlive = false;
      }
      if (this.bossDyingTimer > 0) {
        this.bossDyingTimer = Math.max(0, this.bossDyingTimer - frameDt);
        this.bossGroup.visible = true;
        this.bossGroup.position.set(this.bossDeathX, 0, this.bossDeathY);
        this.bossGroup.scale.setScalar(bossPopScale(this.bossDyingTimer));
        this.bossFig.inner.rotation.z = FIGURE.deathFall * (1 - this.bossDyingTimer / BOSS_DEATH.popDuration);
      } else {
        this.bossGroup.visible = false;
      }
      return;
    }
    if (!this.bossWasAlive) {
      // A new fight: the weapon of this gimmick.
      for (const w of BOSS_WEAPONS) this.bossWeapons[w].visible = w === BOSS_WEAPON[boss.gimmick];
      resetGait(this.bossGait, e.x, e.y);
    }
    this.bossGroup.visible = true;
    this.bossWasAlive = true;
    const ex = lerp(e.prevX, e.x, alpha);
    const ey = lerp(e.prevY, e.y, alpha);
    this.bossDeathX = ex; // remember where to pop if it dies this/next frame
    this.bossDeathY = ey;
    this.bossGroup.position.set(ex, 0, ey);
    this.bossBlob.position.set(ex, BLOB.y, ey);
    this.bossBlob.visible = true;
    // Face the player (whole group), so the body/head orient toward the fight.
    const dx = px - ex;
    const dy = py - ey;
    if (dx * dx + dy * dy > 1e-6) this.bossGroup.rotation.y = Math.atan2(-dy, dx);

    // WEAK-SIDE ARC tracks the sim's vulnerableAngle. The angle is WORLD-space (game
    // x/y, with game-y -> three-z under the standard -y map, so a world direction maps
    // to floor-plane angle = vulnerableAngle). The wedge lives under the player-facing
    // group (rotation.y = gr), and its geometry is centred on local theta 0, so a single
    // rotation.y = vulnerableAngle - gr lands the wedge centre on the world weak side and
    // keeps it tracking as the angle rotates (the "reposition to the glow" skill).
    this.bossWeakArc.visible = true;
    this.bossWeakArc.rotation.y = boss.vulnerableAngle - this.bossGroup.rotation.y;

    const phase2 = boss.outerPhase === 2;
    const fig = this.bossFig;
    // Capture the active attack's full telegraph duration on ENTRY (slam vs the
    // longer cleave, and phase 2's shortened wind-up all differ) so the scale ramp
    // below is correct for every attack. e.timer is monotonic within a telegraph.
    if (e.phase !== this.bossPrevPhase) this.bossPhaseMax = e.timer;
    this.bossPrevPhase = e.phase;
    const t = this.bossPhaseMax > 0 ? 1 - e.timer / this.bossPhaseMax : 1; // 0 -> 1 across the phase
    this.walk(fig, this.bossGait, ex, ey, now, frameDt);
    const pose = attackPose(this.pose, posesFor('boss'), e.phase, t);
    const swing = Math.sin(this.bossGait.step) * this.bossGait.amount * FIGURE.gait.armSwing;
    fig.armL.rotation.z = pose.armL + swing;
    fig.armR.rotation.z = pose.armR - swing;
    fig.inner.rotation.z = -pose.lean;
    // Body recolour priority: DEFLECT clink > STAGGER (interrupt payoff) > telegraph >
    // resting tint. A clean weak-side hit (flashTimer, set only on a landed hit) glows on
    // TOP of that and fades, so steady fire hides neither the boss nor its wind-up. An
    // armored hit doesn't glow: it trips blockedFlash and turns the whole BODY the steel
    // SHIELD colour, a bold "CLINK / that did nothing" (the deflect teach).
    // Both come off existing sim signals (flashTimer / blockedFlash) — render-only.
    let scale = 1;
    if (boss.blockedFlash > 0) {
      paint(fig, PALETTE.enemyBossShield, VFX.invulnEmissive);
    } else if (boss.staggerTimer > 0) {
      paint(fig, PALETTE.enemyBossStagger, VFX.invulnEmissive);
    } else if (e.phase === 'telegraph') {
      paint(fig, PALETTE.enemyTelegraph, VFX.stateEmissive * t);
      scale = 1 + BOSS_VFX.telegraphScale * t;
    } else if (phase2) {
      paintRest(fig, PALETTE.enemyBossPhase2, FIGURE.glow.bossPhase2);
    } else {
      paintRest(fig, PALETTE.enemyBoss, FIGURE.glow.boss);
    }
    const glow = bossHitGlow(e.flashTimer);
    if (glow > 0) {
      // Added to the glow it already has, so a hit shows in its brighter second phase too.
      fig.bodyMat.emissive.multiplyScalar(fig.bodyMat.emissiveIntensity).addScalar(glow);
      fig.bodyMat.emissiveIntensity = 1;
    }
    this.bossGroup.scale.setScalar(scale);
    // WEAK-SIDE ARC glow: steady green "hit HERE" (the deflect read lives on the BODY
    // clink above, so the arc stays a pure WHERE indicator). It BREATHES in opacity to
    // draw the eye — cosmetic motion, so reduce-motion holds the ceiling (steady, still
    // fully legible: the arc is INFORMATION, kept; only the breathe is gated. The arc's
    // ROTATION is the gimmick state and always tracks, above).
    const breathe = this.reduceMotion ? 1 : 0.5 + 0.5 * Math.sin(now * BOSS_VFX.weakArcPulseRate);
    this.bossWeakArcMat.opacity =
      BOSS_VFX.weakArcOpacityMin + (BOSS_VFX.weakArcOpacityMax - BOSS_VFX.weakArcOpacityMin) * breathe;
  }

  private syncEnemyProjectiles(state: GameState, alpha: number): void {
    const list = state.enemyProjectiles;
    for (let i = 0; i < this.enemyProjectiles.length; i++) {
      const pr = list[i];
      const m = this.enemyProjectiles[i];
      if (!pr.active) {
        m.visible = false;
        continue;
      }
      m.visible = true;
      m.position.set(lerp(pr.prevX, pr.x, alpha), VFX.projectileHeight, lerp(pr.prevY, pr.y, alpha));
    }
  }

  private syncProjectiles(state: GameState, alpha: number): void {
    const list = state.projectiles;
    for (let i = 0; i < this.projectiles.length; i++) {
      const pr = list[i];
      const m = this.projectiles[i];
      if (!pr.active) {
        m.visible = false;
        continue;
      }
      m.visible = true;
      m.rotation.y = Math.atan2(-pr.vy, pr.vx);
      m.position.set(lerp(pr.prevX, pr.x, alpha), VFX.projectileHeight, lerp(pr.prevY, pr.y, alpha));
    }
  }

  private syncParticles(state: GameState): void {
    const list = state.particles;
    for (let i = 0; i < this.particles.length; i++) {
      const pa = list[i];
      const m = this.particles[i];
      if (!pa.active) {
        m.visible = false;
        continue;
      }
      m.visible = true;
      m.material = this.particleMaterial(pa.tint); // white spark, or a death-burst hue
      m.position.set(pa.x, VFX.particleHeight, pa.y);
      m.scale.setScalar(Math.max(0.001, pa.life / pa.maxLife));
    }
  }

  /** Shared material for a particle tint (0 = white spark). Lazily created + cached
   *  the first time a hue appears (≤ a handful ever) — no per-particle allocation. */
  private particleMaterial(tint: number): MeshBasicMaterial {
    let mat = this.particleMats.get(tint);
    if (!mat) {
      mat = new MeshBasicMaterial({ color: tint });
      this.particleMats.set(tint, mat);
    }
    return mat;
  }

  /** Draw the pooled chain-arc bolts (synergy arc PR3): a line between each chained
   *  pair, fading by life/maxLife. Game (x, y) -> three (x, z) at CHAIN_ARC.height. */
  private syncChainArcs(state: GameState): void {
    const list = state.chainArcs;
    for (let i = 0; i < this.chainArcs.length; i++) {
      const a = list[i];
      const line = this.chainArcs[i];
      const mat = line.material as LineBasicMaterial;
      if (!a.active) {
        line.visible = false;
        continue;
      }
      line.visible = true;
      const pos = line.geometry.getAttribute('position') as Float32BufferAttribute;
      pos.setXYZ(0, a.x1, CHAIN_ARC.height, a.y1);
      pos.setXYZ(1, a.x2, CHAIN_ARC.height, a.y2);
      pos.needsUpdate = true;
      mat.opacity = Math.max(0, a.life / a.maxLife); // fade out over its lifetime
    }
  }

  /** CHEST CHOICE legibility: tether the two paired picks (same pairId, both active)
   *  with a warm-gold LINE and float a "CHOOSE ONE" billboard over their midpoint, so
   *  the pick-1-of-2 reads as a CHOICE (not "collect both"). Purely render — keyed off
   *  existing sim state: when one is taken the sibling despawns, the pair no longer
   *  exists, and the link + label hide automatically (no sim coupling). The label
   *  opacity breathes to draw the eye; reduce-motion stills it (the link is static). */
  private syncPairChoice(state: GameState, now: number): void {
    const picks = state.pickups;
    let slot = 0;
    for (let i = 0; i < picks.length && slot < this.pairLinks.length; i++) {
      const a = picks[i];
      if (!a.active || a.pairId < 0) continue;
      // Find the sibling AFTER i (so each pair is handled once, at its lower index).
      let b: (typeof picks)[number] | null = null;
      for (let j = i + 1; j < picks.length; j++) {
        const cand = picks[j];
        if (cand.active && cand.pairId === a.pairId) {
          b = cand;
          break;
        }
      }
      if (!b) continue; // sibling already taken → the choice resolved → no link

      const line = this.pairLinks[slot];
      line.visible = true;
      const pos = line.geometry.getAttribute('position') as Float32BufferAttribute;
      pos.setXYZ(0, a.x, CHEST_CHOICE.linkHeight, a.y);
      pos.setXYZ(1, b.x, CHEST_CHOICE.linkHeight, b.y);
      pos.needsUpdate = true;

      const label = this.pairLabels[slot];
      label.visible = true;
      label.position.set((a.x + b.x) / 2, CHEST_CHOICE.labelHeight, (a.y + b.y) / 2);
      slot++;
    }
    // Hide unused pooled slots.
    for (let k = slot; k < this.pairLinks.length; k++) {
      this.pairLinks[k].visible = false;
      this.pairLabels[k].visible = false;
    }
    // "CHOOSE ONE" breathes (shared material → all labels together); stilled flat under
    // reduce-motion (held at full opacity, no pulse).
    this.pairLabelMat.opacity = this.reduceMotion
      ? 1
      : CHEST_CHOICE.labelPulseMin + (1 - CHEST_CHOICE.labelPulseMin) * (0.5 + 0.5 * Math.sin(now * CHEST_CHOICE.labelPulseRate));
  }

  /** Accessibility reduce-motion (set by main.ts from Settings, mirroring HUD). Stills
   *  the chest idle bob/sway/glow-pulse; the brief open-reveal stays (discrete feedback). */
  setReduceMotion(on: boolean): void {
    this.reduceMotion = on;
  }

  /** Draw the golden chests (PR-B): a glowing 3D chest while closed (bob + sway +
   *  emissive pulse — the "treasure, come get me" beckon), then a lid-fling reveal on
   *  open. The open is frame-diffed off the sim `opened` flag (render-only — no sim
   *  timer), so src/game stays untouched. Reduce-motion stills the idle motion. */
  private syncChests(state: GameState, now: number): boolean {
    const list = state.chests;
    const rm = this.reduceMotion;
    let mimicWobbling = false;
    // Idle emissive PULSE (shared material → all chests glow together). Base glow
    // stays under reduce-motion (it's light, not motion); only the pulse is stilled.
    this.chestGoldMat.emissiveIntensity = rm
      ? CHEST.emissive
      : CHEST.emissive + CHEST.glowPulseAmp * (0.5 + 0.5 * Math.sin(now * 0.001 * CHEST.glowPulseRate));
    for (let i = 0; i < this.chests.length; i++) {
      const c = list[i];
      const g = this.chests[i];
      const lid = this.chestLids[i];
      if (!c.active) {
        g.visible = false;
        this.chestPrevOpened[i] = false;
        this.chestOpenStart[i] = -1;
        continue;
      }
      // Frame-diff: mark the wall-clock ms the chest opened (start of the reveal).
      if (c.opened && !this.chestPrevOpened[i]) this.chestOpenStart[i] = now;
      this.chestPrevOpened[i] = c.opened;

      if (c.mimicFighting) {
        // MIMIC burst-out: the chest SHAKES for the tell (wobbleDuration), then hides —
        // revealing the mimic (already spawned + stunned beneath it). Reduce-motion
        // stills the shake but keeps the timing (the burst particles + the reveal still
        // read). Hold the mimic's scale-in until the chest is hidden.
        const elapsed = (now - this.chestOpenStart[i]) * 0.001;
        if (elapsed >= CHEST.wobbleDuration) {
          g.visible = false;
          continue;
        }
        mimicWobbling = true;
        g.visible = true;
        const sh = rm ? 0 : CHEST.wobbleAmp;
        g.position.set(c.x + Math.sin(now * CHEST.wobbleFreqX) * sh, CHEST.bodyHeight, c.y + Math.cos(now * CHEST.wobbleFreqY) * sh);
        g.rotation.y = rm ? 0 : Math.sin(now * CHEST.wobbleFreqRot) * CHEST.wobbleRot;
        g.scale.setScalar(1);
        lid.rotation.x = 0;
        continue;
      }

      if (!c.opened) {
        // CLOSED — idle beckon: bob + gentle sway + (global) glow pulse. Lid shut.
        g.visible = true;
        const bob = rm ? CHEST.bodyHeight : CHEST.bodyHeight + CHEST.bobAmp * (0.5 + 0.5 * Math.sin(now * 0.001 * CHEST.bobRate));
        g.position.set(c.x, bob, c.y);
        g.rotation.y = rm ? 0 : CHEST.swayAmp * Math.sin(now * 0.001 * CHEST.swayRate);
        g.scale.setScalar(1);
        lid.rotation.x = 0;
        // MIMIC-READY (PR-C): a sim wobble/mimic-pending signal would play a shake
        // here (offset g.position / jitter g.rotation) BEFORE the open below.
        continue;
      }

      // OPENED — the lid-fling reveal, then hide. Plays even under reduce-motion (a
      // short, informative one-shot, not continuous motion).
      const elapsed = (now - this.chestOpenStart[i]) * 0.001; // seconds
      if (elapsed >= CHEST.openDuration) {
        g.visible = false; // reveal done; the popped pickups carry on via the pickup path
        continue;
      }
      g.visible = true;
      g.position.set(c.x, CHEST.bodyHeight, c.y);
      g.rotation.y = 0;
      const t = elapsed / CHEST.openDuration; // 0..1
      const ease = 1 - (1 - t) * (1 - t); // ease-out: snappy fling, soft settle
      lid.rotation.x = -CHEST.lidOpenAngle * ease;
      g.scale.setScalar(1 + CHEST.openPopScale * Math.sin(Math.PI * t)); // brief swell
    }
    return mimicWobbling;
  }

  private showRiposteSwing(on: boolean): void {
    this.riposteDisc.visible = on;
    this.meleeSector.visible = !on;
  }

  private syncMelee(
    p: GameState['player'],
    px: number,
    py: number,
    aimX: number,
    aimY: number,
  ): void {
    if (p.meleeAnimTimer <= 0) {
      this.meleeGroup.visible = false;
      return;
    }
    this.meleeGroup.visible = true;
    this.showRiposteSwing(p.riposteSwing);
    this.meleeGroup.position.set(px, VFX.meleeArcHeight, py);
    // Align the floor arc with the figure.
    this.meleeGroup.rotation.y = Math.atan2(-aimY, aimX);
    this.meleeMat.opacity = VFX.meleeArcOpacity * (p.meleeAnimTimer / MELEE.active);
  }
}
