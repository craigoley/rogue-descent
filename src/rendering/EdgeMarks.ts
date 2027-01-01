import type { GameState } from '../game/GameState';
import { PALETTE, POOL } from '../utils/constants';
import { lerp } from '../utils/math';

interface EdgePoint {
  x: number;
  y: number;
  turn: number;
}

/** Find where the ray from the hero to an off-screen foe exits the picture. */
export function edgePoint(
  heroX: number, heroY: number, foeX: number, foeY: number,
  width: number, height: number, out: EdgePoint,
): boolean {
  if (foeX >= 0 && foeX <= width && foeY >= 0 && foeY <= height) return false;

  const dx = foeX - heroX;
  const dy = foeY - heroY;
  const tx = dx === 0 ? Infinity : ((dx > 0 ? width : 0) - heroX) / dx;
  const ty = dy === 0 ? Infinity : ((dy > 0 ? height : 0) - heroY) / dy;
  const exit = Math.min(tx, ty);
  out.x = heroX + dx * exit;
  out.y = heroY + dy * exit;
  out.turn = Math.atan2(dy, dx);
  return true;
}

interface Mark extends EdgePoint {
  el: HTMLSpanElement;
  visible: boolean;
}

interface ScreenView {
  worldToScreenPx(x: number, y: number): { x: number; y: number };
}

export class EdgeMarks {
  private readonly container: HTMLElement;
  private readonly marks: Mark[] = [];
  private readonly point: EdgePoint = { x: 0, y: 0, turn: 0 };

  constructor(container: HTMLElement) {
    this.container = container;
    const amber = `#${PALETTE.enemyTelegraph.toString(16).padStart(6, '0')}`;
    for (let i = 0; i < POOL.enemies; i++) {
      const el = document.createElement('span');
      el.className = 'edge-mark';
      el.setAttribute('aria-hidden', 'true');
      el.style.color = amber;
      container.appendChild(el);
      this.marks.push({ el, visible: false, x: NaN, y: NaN, turn: NaN });
    }
  }

  sync(state: GameState, alpha: number, view: ScreenView): void {
    const { player, enemies } = state;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    const canShow = player.alive && width > 0 && height > 0;
    let heroX = 0;
    let heroY = 0;
    if (canShow) {
      const hero = view.worldToScreenPx(lerp(player.prevX, player.x, alpha), lerp(player.prevY, player.y, alpha));
      // The view reuses its pixel coordinates for the next projection.
      heroX = hero.x;
      heroY = hero.y;
    }

    for (let i = 0; i < this.marks.length; i++) {
      const mark = this.marks[i];
      const enemy = enemies[i];
      let visible = false;
      if (canShow && enemy.active && enemy.phase === 'telegraph') {
        const foe = view.worldToScreenPx(lerp(enemy.prevX, enemy.x, alpha), lerp(enemy.prevY, enemy.y, alpha));
        visible = edgePoint(heroX, heroY, foe.x, foe.y, width, height, this.point);
      }
      if (visible) {
        const { x, y, turn } = this.point;
        if (mark.x !== x) mark.el.style.setProperty('--x', `${x}px`);
        if (mark.y !== y) mark.el.style.setProperty('--y', `${y}px`);
        if (mark.turn !== turn) mark.el.style.setProperty('--turn', `${turn}rad`);
        mark.x = x;
        mark.y = y;
        mark.turn = turn;
      }
      if (mark.visible !== visible) {
        mark.el.classList.toggle('is-visible', visible);
        mark.visible = visible;
      }
    }
  }
}
