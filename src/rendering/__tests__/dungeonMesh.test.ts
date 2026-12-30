import { describe, expect, it } from 'vitest';
import { generateDungeon } from '../../game/Dungeon';
import { DUNGEON_LOOK, FLOOR_THEMES, HEAT } from '../../utils/constants';
import { buildDungeonMesh, wallHeightAt, type MeshColors } from '../dungeonMesh';
import { themeForDepth } from '../floorTheme';

const colors: MeshColors = {
  floor: [0.1, 0.1, 0.1],
  wall: [0.1, 0.1, 0.1],
  wallTop: [0.1, 0.1, 0.1],
  trim: [0.1, 0.1, 0.1],
  lamp: [0.2, 0.4, 1],
};
const SEEDS = [1, 7, 777, 12345, 99999];

describe('the floor mesh', () => {
  it('paves every walkable tile, and only those', () => {
    for (const seed of SEEDS) {
      const { room } = generateDungeon(seed);
      const paved = new Set<number>();
      const { positions } = buildDungeonMesh(room, colors).floor;
      // Four vertices per tile; the first is the tile's own corner.
      for (let i = 0; i < positions.length; i += 12) paved.add(positions[i + 2] * room.tilesX + positions[i]);
      room.solid.forEach((solid, i) => expect(paved.has(i)).toBe(!solid));
    }
  });

  it('never lets a tall wall cover a floor tile behind it', () => {
    // The camera looks along (-1, -1): a wall of height h covers the ground up to
    // h tiles away along x and along y.
    for (const seed of SEEDS) {
      const { room } = generateDungeon(seed);
      for (const { tx, ty } of room.walls) {
        if (wallHeightAt(room, tx, ty) !== DUNGEON_LOOK.wallTall) continue;
        for (const [dx, dy] of [[-1, 0], [0, -1], [-1, -1]]) {
          expect(room.solid[(ty + dy) * room.tilesX + tx + dx] ?? true).toBe(true);
        }
      }
    }
  });

  it('hangs lamps on walls that face the camera, apart from each other', () => {
    for (const seed of SEEDS) {
      const { lamps } = buildDungeonMesh(generateDungeon(seed).room, colors);
      expect(lamps.length).toBeGreaterThan(5);
      lamps.forEach((a, i) => {
        expect(a.nx + a.ny).toBe(1);
        for (const b of lamps.slice(i + 1)) {
          expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(DUNGEON_LOOK.lampSpacing);
        }
      });
    }
  });

  it('builds the same finite data for the same floor, within a phone-sized budget', () => {
    for (const seed of SEEDS) {
      const { room } = generateDungeon(seed);
      const mesh = buildDungeonMesh(room, colors);
      expect(buildDungeonMesh(room, colors)).toEqual(mesh);
      let triangles = 0;
      for (const part of [mesh.floor, mesh.walls, mesh.trim]) {
        expect([...part.positions, ...part.colors, ...part.uvs].every(Number.isFinite)).toBe(true);
        triangles += part.indices.length / 3;
      }
      expect(triangles).toBeLessThan(20_000);
    }
  });
});

describe('the look of a depth', () => {
  it('changes on the way down and gives the final boss a floor of its own', () => {
    const names = Array.from({ length: HEAT.unlockDepth }, (_, i) => themeForDepth(i + 1).name);
    expect(new Set(names).size).toBe(FLOOR_THEMES.length);
    expect(names.filter((n) => n === names[HEAT.unlockDepth - 1])).toHaveLength(1);
  });
});
