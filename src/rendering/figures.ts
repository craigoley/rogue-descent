// The shapes of the hero, the enemies and the boss, built from primitives.
//
// The coordinates below ARE the drawing (like the glyph drawings in
// EntityRenderer); how the figures move and glow is tuned in constants (FIGURE).
// A figure faces local +x, stands on y = 0, and its right hand is on +z.
//
// Colours are baked into the vertices, so one figure is one material and at most
// a handful of meshes: the body, two arms, two legs, a cape, and their glowing parts.

import {
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CHEST, FIGURE, FIGURE_COLORS as C, PALETTE, type EnemyType } from '../utils/constants';

type Vec3 = readonly [number, number, number];
const ZERO: Vec3 = [0, 0, 0];

/** One moving part: its geometry is relative to the joint it turns about. */
interface PartShape {
  joint: Vec3;
  solid: BufferGeometry;
  glow?: BufferGeometry;
}

/** All the parts of one kind of figure. Shared by every figure of that kind. */
export interface FigureShape {
  body: PartShape;
  armL?: PartShape;
  armR?: PartShape;
  legL?: PartShape;
  legR?: PartShape;
  cape?: PartShape;
}

/** A figure in the scene. A kind without some part gets an empty group for it,
 *  so the code that moves figures never has to ask. */
export interface Figure {
  /** Position, facing and scale. */
  group: Group;
  /** Lean, sway and bob. Holds everything but the legs. */
  inner: Group;
  /** The legs, turned toward where the figure walks. */
  hips: Group;
  armL: Group;
  armR: Group;
  legL: Group;
  legR: Group;
  cape: Group;
  bodyMat: MeshStandardMaterial;
}

export type FigureKind = 'player' | 'mimic' | EnemyType;
export type BossWeapon = 'greatsword' | 'staff' | 'axe' | 'hammer';

// --- Building blocks ---------------------------------------------------------

const scratch = new Color();

/** Place a primitive and paint it: full colour at its top, darker at its foot. */
function piece(geo: BufferGeometry, color: number, at: Vec3, turn: Vec3 = ZERO, flat = false): BufferGeometry {
  geo.computeBoundingBox();
  const low = geo.boundingBox!.min.y;
  const high = geo.boundingBox!.max.y;
  const pos = geo.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  scratch.setHex(color);
  for (let i = 0; i < pos.count; i++) {
    const t = high > low ? (pos.getY(i) - low) / (high - low) : 1;
    const shade = flat ? 1 : FIGURE.footShade + (1 - FIGURE.footShade) * t;
    colors[i * 3] = scratch.r * shade;
    colors[i * 3 + 1] = scratch.g * shade;
    colors[i * 3 + 2] = scratch.b * shade;
  }
  geo.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geo.rotateX(turn[0]).rotateY(turn[1]).rotateZ(turn[2]).translate(at[0], at[1], at[2]);
  return geo;
}

const box = (c: number, size: Vec3, at: Vec3, turn?: Vec3): BufferGeometry =>
  piece(new BoxGeometry(size[0], size[1], size[2]), c, at, turn);
const tube = (c: number, top: number, bottom: number, h: number, at: Vec3, turn?: Vec3, sides = 8): BufferGeometry =>
  piece(new CylinderGeometry(top, bottom, h, sides), c, at, turn);
const spike = (c: number, r: number, h: number, at: Vec3, turn?: Vec3, sides = 6): BufferGeometry =>
  piece(new ConeGeometry(r, h, sides), c, at, turn);
const ball = (c: number, r: number, at: Vec3, squash = 1): BufferGeometry =>
  piece(new SphereGeometry(r, 8, 6).scale(1, squash, 1), c, at);
const hoop = (c: number, r: number, thick: number, at: Vec3): BufferGeometry =>
  piece(new TorusGeometry(r, thick, 5, 10).rotateX(Math.PI / 2), c, at);
/** A glowing piece: one flat colour, never shaded. */
const lit = (geo: BufferGeometry, color: number, at: Vec3, turn?: Vec3): BufferGeometry =>
  piece(geo, color, at, turn, true);
/** Two eyes on a face at (x, y), `gap` either side of the middle. */
const eyes = (c: number, x: number, y: number, gap: number, size: number): BufferGeometry[] => [
  lit(new BoxGeometry(size * 0.6, size * 0.7, size), c, [x, y, -gap], [0.3, 0, 0]),
  lit(new BoxGeometry(size * 0.6, size * 0.7, size), c, [x, y, gap], [-0.3, 0, 0]),
];

function part(joint: Vec3, solid: BufferGeometry[], glow?: BufferGeometry[]): PartShape {
  return { joint, solid: mergeGeometries(solid), glow: glow ? mergeGeometries(glow) : undefined };
}

/** A leg that hangs from the hip: thigh, shin and boot. */
function leg(z: number, h: number, w: number, cloth: number, boot: number): PartShape {
  return part([0, h, z], [
    box(cloth, [w, h * 0.6, w], [0, -h * 0.3, 0]),
    box(boot, [w * 1.1, h * 0.45, w * 1.1], [0, -h * 0.74, 0]),
    box(boot, [w * 1.7, h * 0.2, w * 1.15], [w * 0.35, -h * 0.9, 0]),
  ]);
}

// --- The hero ----------------------------------------------------------------

function hero(): FigureShape {
  return {
    body: part(
      ZERO,
      [
        tube(C.heroCloth, 0.2, 0.27, 0.46, [0, 0.66, 0]),
        tube(C.leather, 0.255, 0.265, 0.08, [0, 0.52, 0]),
        box(C.brass, [0.05, 0.09, 0.1], [0.26, 0.52, 0]),
        box(C.leather, [0.42, 0.07, 0.07], [0, 0.72, 0], [0, 0, 0.7]),
        ball(C.heroTrim, 0.11, [0, 0.86, -0.25], 0.8),
        ball(C.heroTrim, 0.11, [0, 0.86, 0.25], 0.8),
        hoop(C.heroScarf, 0.17, 0.065, [0.01, 0.93, 0]),
        // The hood: a shell with a dark face in it, and a tip that falls back.
        ball(C.shadow, 0.185, [0.07, 1.1, 0]),
        ball(C.heroCloth, 0.235, [-0.03, 1.12, 0], 1.05),
        spike(C.heroCloth, 0.17, 0.34, [-0.19, 1.27, 0], [0, 0, 1.05]),
        box(C.heroTrim, [0.05, 0.05, 0.34], [0.13, 1.27, 0], [0, 0, -0.5]),
      ],
      eyes(C.heroEyes, 0.235, 1.1, 0.075, 0.075),
    ),
    // The sword hand.
    armR: part(
      [0, 0.84, 0.27],
      [
        box(C.heroCloth, [0.12, 0.26, 0.12], [0, -0.12, 0]),
        box(C.leather, [0.13, 0.15, 0.13], [0, -0.3, 0]),
        box(C.leather, [0.2, 0.06, 0.06], [0.05, -0.38, 0]),
        box(C.brass, [0.05, 0.07, 0.24], [0.15, -0.38, 0]),
      ],
      [lit(new BoxGeometry(0.72, 0.1, 0.035), C.heroBlade, [0.53, -0.38, 0]),
        lit(new ConeGeometry(0.05, 0.14, 4), C.heroBlade, [0.95, -0.38, 0], [0, 0, -Math.PI / 2])],
    ),
    // The bow hand: a small crossbow on the forearm.
    armL: part(
      [0, 0.84, -0.27],
      [
        box(C.heroCloth, [0.12, 0.26, 0.12], [0, -0.12, 0]),
        box(C.leather, [0.13, 0.15, 0.13], [0, -0.3, 0]),
        box(C.wood, [0.08, 0.3, 0.07], [0.09, -0.36, 0]),
        box(C.steel, [0.05, 0.05, 0.44], [0.09, -0.46, 0]),
      ],
      [lit(new BoxGeometry(0.04, 0.2, 0.04), C.heroBolt, [0.14, -0.42, 0])],
    ),
    legL: leg(-0.12, 0.46, 0.14, C.heroTrousers, C.leather),
    legR: leg(0.12, 0.46, 0.14, C.heroTrousers, C.leather),
    cape: part([-0.16, 0.94, 0], [
      piece(new CylinderGeometry(0.2, 0.36, 0.72, 6, 1, true, Math.PI, Math.PI), C.heroCape, [0.1, -0.36, 0]),
    ]),
  };
}

// --- The enemies ---------------------------------------------------------------

/** A golden chest with its lid hinged up over a mouth. */
function mimic(): FigureShape {
  const { bodySize, baseHeight, strapInset, strapProud, strapWidth } = CHEST;
  const { chest: gold, chestMetal: metal } = PALETTE;
  const lidTurn: Vec3 = [0, 0, 0.78];
  const teeth = [-0.26, -0.13, 0, 0.13, 0.26];
  const arm = (z: number): PartShape =>
    part([0.02, 0.58, z], [
      box(C.ghoulDark, [0.16, 0.32, 0.15], [0, -0.14, 0]),
      box(metal, [0.19, 0.14, 0.2], [0.04, -0.31, 0]),
      ...[-0.065, 0, 0.065].map((o) => spike(C.bone, 0.034, 0.16, [0.08, -0.43, o], [Math.PI, 0, 0], 4)),
    ]);
  return {
    body: part(
      ZERO,
      [
        box(gold, [bodySize, baseHeight, bodySize], [0, 0.41, 0]),
        box(metal, [0.73, 0.075, 0.73], [0, 0.62, 0]),
        ...[-strapInset, strapInset].map((z) =>
          box(metal, [strapProud, baseHeight, strapWidth], [bodySize / 2, 0.41, z])),
        box(C.brass, [0.08, 0.12, 0.14], [0.38, 0.58, 0]),
        // The tilted lid meets the back of the chest at the hinge.
        box(gold, [0.65, 0.14, bodySize], [-0.12, 0.87, 0], lidTurn),
        box(metal, [0.64, 0.055, 0.73], [-0.049, 0.80, 0], lidTurn),
        ...[-strapInset, strapInset].map((z) =>
          box(metal, [0.65, 0.045, strapWidth], [-0.183, 0.934, z], lidTurn)),
        box(C.shadow, [0.12, 0.29, 0.6], [-0.086, 0.77, 0], lidTurn),
        ...teeth.map((z) => spike(C.bone, 0.056, 0.13, [0.29, 0.69, z], ZERO, 4)),
        ...teeth.map((z) => spike(C.bone, 0.056, 0.15, [0.174, 0.96, z], [Math.PI, 0, 0], 4)),
        box(C.ghoul, [0.42, 0.052, 0.18], [0.3, 0.72, 0], [0, 0, -0.22]),
      ],
      eyes(C.eyeHot, 0.086, 0.847, 0.106, 0.105),
    ),
    armL: arm(-0.42),
    armR: arm(0.42),
    legL: leg(-0.19, 0.23, 0.15, C.ghoulDark, metal),
    legR: leg(0.19, 0.23, 0.15, C.ghoulDark, metal),
  };
}

/** Chaser: a hunched ghoul, all claws and horns. */
function ghoul(): FigureShape {
  const arm = (z: number): PartShape =>
    part([0.1, 0.72, z], [
      tube(C.ghoul, 0.07, 0.09, 0.34, [0, -0.15, 0], ZERO, 5),
      tube(C.ghoulDark, 0.11, 0.07, 0.26, [0, -0.38, 0], ZERO, 5),
      ...[-0.07, 0, 0.07].map((o) => spike(C.bone, 0.03, 0.2, [0.03, -0.58, o], [Math.PI, 0, 0], 4)),
    ]);
  return {
    body: part(
      ZERO,
      [
        piece(new SphereGeometry(0.33, 8, 6).scale(1.05, 0.85, 1.1), C.ghoul, [-0.02, 0.62, 0]),
        tube(C.ghoulDark, 0.24, 0.2, 0.2, [-0.04, 0.38, 0]),
        ...[0, 1, 2].map((i) => spike(C.bone, 0.055, 0.2, [-0.12 - i * 0.12, 0.93 - i * 0.12, 0], [0, 0, 0.5 + i * 0.35], 4)),
        ball(C.ghoul, 0.2, [0.3, 0.84, 0], 0.9),
        box(C.ghoulDark, [0.2, 0.08, 0.24], [0.38, 0.71, 0]),
        ...[-0.08, 0, 0.08].map((z) => spike(C.bone, 0.022, 0.08, [0.46, 0.77, z], undefined, 4)),
        spike(C.bone, 0.06, 0.3, [0.24, 1.06, -0.17], [-0.5, 0, 0.35], 5),
        spike(C.bone, 0.06, 0.3, [0.24, 1.06, 0.17], [0.5, 0, 0.35], 5),
      ],
      eyes(C.eyeHot, 0.47, 0.88, 0.085, 0.08),
    ),
    armL: arm(-0.36),
    armR: arm(0.36),
    legL: leg(-0.15, 0.32, 0.14, C.ghoulDark, C.ghoulDark),
    legR: leg(0.15, 0.32, 0.14, C.ghoulDark, C.ghoulDark),
  };
}

/** Armored: a plated knight behind a tower shield. */
function knight(): FigureShape {
  return {
    body: part(
      ZERO,
      [
        tube(C.plate, 0.34, 0.28, 0.5, [0, 0.72, 0]),
        box(C.plateDark, [0.1, 0.42, 0.3], [0.27, 0.72, 0]),
        tube(C.plateDark, 0.3, 0.34, 0.16, [0, 0.45, 0]),
        ball(C.plate, 0.2, [0, 0.95, -0.38], 0.85),
        ball(C.plate, 0.2, [0, 0.95, 0.38], 0.85),
        tube(C.plate, 0.2, 0.23, 0.36, [0.03, 1.17, 0]),
        tube(C.plateDark, 0.08, 0.21, 0.1, [0.03, 1.39, 0]),
        box(C.shadow, [0.05, 0.07, 0.34], [0.235, 1.2, 0]),
        box(C.knightPlume, [0.42, 0.16, 0.06], [-0.05, 1.47, 0]),
      ],
      [lit(new BoxGeometry(0.04, 0.045, 0.28), C.eyeCold, [0.255, 1.2, 0])],
    ),
    armL: part(
      [0.06, 0.88, -0.42],
      [
        box(C.plateDark, [0.15, 0.34, 0.15], [0, -0.15, 0]),
        box(C.plate, [0.08, 0.72, 0.5], [0.22, -0.3, 0.06]),
        box(C.plateDark, [0.1, 0.5, 0.1], [0.24, -0.3, 0.06]),
        ball(C.brass, 0.09, [0.27, -0.28, 0.06]),
      ],
    ),
    armR: part([0, 0.88, 0.42], [
      box(C.plateDark, [0.15, 0.34, 0.15], [0, -0.15, 0]),
      box(C.plate, [0.17, 0.14, 0.17], [0, -0.34, 0]),
      box(C.wood, [0.56, 0.06, 0.06], [0.2, -0.38, 0]),
      ball(C.steel, 0.15, [0.52, -0.38, 0]),
      ...[-1, 1].map((s) => spike(C.steel, 0.05, 0.14, [0.52, -0.38, s * 0.18], [(s * Math.PI) / 2, 0, 0], 4)),
      spike(C.steel, 0.05, 0.14, [0.7, -0.38, 0], [0, 0, -Math.PI / 2], 4),
    ]),
    legL: leg(-0.17, 0.4, 0.19, C.plateDark, C.plate),
    legR: leg(0.17, 0.4, 0.19, C.plateDark, C.plate),
  };
}

/** Ranged: a robed cultist that floats and throws from its staff. */
function cultist(): FigureShape {
  return {
    body: part(
      ZERO,
      [
        piece(new ConeGeometry(0.36, 0.98, 7), C.robe, [0, 0.62, 0]),
        hoop(C.brass, 0.2, 0.035, [0, 0.66, 0]),
        box(C.robeTrim, [0.05, 0.5, 0.12], [0.24, 0.42, 0], [0, 0, 0.35]),
        tube(C.robeTrim, 0.26, 0.18, 0.12, [0, 0.98, 0]),
        ball(C.shadow, 0.17, [0.05, 1.12, 0]),
        ball(C.robe, 0.21, [-0.04, 1.14, 0], 1.05),
        spike(C.robe, 0.19, 0.5, [-0.07, 1.44, 0], [0, 0, 0.18]),
      ],
      eyes(C.eyeHot, 0.2, 1.13, 0.07, 0.075),
    ),
    armL: part([0.02, 0.92, -0.2], [
      tube(C.robe, 0.06, 0.12, 0.34, [0, -0.16, 0], ZERO, 6),
      ball(C.bone, 0.06, [0, -0.36, 0]),
    ]),
    armR: part(
      [0.02, 0.92, 0.22],
      [
        tube(C.robe, 0.06, 0.12, 0.34, [0, -0.16, 0], ZERO, 6),
        ball(C.bone, 0.06, [0, -0.36, 0]),
        // Held across the arm, so it stands upright when the arm points forward.
        box(C.wood, [1.15, 0.055, 0.055], [0.12, -0.36, 0]),
        ...[-1, 1].map((s) => box(C.brass, [0.2, 0.05, 0.05], [0.72, -0.36, s * 0.1], [0, s * 0.5, 0])),
      ],
      [lit(new SphereGeometry(0.1, 8, 6), C.staffOrb, [0.78, -0.36, 0])],
    ),
  };
}

/** Swarmer: a low beetle. Its legs work in two sets of three. */
function beetle(): FigureShape {
  const legs = (sides: readonly [number, number, number]): PartShape =>
    part([0, 0.2, 0], sides.flatMap((s, i) => {
      const x = 0.16 - i * 0.16;
      return [
        box(C.beetleDark, [0.045, 0.045, 0.26], [x, 0.04, s * 0.28], [s * -0.5, 0, 0]),
        box(C.beetleDark, [0.04, 0.26, 0.04], [x, -0.06, s * 0.42], [s * -0.3, 0, 0]),
      ];
    }));
  return {
    body: part(
      ZERO,
      [
        piece(new SphereGeometry(0.27, 8, 6).scale(1.15, 0.75, 1), C.beetle, [-0.08, 0.32, 0]),
        box(C.beetleDark, [0.5, 0.03, 0.035], [-0.1, 0.52, 0]),
        ball(C.beetleDark, 0.15, [0.24, 0.28, 0], 0.85),
        spike(C.bone, 0.035, 0.2, [0.4, 0.22, -0.08], [0, -0.35, -Math.PI / 2], 4),
        spike(C.bone, 0.035, 0.2, [0.4, 0.22, 0.08], [0, 0.35, -Math.PI / 2], 4),
      ],
      [
        ...eyes(C.eyeHot, 0.37, 0.33, 0.07, 0.07),
        lit(new BoxGeometry(0.1, 0.03, 0.12), C.beetleGlow, [-0.16, 0.53, -0.12], [0.35, 0, 0]),
        lit(new BoxGeometry(0.1, 0.03, 0.12), C.beetleGlow, [-0.16, 0.53, 0.12], [-0.35, 0, 0]),
      ],
    ),
    legL: legs([-1, 1, -1]),
    legR: legs([1, -1, 1]),
  };
}

/** Bruiser: an ogre with shoulders wider than it is tall, and a stone club. */
function ogre(): FigureShape {
  const arm = (z: number, extra: BufferGeometry[]): PartShape =>
    part([0.06, 1.12, z], [
      tube(C.ogre, 0.15, 0.14, 0.42, [0, -0.2, 0], ZERO, 6),
      tube(C.ogreDark, 0.16, 0.19, 0.36, [0, -0.52, 0], ZERO, 6),
      ball(C.ogre, 0.17, [0, -0.72, 0]),
      ...extra,
    ]);
  return {
    body: part(
      ZERO,
      [
        piece(new SphereGeometry(0.5, 8, 6).scale(0.95, 0.9, 1.05), C.ogre, [0, 0.82, 0]),
        ball(C.ogreBelly, 0.4, [0.16, 0.74, 0], 0.9),
        tube(C.leather, 0.42, 0.46, 0.18, [0, 0.46, 0]),
        box(C.bone, [0.08, 0.16, 0.18], [0.45, 0.47, 0]),
        ball(C.ogreDark, 0.27, [0, 1.16, -0.44], 0.8),
        ball(C.ogreDark, 0.27, [0, 1.16, 0.44], 0.8),
        spike(C.bone, 0.08, 0.26, [0, 1.42, -0.5], [-0.35, 0, 0], 5),
        spike(C.bone, 0.08, 0.26, [0, 1.42, 0.5], [0.35, 0, 0], 5),
        ball(C.ogre, 0.21, [0.24, 1.3, 0]),
        box(C.ogreDark, [0.2, 0.1, 0.3], [0.34, 1.2, 0]),
        spike(C.bone, 0.035, 0.15, [0.44, 1.28, -0.1], undefined, 4),
        spike(C.bone, 0.035, 0.15, [0.44, 1.28, 0.1], undefined, 4),
      ],
      eyes(C.eyeHot, 0.42, 1.36, 0.08, 0.075),
    ),
    armL: arm(-0.6, []),
    armR: arm(0.6, [
      box(C.wood, [0.7, 0.09, 0.09], [0.28, -0.74, 0]),
      tube(C.stone, 0.2, 0.16, 0.46, [0.74, -0.74, 0], [0, 0, -Math.PI / 2], 6),
      hoop(C.steel, 0.17, 0.035, ZERO).rotateZ(Math.PI / 2).translate(0.62, -0.74, 0),
    ]),
    legL: leg(-0.24, 0.42, 0.26, C.ogreDark, C.leather),
    legR: leg(0.24, 0.42, 0.26, C.ogreDark, C.leather),
  };
}

/** Boss-add: a small burning skull. */
function wisp(): FigureShape {
  return {
    body: part(
      ZERO,
      [
        ball(C.bone, 0.2, [0.02, 0.62, 0]),
        box(C.bone, [0.18, 0.12, 0.2], [0.1, 0.47, 0]),
        box(C.shadow, [0.03, 0.09, 0.08], [0.2, 0.63, -0.08]),
        box(C.shadow, [0.03, 0.09, 0.08], [0.2, 0.63, 0.08]),
      ],
      [
        lit(new ConeGeometry(0.17, 0.42, 6), C.flame, [-0.08, 0.9, 0], [0, 0, 0.35]),
        lit(new ConeGeometry(0.1, 0.3, 5), C.flame, [-0.16, 0.78, -0.13], [-0.3, 0, 0.8]),
        lit(new ConeGeometry(0.1, 0.3, 5), C.flame, [-0.16, 0.78, 0.13], [0.3, 0, 0.8]),
        lit(new ConeGeometry(0.09, 0.3, 5), C.flame, [-0.02, 0.26, 0], [Math.PI, 0, 0]),
        ...eyes(C.eyeHot, 0.215, 0.63, 0.08, 0.05),
      ],
    ),
  };
}

/** The boss: a horned king in black plate. The weapon is a separate mesh. */
function king(): FigureShape {
  const arm = (z: number): PartShape =>
    part([0.05, 1.72, z], [
      tube(C.bossPlate, 0.17, 0.15, 0.5, [0, -0.24, 0], ZERO, 6),
      tube(C.bossCloth, 0.2, 0.17, 0.42, [0, -0.62, 0], ZERO, 6),
      ball(C.bossPlate, 0.18, [0, -0.88, 0]),
    ]);
  return {
    body: part(
      ZERO,
      [
        tube(C.bossPlate, 0.62, 0.44, 0.86, [0, 1.36, 0]),
        box(C.bossCloth, [0.16, 0.62, 0.42], [0.5, 1.36, 0], [0, 0, -0.18]),
        tube(C.bossCloth, 0.46, 0.68, 0.5, [0, 0.76, 0]),
        hoop(C.brass, 0.47, 0.07, [0, 0.98, 0]),
        ball(C.bossPlate, 0.36, [0, 1.8, -0.68], 0.75),
        ball(C.bossPlate, 0.36, [0, 1.8, 0.68], 0.75),
        ...[-1, 1].flatMap((s) => [
          spike(C.bone, 0.09, 0.42, [0, 2.12, s * 0.78], [s * 0.45, 0, 0], 5),
          spike(C.bone, 0.07, 0.3, [-0.2, 2.02, s * 0.74], [s * 0.45, 0, 0.5], 5),
        ]),
        tube(C.bossPlate, 0.24, 0.29, 0.44, [0.08, 2.05, 0]),
        box(C.shadow, [0.08, 0.2, 0.4], [0.3, 2.06, 0]),
        hoop(C.brass, 0.27, 0.05, [0.08, 2.28, 0]),
        ...[0, 1, 2, 3, 4].map((i) => {
          const a = (i - 2) * 0.62;
          return spike(C.brass, 0.05, 0.22, [0.08 + Math.cos(a) * 0.27, 2.4, Math.sin(a) * 0.27], undefined, 4);
        }),
        ...[-1, 1].flatMap((s) => [
          spike(C.bone, 0.1, 0.4, [0.04, 2.34, s * 0.4], [s * 1.0, 0, 0], 5),
          spike(C.bone, 0.07, 0.44, [0.04, 2.62, s * 0.56], [s * 0.15, 0, 0], 5),
        ]),
      ],
      [
        ...eyes(C.eyeHot, 0.35, 2.08, 0.1, 0.12),
        lit(new BoxGeometry(0.05, 0.2, 0.2), C.eyeHot, [0.6, 1.5, 0], [Math.PI / 4, 0, 0]),
      ],
    ),
    armL: arm(-0.78),
    armR: arm(0.78),
    legL: leg(-0.28, 0.62, 0.32, C.bossCloth, C.bossPlate),
    legR: leg(0.28, 0.62, 0.32, C.bossCloth, C.bossPlate),
    cape: part([-0.4, 1.78, 0], [
      piece(new CylinderGeometry(0.5, 0.86, 1.55, 8, 1, true, Math.PI, Math.PI), C.bossCape, [0.25, -0.78, 0]),
    ]),
  };
}

/** What the boss holds in its right hand. It tells which fight this is. */
function weapon(kind: BossWeapon): PartShape {
  const y = -0.9;
  switch (kind) {
    case 'greatsword':
      return part(ZERO, [
        box(C.leather, [0.5, 0.09, 0.09], [0.05, y, 0]),
        box(C.brass, [0.12, 0.14, 0.62], [0.34, y, 0]),
        box(C.steel, [1.5, 0.26, 0.07], [1.14, y, 0]),
        spike(C.steel, 0.14, 0.3, [2.02, y, 0], [0, 0, -Math.PI / 2], 4),
      ], [lit(new BoxGeometry(1.4, 0.07, 0.09), C.eyeHot, [1.1, y, 0])]);
    case 'staff':
      return part(ZERO, [
        box(C.wood, [2.3, 0.1, 0.1], [0.35, y, 0]),
        ...[-1, 1].map((s) => spike(C.bone, 0.08, 0.5, [1.55, y, s * 0.24], [0, s * 0.5, -Math.PI / 2], 5)),
      ], [lit(new SphereGeometry(0.2, 8, 6), C.flame, [1.62, y, 0])]);
    case 'axe':
      return part(ZERO, [
        box(C.wood, [1.9, 0.1, 0.1], [0.5, y, 0]),
        ...[-1, 1].map((s) => tube(C.steel, 0.42, 0.14, 0.09, [1.2, y, s * 0.36], [Math.PI / 2, 0, 0], 3)),
        spike(C.steel, 0.09, 0.32, [1.6, y, 0], [0, 0, -Math.PI / 2], 4),
      ], [lit(new BoxGeometry(0.24, 0.12, 0.24), C.eyeHot, [1.2, y, 0])]);
    case 'hammer':
      return part(ZERO, [
        box(C.wood, [1.6, 0.11, 0.11], [0.4, y, 0]),
        box(C.stone, [0.46, 0.46, 0.86], [1.25, y, 0]),
        box(C.brass, [0.5, 0.5, 0.14], [1.25, y, 0]),
      ]);
  }
}

const BUILDERS: Record<FigureKind, () => FigureShape> = {
  player: hero,
  mimic,
  chaser: ghoul,
  armored: knight,
  ranged: cultist,
  swarmer: beetle,
  bruiser: ogre,
  bossadd: wisp,
  boss: king,
};

export const buildShape = (kind: FigureKind): FigureShape => BUILDERS[kind]();

// --- From a shape to a figure in the scene ---------------------------------------

/** One unlit material for every glowing part of every figure. */
let glowMat: MeshBasicMaterial | null = null;

function addMeshes(to: Group, shape: PartShape, bodyMat: MeshStandardMaterial): void {
  glowMat ??= new MeshBasicMaterial({ vertexColors: true });
  to.position.set(...shape.joint);
  to.add(new Mesh(shape.solid, bodyMat));
  if (shape.glow) to.add(new Mesh(shape.glow, glowMat));
}

export function makeFigure(shape: FigureShape, glowColor: number, glow: number): Figure {
  const bodyMat = new MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    side: DoubleSide, // a cape is one sheet
    emissive: glowColor,
    emissiveIntensity: glow,
    roughness: FIGURE.roughness,
  });
  const limb = (s?: PartShape): Group => {
    const g = new Group();
    // Raise an arm first (z), then swing it sideways (y).
    g.rotation.order = 'YXZ';
    if (s) addMeshes(g, s, bodyMat);
    return g;
  };
  const inner = new Group();
  const body = new Group();
  addMeshes(body, shape.body, bodyMat);
  const armL = limb(shape.armL);
  const armR = limb(shape.armR);
  const cape = limb(shape.cape);
  inner.add(body, armL, armR, cape);
  const legL = limb(shape.legL);
  const legR = limb(shape.legR);
  const hips = new Group();
  hips.add(legL, legR);
  const group = new Group();
  const sized = new Group();
  sized.scale.setScalar(FIGURE.size);
  sized.add(inner, hips);
  group.add(sized);
  return { group, inner, hips, armL, armR, legL, legR, cape, bodyMat };
}

/** The four boss weapons, all in the right hand; the renderer shows one. */
export function addBossWeapons(fig: Figure): Record<BossWeapon, Group> {
  const make = (kind: BossWeapon): Group => {
    const g = new Group();
    addMeshes(g, weapon(kind), fig.bodyMat);
    g.visible = false;
    fig.armR.add(g);
    return g;
  };
  return { greatsword: make('greatsword'), staff: make('staff'), axe: make('axe'), hammer: make('hammer') };
}
