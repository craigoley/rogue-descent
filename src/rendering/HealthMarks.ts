import { Sprite, SpriteMaterial, type Scene } from 'three';
import type { Enemy } from '../game/Enemy';
import type { GameState } from '../game/GameState';
import { HEALTH_MARK, POOL, ROOM_KINDS } from '../utils/constants';
import { lerp } from '../utils/math';

export function healthShown(e: Enemy): number {
  return e.active && e.type !== 'boss' && e.fullHealth >= HEALTH_MARK.fromHealth &&
    e.health > 0 && e.health < e.fullHealth ? e.health / e.fullHealth : 0;
}

export class HealthMarks {
  private readonly marks: { track: Sprite; fill: Sprite }[];

  constructor(scene: Scene) {
    // Draw in the transparent pass so an opaque wall can't cover the bar.
    const trackMaterial = new SpriteMaterial({ color: HEALTH_MARK.trackColor, depthTest: false, depthWrite: false });
    const fillMaterial = new SpriteMaterial({ color: HEALTH_MARK.fillColor, depthTest: false, depthWrite: false });
    this.marks = Array.from({ length: POOL.enemies }, () => {
      const track = new Sprite(trackMaterial);
      const fill = new Sprite(fillMaterial);
      track.scale.set(HEALTH_MARK.width, HEALTH_MARK.height, 1);
      fill.renderOrder = track.renderOrder + 1;
      track.visible = fill.visible = false;
      scene.add(track, fill);
      return { track, fill };
    });
  }

  sync(state: GameState, alpha: number): void {
    for (let i = 0; i < this.marks.length; i++) {
      const e = state.enemies[i];
      const { track, fill } = this.marks[i];
      const share = healthShown(e);
      track.visible = fill.visible = share > 0;
      if (share === 0) continue;

      const lift = HEALTH_MARK.lift[e.mimic ? 'mimic' : e.type];
      track.position.set(
        lerp(e.prevX, e.x, alpha),
        lift * (e.champion ? ROOM_KINDS.championSize : 1),
        lerp(e.prevY, e.y, alpha),
      );
      fill.position.copy(track.position);
      fill.scale.set(HEALTH_MARK.width * share, HEALTH_MARK.height, 1);
      // Keep center.x * scale.x equal to half the track width.
      fill.center.x = 0.5 / share;
    }
  }
}
