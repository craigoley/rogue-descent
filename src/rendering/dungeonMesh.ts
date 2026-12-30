/**
 * Builds the vertex data of a floor from its solid grid: stone floor, walls, worn
 * wall edges and lamp positions, with the lamps' light baked into vertex colours.
 * PURE (no three, no DOM), so the rules that matter for play are unit-tested:
 *  - a wall in front of a floor is LOW, so it can never hide a fighter;
 *  - every walkable tile has a floor.
 *
 * The camera never turns, so only faces that point up, +x or +z are built.
 * Game (x, y) maps to three (x, z). Colours are linear RGB.
 */

import type { RoomState } from '../game/Room';
import { DUNGEON_LOOK as LOOK } from '../utils/constants';

export type Rgb = readonly [number, number, number];

export interface MeshColors {
  floor: Rgb;
  wall: Rgb;
  wallTop: Rgb;
  trim: Rgb;
  lamp: Rgb;
}

/** Triangle soup for one draw call (indexed quads). */
export interface MeshData {
  positions: number[];
  normals: number[];
  colors: number[];
  uvs: number[];
  indices: number[];
}

/** A lamp on a tall wall. (nx, ny) points from the wall into the room. */
export interface Lamp {
  x: number;
  y: number;
  nx: number;
  ny: number;
}

export interface DungeonMesh {
  floor: MeshData;
  walls: MeshData;
  trim: MeshData;
  lamps: Lamp[];
}

const Cell = { Void: 0, Floor: 1, Wall: 2 } as const;

const emptyMesh = (): MeshData => ({ positions: [], normals: [], colors: [], uvs: [], indices: [] });

/** Stable 0..1 noise per tile, so a floor looks the same each time it is built. */
export function tileNoise(tx: number, ty: number): number {
  let h = Math.imul(tx + 1, 0x27d4eb2d) ^ Math.imul(ty + 1, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** Tiles behind a wall (away from the camera) that a tall wall would cover. */
const HIDDEN_BEHIND = [
  [-1, 0],
  [0, -1],
  [-1, -1],
  [-2, -1],
  [-1, -2],
  [-2, -2],
] as const;

/** Height of the wall at (tx, ty): low when a floor lies behind it. */
export function wallHeightAt(room: RoomState, tx: number, ty: number): number {
  for (const [dx, dy] of HIDDEN_BEHIND) {
    const x = tx + dx;
    const y = ty + dy;
    if (x >= 0 && y >= 0 && !room.solid[y * room.tilesX + x]) return LOOK.wallLow;
  }
  return LOOK.wallTall;
}

/** Lamps on the tall walls that face the camera, evenly spread. */
export function placeLamps(room: RoomState): Lamp[] {
  const ts = room.tileSize;
  const isFloor = (x: number, y: number): boolean =>
    x < room.tilesX && y < room.tilesY && !room.solid[y * room.tilesX + x];
  const lamps: Lamp[] = [];
  const add = (x: number, y: number, nx: number, ny: number): void => {
    if (lamps.every((l) => Math.hypot(l.x - x, l.y - y) >= LOOK.lampSpacing)) lamps.push({ x, y, nx, ny });
  };
  for (const { tx, ty } of room.walls) {
    if (wallHeightAt(room, tx, ty) !== LOOK.wallTall) continue;
    // Two floor tiles side by side: a lamp never hangs in the mouth of a corner.
    if (isFloor(tx + 1, ty) && isFloor(tx + 1, ty + 1)) add((tx + 1) * ts, (ty + 0.5) * ts, 1, 0);
    else if (isFloor(tx, ty + 1) && isFloor(tx + 1, ty + 1)) add((tx + 0.5) * ts, (ty + 1) * ts, 0, 1);
  }
  return lamps;
}

export function buildDungeonMesh(room: RoomState, colors: MeshColors): DungeonMesh {
  const { tilesX, tilesY, tileSize: ts } = room;
  const cells = new Uint8Array(tilesX * tilesY);
  for (let i = 0; i < cells.length; i++) if (!room.solid[i]) cells[i] = Cell.Floor;
  for (const w of room.walls) cells[w.ty * tilesX + w.tx] = Cell.Wall;
  const cellAt = (tx: number, ty: number): number =>
    tx < 0 || ty < 0 || tx >= tilesX || ty >= tilesY ? Cell.Void : cells[ty * tilesX + tx];

  const lamps = placeLamps(room);
  const floor = emptyMesh();
  const walls = emptyMesh();
  const trim = emptyMesh();
  const span = LOOK.textureTiles * ts;

  /** Append one vertex; `shade` darkens the stone, lamps then add their light. */
  const vertex = (m: MeshData, x: number, h: number, y: number, n: Rgb, u: number, v: number, c: Rgb, shade: number): void => {
    let r = LOOK.baseLight;
    let g = LOOK.baseLight;
    let b = LOOK.baseLight;
    for (const l of lamps) {
      const d = Math.hypot(l.x + l.nx * 0.5 - x, l.y + l.ny * 0.5 - y, (LOOK.lampHeight - h) * 0.5) / LOOK.lampReach;
      if (d >= 1) continue;
      const k = (1 - d) * (1 - d) * LOOK.lampStrength;
      r += colors.lamp[0] * k;
      g += colors.lamp[1] * k;
      b += colors.lamp[2] * k;
    }
    m.positions.push(x, h, y);
    m.normals.push(n[0], n[1], n[2]);
    m.uvs.push(u, v);
    m.colors.push(c[0] * r * shade, c[1] * g * shade, c[2] * b * shade);
  };
  const closeQuad = (m: MeshData): void => {
    const i = m.positions.length / 3 - 4;
    m.indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };

  const UP: Rgb = [0, 1, 0];
  /** Flat rectangle; corners run counter-clockwise seen from above. */
  const flat = (m: MeshData, x0: number, y0: number, x1: number, y1: number, h: number, c: Rgb, shade: readonly number[]): void => {
    vertex(m, x0, h, y0, UP, x0 / span, y0 / span, c, shade[0]);
    vertex(m, x0, h, y1, UP, x0 / span, y1 / span, c, shade[1]);
    vertex(m, x1, h, y1, UP, x1 / span, y1 / span, c, shade[2]);
    vertex(m, x1, h, y0, UP, x1 / span, y0 / span, c, shade[3]);
    closeQuad(m);
  };
  /** Upright rectangle facing +x (alongX = false) or +z (alongX = true). */
  const upright = (x: number, y: number, alongX: boolean, h0: number, h1: number, shade0: number, shade1: number): void => {
    const n: Rgb = alongX ? [0, 0, 1] : [1, 0, 0];
    const ax = x;
    const ay = alongX ? y : y + ts;
    const bx = alongX ? x + ts : x;
    const by = y;
    const u0 = (alongX ? ax : -ay) / span;
    const u1 = (alongX ? bx : -by) / span;
    vertex(walls, ax, h0, ay, n, u0, h0 / span, colors.wall, shade0);
    vertex(walls, bx, h0, by, n, u1, h0 / span, colors.wall, shade0);
    vertex(walls, bx, h1, by, n, u1, h1 / span, colors.wall, shade1);
    vertex(walls, ax, h1, ay, n, u0, h1 / span, colors.wall, shade1);
    closeQuad(walls);
  };

  const cornerShade = (cx: number, cy: number): number => {
    const walled =
      cellAt(cx - 1, cy - 1) !== Cell.Floor ||
      cellAt(cx, cy - 1) !== Cell.Floor ||
      cellAt(cx - 1, cy) !== Cell.Floor ||
      cellAt(cx, cy) !== Cell.Floor;
    return walled ? LOOK.cornerShade : 1;
  };

  for (let ty = 0; ty < tilesY; ty++) {
    for (let tx = 0; tx < tilesX; tx++) {
      const cell = cells[ty * tilesX + tx];
      if (cell === Cell.Void) continue;
      const tone = 1 + (tileNoise(tx, ty) * 2 - 1) * LOOK.tileVariation;
      const x0 = tx * ts;
      const y0 = ty * ts;
      const x1 = x0 + ts;
      const y1 = y0 + ts;
      if (cell === Cell.Floor) {
        flat(floor, x0, y0, x1, y1, 0, colors.floor, [
          tone * cornerShade(tx, ty),
          tone * cornerShade(tx, ty + 1),
          tone * cornerShade(tx + 1, ty + 1),
          tone * cornerShade(tx + 1, ty),
        ]);
        continue;
      }

      const h = wallHeightAt(room, tx, ty);
      flat(walls, x0, y0, x1, y1, h, colors.wallTop, [tone, tone, tone, tone]);
      // The two sides the camera sees: down to the floor, to a lower wall, or into the void.
      for (const alongX of [false, true]) {
        const nx = alongX ? tx : tx + 1;
        const ny = alongX ? ty + 1 : ty;
        const side = cellAt(nx, ny);
        const fx = alongX ? x0 : x1;
        const fy = alongX ? y1 : y0;
        if (side === Cell.Floor) upright(fx, fy, alongX, 0, h, LOOK.wallFootShade, 1);
        else if (side === Cell.Void) {
          upright(fx, fy, alongX, 0, h, LOOK.wallFootShade, 1);
          upright(fx, fy, alongX, -LOOK.drop, 0, 0, LOOK.wallFootShade);
        } else {
          const lower = wallHeightAt(room, nx, ny);
          if (lower < h) upright(fx, fy, alongX, lower, h, LOOK.wallFootShade, 1);
        }
      }
      // A worn edge wherever the top ends: at a floor, a lower wall or the void.
      const w = LOOK.trimWidth;
      const t = h + LOOK.trimLift;
      const ends = (nx: number, ny: number): boolean =>
        cellAt(nx, ny) !== Cell.Wall || wallHeightAt(room, nx, ny) < h;
      const even = [1, 1, 1, 1];
      if (ends(tx + 1, ty)) flat(trim, x1 - w, y0, x1, y1, t, colors.trim, even);
      if (ends(tx - 1, ty)) flat(trim, x0, y0, x0 + w, y1, t, colors.trim, even);
      if (ends(tx, ty + 1)) flat(trim, x0, y1 - w, x1, y1, t, colors.trim, even);
      if (ends(tx, ty - 1)) flat(trim, x0, y0, x1, y0 + w, t, colors.trim, even);
    }
  }
  return { floor, walls, trim, lamps };
}
