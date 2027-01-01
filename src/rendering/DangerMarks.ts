import {
  BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, LineBasicMaterial, LineLoop,
  Mesh, MeshBasicMaterial, type Scene,
} from 'three';
import type { GameState } from '../game/GameState';
import { DANGER_MARK, ENEMY_TYPES, PALETTE, POOL, SIM_DT } from '../utils/constants';
import { clamp } from '../utils/math';
import { createDangerOutline, createThreat, dangerOutline, DANGER_OUTLINE_CAPACITY, threatOf } from './dangerShape';

const CENTER = DANGER_OUTLINE_CAPACITY + 1;
const FAN = new Uint16Array(DANGER_OUTLINE_CAPACITY * 3);
for (let i = 0; i < DANGER_OUTLINE_CAPACITY; i++) {
  FAN.set([CENTER, i + 1, i], i * 3);
}

function makeFill(material: MeshBasicMaterial) {
  const vertices = new BufferAttribute(new Float32Array((CENTER + 1) * 3), 3).setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', vertices);
  geometry.setIndex(new BufferAttribute(FAN, 1));
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false; // World-space vertices move without changing the mesh transform.
  return { mesh, vertices };
}

function makeMark(areaMaterial: MeshBasicMaterial, progressMaterial: MeshBasicMaterial, edgeMaterial: LineBasicMaterial) {
  const area = makeFill(areaMaterial);
  const progress = makeFill(progressMaterial);
  const edgeGeometry = new BufferGeometry();
  edgeGeometry.setAttribute('position', area.vertices);
  const edge = new LineLoop(edgeGeometry, edgeMaterial);
  edge.frustumCulled = false;

  const group = new Group();
  group.position.y = DANGER_MARK.height;
  group.renderOrder = -2; // Draw below blobs and the boss weak-side wedge.
  progress.mesh.renderOrder = 1;
  edge.renderOrder = 2;
  group.add(area.mesh, progress.mesh, edge);
  group.visible = false;
  return { group, area, progress, edge, longestTimer: 0 };
}

function writeFill(fill: ReturnType<typeof makeFill>, points: Float64Array, count: number, ax: number, ay: number): void {
  const { mesh, vertices } = fill;
  for (let i = 0; i < count; i++) vertices.setXYZ(i, points[2 * i], 0, points[2 * i + 1]);
  vertices.setXYZ(count, points[0], 0, points[1]);
  vertices.setXYZ(CENTER, ax, 0, ay);
  vertices.needsUpdate = true;
  mesh.geometry.setDrawRange(0, count * 3);
}

/** Pooled floor decals. All buffers and scratch storage are allocated once. */
export class DangerMarks {
  private readonly marks: ReturnType<typeof makeMark>[] = [];
  private readonly threat = createThreat();
  private readonly outline = createDangerOutline();
  private readonly rect = { x: 0, y: 0, w: 0, h: 0 };

  constructor(scene: Scene) {
    const base = { color: PALETTE.enemyTelegraph, transparent: true, depthWrite: false };
    const area = new MeshBasicMaterial({ ...base, opacity: DANGER_MARK.areaOpacity });
    const progress = new MeshBasicMaterial({ ...base, opacity: DANGER_MARK.progressOpacity });
    const edge = new LineBasicMaterial({ ...base, opacity: DANGER_MARK.edgeOpacity });
    for (let i = 0; i < POOL.enemies; i++) {
      const mark = makeMark(area, progress, edge);
      this.marks.push(mark);
      scene.add(mark.group);
    }
  }

  sync(state: GameState, alpha: number): void {
    const { threat, outline, rect } = this;
    const ts = state.room.tileSize;
    for (let i = 0; i < this.marks.length; i++) {
      const mark = this.marks[i];
      const e = state.enemies[i];
      const room = state.rooms[e.roomIndex]?.rect;
      mark.group.visible = !!room && threatOf(state, e, threat);
      if (!room || !mark.group.visible) {
        mark.longestTimer = 0;
        continue;
      }

      rect.x = room.x * ts;
      rect.y = room.y * ts;
      rect.w = room.w * ts;
      rect.h = room.h * ts;
      const count = dangerOutline(outline, threat, threat.reach, rect);
      const { ax, ay } = threat;
      writeFill(mark.area, outline.points, count, ax, ay);
      mark.edge.geometry.setDrawRange(0, count);

      let progress = 1;
      if (e.phase === 'telegraph') {
        mark.longestTimer = Math.max(mark.longestTimer, e.timer);
        const duration = e.type === 'boss' ? mark.longestTimer : ENEMY_TYPES.bruiser.telegraph;
        progress = clamp((duration - e.timer - (1 - alpha) * SIM_DT) / duration, 0, 1);
      } else {
        mark.longestTimer = 0;
      }
      mark.progress.mesh.visible = progress > 0;
      if (progress === 1) {
        writeFill(mark.progress, outline.points, count, ax, ay);
      } else if (progress > 0) {
        const growingCount = dangerOutline(outline, threat, threat.reach * progress, rect);
        writeFill(mark.progress, outline.points, growingCount, ax, ay);
      }
    }
  }
}
