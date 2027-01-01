import { Group, Mesh, MeshBasicMaterial, RingGeometry, type Scene } from 'three';
import type { GameState } from '../game/GameState';
import { dashReadiness, type PlayerState } from '../game/Player';
import { DASH_RING, PALETTE } from '../utils/constants';
import { lerp } from '../utils/math';

// One radial band in RingGeometry has two indexed triangles per segment.
const INDICES_PER_SEGMENT = 6;

export class DashRing {
  private readonly group = new Group();
  private readonly track: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly fill: Mesh<RingGeometry, MeshBasicMaterial>;
  private player: PlayerState | undefined;
  private wasEmpty = false;
  private readyTime = 0;

  constructor(scene: Scene) {
    const { radius, width, segments, trackOpacity, fillOpacity } = DASH_RING;
    const geometry = new RingGeometry(radius - width, radius, segments, 1);
    geometry.rotateX(-Math.PI / 2);
    const material = new MeshBasicMaterial({ color: PALETTE.player, transparent: true, depthWrite: false });
    this.track = new Mesh(geometry, material);
    this.track.material.opacity = trackOpacity;
    this.fill = new Mesh(geometry.clone(), material.clone());
    this.fill.material.opacity = fillOpacity;
    this.fill.renderOrder = 1;
    this.group.renderOrder = 2; // Above the floor decals and the boss's weak-side wedge.
    this.group.visible = false;
    this.group.add(this.track, this.fill);
    scene.add(this.group);
  }

  sync(state: GameState, alpha: number, dt: number): void {
    const p = state.player;
    // Loading a floor or starting a run creates a new player.
    if (p !== this.player || !p.alive) {
      this.player = p;
      this.wasEmpty = false;
      this.readyTime = 0;
    }

    const readiness = dashReadiness(p);
    const empty = readiness < 1;
    const { height, segments, trackOpacity, fillOpacity, readyHold, fadeTime } = DASH_RING;
    if (empty) this.readyTime = 0;
    else if (this.wasEmpty) this.readyTime = readyHold + fadeTime;
    else this.readyTime = Math.max(0, this.readyTime - dt);
    this.wasEmpty = p.alive && empty;

    this.group.visible = p.alive && (empty || this.readyTime > 0);
    if (!this.group.visible) return;

    this.group.position.set(lerp(p.prevX, p.x, alpha), height, lerp(p.prevY, p.y, alpha));
    this.fill.geometry.setDrawRange(0, Math.floor(readiness * segments) * INDICES_PER_SEGMENT);
    const opacity = empty ? 1 : Math.min(1, this.readyTime / fadeTime);
    this.track.material.opacity = trackOpacity * opacity;
    this.fill.material.opacity = fillOpacity * opacity;
  }
}
