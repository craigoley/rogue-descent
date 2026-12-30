/**
 * Draws the floor: paving, walls, lamps, floor markings and drifting specks, in the
 * look of the current depth (FLOOR_THEMES). Everything static is merged into a few
 * meshes on `build()`, which runs once per floor. Per frame only the light around
 * the hero and the specks move, through shader uniforms, with no allocation.
 *
 * READ-ONLY with respect to game state.
 */

import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  Vector2,
  type Scene,
} from 'three';
import type { GameState } from '../game/GameState';
import { DUNGEON_LOOK as LOOK, MOTES, type FloorTheme } from '../utils/constants';
import { lerp } from '../utils/math';
import { createRng } from '../utils/rng';
import { buildDungeonMesh, type MeshData, type Rgb } from './dungeonMesh';
import { themeForDepth } from './floorTheme';
import { floorTexture, sigilTexture, wallTexture } from './stoneTextures';

const linear = (hex: number): Rgb => {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
};

export class DungeonRenderer {
  private readonly group = new Group();
  /** Hero position on the floor plane, shared by the stone and speck shaders. */
  private readonly hero = { value: new Vector2() };
  private readonly time = { value: 0 };
  private readonly stone: Mesh[];
  private readonly lampGeo = new OctahedronGeometry(LOOK.lampSize);
  private readonly lampMat = new MeshBasicMaterial();
  private lamps: InstancedMesh | null = null;
  private readonly spawnSigil: Mesh;
  private readonly bossSigil: Mesh;
  private readonly motes: Points;
  private readonly moteMat: ShaderMaterial;

  constructor(scene: Scene) {
    scene.add(this.group);
    const floorMat = this.litByHero(new MeshLambertMaterial({ vertexColors: true, map: floorTexture() }));
    const wallMat = this.litByHero(new MeshLambertMaterial({ vertexColors: true, map: wallTexture() }));
    const trimMat = this.litByHero(new MeshLambertMaterial({ vertexColors: true }));
    this.stone = [floorMat, wallMat, trimMat].map((mat) => {
      const m = new Mesh(new BufferGeometry(), mat);
      m.matrixAutoUpdate = false;
      this.group.add(m);
      return m;
    });

    this.spawnSigil = this.makeSigil(8, 4, LOOK.spawnSigilRadius);
    this.bossSigil = this.makeSigil(12, 5, LOOK.bossSigilRadius);

    this.moteMat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uHero: this.hero,
        uTime: this.time,
        uColor: { value: new Color() },
        uRise: { value: 0 },
        uSize: { value: MOTES.size * Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: `
        uniform vec2 uHero; uniform float uTime; uniform float uRise; uniform float uSize;
        attribute float seed; varying float vFade;
        void main() {
          float box = ${MOTES.box.toFixed(1)}; float tall = ${MOTES.height.toFixed(1)};
          vec3 p = position;
          p.x += sin(uTime * ${MOTES.swayRate.toFixed(2)} + seed * 40.0) * ${MOTES.sway.toFixed(2)};
          p.y = mod(p.y + uTime * uRise * (0.5 + seed), tall);
          // Wrap around the hero, so the specks fill the view wherever they walk.
          p.xz = uHero + mod(p.xz - uHero, box) - box * 0.5;
          vFade = smoothstep(0.0, 0.8, p.y) * (1.0 - smoothstep(tall * 0.6, tall, p.y)) * (0.4 + 0.6 * seed);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = uSize * (0.6 + seed);
        }`,
      fragmentShader: `
        uniform vec3 uColor; varying float vFade;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(uColor, (1.0 - smoothstep(0.2, 1.0, d)) * vFade * ${MOTES.opacity.toFixed(2)});
          #include <colorspace_fragment>
        }`,
    });
    const rng = createRng(7);
    const pos: number[] = [];
    const seeds: number[] = [];
    for (let i = 0; i < MOTES.count; i++) {
      pos.push(rng.next() * MOTES.box, rng.next() * MOTES.height, rng.next() * MOTES.box);
      seeds.push(rng.next());
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
    geo.setAttribute('seed', new Float32BufferAttribute(seeds, 1));
    this.motes = new Points(geo, this.moteMat);
    this.motes.frustumCulled = false; // the shader moves them to the hero
    this.group.add(this.motes);
  }

  /** Brighten the stone near the hero and let the distance sink into the dark. */
  private litByHero(mat: MeshLambertMaterial): MeshLambertMaterial {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uHero = this.hero;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vFloorPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFloorPos = position.xz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vFloorPos;\nuniform vec2 uHero;')
        .replace(
          '#include <opaque_fragment>',
          `outgoingLight *= mix(${LOOK.heroLight.toFixed(2)}, ${LOOK.farLight.toFixed(2)},
             smoothstep(${LOOK.nearDist.toFixed(1)}, ${LOOK.farDist.toFixed(1)}, distance(vFloorPos, uHero)));
           #include <opaque_fragment>`,
        );
    };
    return mat;
  }

  private makeSigil(points: number, step: number, radius: number): Mesh {
    const m = new Mesh(
      new PlaneGeometry(radius * 2, radius * 2),
      new MeshBasicMaterial({
        map: sigilTexture(points, step),
        transparent: true,
        opacity: LOOK.sigilOpacity,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    m.rotation.x = -Math.PI / 2;
    m.renderOrder = -2; // under the blob shadows
    this.group.add(m);
    return m;
  }

  /** Rebuild for the floor in `state`. Called once per floor, and frees the old one. */
  build(state: GameState): FloorTheme {
    const theme = themeForDepth(state.run.depth);
    const lampColor = linear(theme.lamp);
    const mesh = buildDungeonMesh(state.room, {
      floor: linear(theme.floor),
      wall: linear(theme.wall),
      wallTop: linear(theme.wallTop),
      trim: linear(theme.trim),
      lamp: lampColor,
    });
    [mesh.floor, mesh.walls, mesh.trim].forEach((data, i) => this.fill(this.stone[i], data));

    if (this.lamps) {
      this.group.remove(this.lamps);
      this.lamps.dispose();
    }
    this.lampMat.color.setHex(theme.lamp).multiplyScalar(LOOK.lampGlow);
    this.lamps = new InstancedMesh(this.lampGeo, this.lampMat, mesh.lamps.length);
    const m = new Matrix4();
    mesh.lamps.forEach((l, i) => {
      m.makeScale(1, LOOK.lampStretch, 1);
      m.setPosition(l.x + l.nx * LOOK.lampProud, LOOK.lampHeight, l.y + l.ny * LOOK.lampProud);
      this.lamps!.setMatrixAt(i, m);
    });
    this.group.add(this.lamps);

    this.spawnSigil.position.set(state.spawn.x, LOOK.sigilY, state.spawn.y);
    const boss = state.rooms[state.bossRoom]?.rect;
    this.bossSigil.visible = boss !== undefined;
    if (boss) {
      const ts = state.room.tileSize;
      this.bossSigil.position.set((boss.x + boss.w / 2) * ts, LOOK.sigilY, (boss.y + boss.h / 2) * ts);
    }
    for (const s of [this.spawnSigil, this.bossSigil]) (s.material as MeshBasicMaterial).color.setHex(theme.lamp);

    (this.moteMat.uniforms.uColor.value as Color).setHex(theme.mote);
    this.moteMat.uniforms.uRise.value = theme.moteRise;
    return theme;
  }

  private fill(mesh: Mesh, data: MeshData): void {
    mesh.geometry.dispose();
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(data.positions, 3));
    g.setAttribute('normal', new Float32BufferAttribute(data.normals, 3));
    g.setAttribute('color', new Float32BufferAttribute(data.colors, 3));
    g.setAttribute('uv', new Float32BufferAttribute(data.uvs, 2));
    g.setIndex(data.indices);
    mesh.geometry = g;
  }

  /** Accessibility: the specks are pure motion, so reduce-motion hides them. */
  setReduceMotion(on: boolean): void {
    this.motes.visible = !on;
  }

  /** Per frame: the light and the specks follow the hero. */
  sync(state: GameState, alpha: number, dt: number): void {
    const p = state.player;
    this.hero.value.set(lerp(p.prevX, p.x, alpha), lerp(p.prevY, p.y, alpha));
    this.time.value += dt;
  }
}
