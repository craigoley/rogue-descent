/**
 * Minimap overlay — a small top-right canvas schematic so the player can orient
 * on the big BSP floor. PURE RENDER: reads game state, mutates nothing, adds no
 * game state.
 *
 * The floor layout is static per floor, so the schematic (corridors + rooms) is
 * drawn ONCE into an offscreen canvas on floor-change (detected by a seed change
 * — covers ?debug G-regenerate and, later, descent). Per frame the visible
 * canvas blits that cached layer, then draws room tints, live marks and the
 * player dot — no per-frame layout work or allocation.
 *
 * The footprint is read from the live `room.solid` (always the actual floor);
 * the room RECTS (for the brighter room fills + current-room highlight) come from
 * the pure, deterministic `generateDungeon(seed)` — the same seed the floor was
 * built from, so it matches exactly. Nothing here writes game state.
 */

import { generateDungeon, type Rect } from '../game/Dungeon';
import type { GameState } from '../game/GameState';
import { MINIMAP } from '../utils/constants';
import { lerp } from '../utils/math';

export class Minimap {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly staticCanvas: HTMLCanvasElement;
  private readonly staticCtx: CanvasRenderingContext2D;
  private readonly dpr: number;

  private builtSeed = Number.NaN;
  private rooms: Rect[] = [];
  private tileSize = 1;
  private scale = 1; // CSS px per tile
  private originX = 0; // the floor's corner from the map's centre, CSS px
  private originY = 0;

  constructor(container: HTMLElement) {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas = this.makeCanvas();
    this.canvas.className = 'minimap';
    container.appendChild(this.canvas);
    this.ctx = get2d(this.canvas);
    this.ctx.scale(this.dpr, this.dpr);

    this.staticCanvas = this.makeCanvas();
    this.staticCtx = get2d(this.staticCanvas);
    this.staticCtx.scale(this.dpr, this.dpr);
  }

  private makeCanvas(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = MINIMAP.size * this.dpr;
    c.height = MINIMAP.size * this.dpr;
    c.style.width = `${MINIMAP.size}px`;
    c.style.height = `${MINIMAP.size}px`;
    return c;
  }

  /** Draw the minimap for this frame. `alpha` interpolates the player dot like
   *  the rest of the renderers. Rebuilds the static layer when the floor changes. */
  update(state: GameState, alpha: number): void {
    if (state.seed !== this.builtSeed) this.rebuild(state);
    this.draw(state, alpha);
  }

  /** Redraw the static floor layer (corridors + rooms). Floor-change only. */
  private rebuild(state: GameState): void {
    const room = state.room;
    this.tileSize = room.tileSize;
    const inner = MINIMAP.size - MINIMAP.padding * 2;
    // Turned an eighth like the camera's view, the floor is (w + h) / √2 across.
    this.scale = (inner * Math.SQRT2) / (room.tilesX + room.tilesY);
    this.originX = (-room.tilesX * this.scale) / 2;
    this.originY = (-room.tilesY * this.scale) / 2;
    // Deterministic regeneration of the same seed yields the same rooms as the
    // live floor — read-only, used only for the rect metadata.
    this.rooms = generateDungeon(state.seed).rooms;

    const g = this.staticCtx;
    const s = this.scale;
    g.clearRect(0, 0, MINIMAP.size, MINIMAP.size);
    g.fillStyle = MINIMAP.colors.bg;
    g.fillRect(0, 0, MINIMAP.size, MINIMAP.size);

    g.save();
    this.turn(g);
    // Walkable footprint (rooms + corridors) from the ACTUAL floor grid.
    g.fillStyle = MINIMAP.colors.corridor;
    for (let ty = 0; ty < room.tilesY; ty++) {
      for (let tx = 0; tx < room.tilesX; tx++) {
        if (!room.solid[ty * room.tilesX + tx]) {
          g.fillRect(this.originX + tx * s, this.originY + ty * s, s + 0.5, s + 0.5);
        }
      }
    }
    // Rooms brighter on top.
    g.fillStyle = MINIMAP.colors.room;
    for (const r of this.rooms) {
      g.fillRect(this.originX + r.x * s, this.originY + r.y * s, r.w * s, r.h * s);
    }

    g.restore();

    // Border (painted from the constant so CSS stays colour-literal-free).
    g.strokeStyle = MINIMAP.colors.border;
    g.lineWidth = 1;
    g.strokeRect(0.5, 0.5, MINIMAP.size - 1, MINIMAP.size - 1);

    this.builtSeed = state.seed;
  }

  /** Per-frame: blit the cached floor, then draw room tints, marks and the dot. */
  private draw(state: GameState, alpha: number): void {
    const ctx = this.ctx;
    const s = this.scale;
    ctx.clearRect(0, 0, MINIMAP.size, MINIMAP.size);
    ctx.drawImage(this.staticCanvas, 0, 0, MINIMAP.size, MINIMAP.size);

    ctx.save();
    this.turn(ctx);
    const p = state.player;
    const wx = lerp(p.prevX, p.x, alpha);
    const wy = lerp(p.prevY, p.y, alpha);
    const tx = wx / this.tileSize;
    const ty = wy / this.tileSize;

    // Encounter progress tint: cleared rooms (done) + the active (locked) room.
    // state.rooms[i].rect is index-aligned with this.rooms (same generator).
    for (const enc of state.rooms) {
      const tint =
        enc.phase === 'cleared'
          ? MINIMAP.colors.clearedRoom
          : enc.phase === 'active'
            ? MINIMAP.colors.activeRoom
            : null;
      if (!tint) continue;
      const r = enc.rect;
      ctx.fillStyle = tint;
      ctx.fillRect(this.originX + r.x * s, this.originY + r.y * s, r.w * s, r.h * s);
    }

    // Boss room (crimson) while the boss LIVES — wayfinding to the floor's climax,
    // shown from floor start (the destination, not a spoiler). Once the boss dies
    // the stairs pin to this same room (#50) and the violet stairs mark below takes
    // over, so the room reads boss-red -> violet automatically (the two gates are
    // mutually exclusive: !bossDefeated here vs stairs.active below).
    if (!state.bossDefeated && state.bossRoom >= 0 && state.bossRoom < state.rooms.length) {
      const r = state.rooms[state.bossRoom].rect;
      ctx.fillStyle = MINIMAP.colors.bossRoom;
      ctx.fillRect(this.originX + r.x * s, this.originY + r.y * s, r.w * s, r.h * s);
    }

    // Stairs room (violet) once the floor is cleared — the "where do I go" mark,
    // drawn over the cleared tint so the exit stands out on the overview.
    const stairs = state.stairs;
    if (stairs.active && stairs.roomIndex >= 0) {
      const r = state.rooms[stairs.roomIndex].rect;
      ctx.fillStyle = MINIMAP.colors.stairsRoom;
      ctx.fillRect(this.originX + r.x * s, this.originY + r.y * s, r.w * s, r.h * s);
    }

    this.drawMarks(state);

    // Player dot.
    ctx.fillStyle = MINIMAP.colors.player;
    ctx.beginPath();
    ctx.arc(this.originX + tx * s, this.originY + ty * s, MINIMAP.dotRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawMarks(state: GameState): void {
    const ctx = this.ctx;
    const worldScale = this.scale / this.tileSize;
    const size = MINIMAP.chestMarkSize;
    ctx.fillStyle = MINIMAP.colors.chestMark;
    ctx.strokeStyle = MINIMAP.colors.markEdge;
    ctx.lineWidth = MINIMAP.markEdgeWidth;
    for (let i = 0; i < state.chests.length; i++) {
      const chest = state.chests[i];
      if (!chest.active || chest.opened) continue;
      const x = this.originX + chest.x * worldScale - size / 2;
      const y = this.originY + chest.y * worldScale - size / 2;
      ctx.fillRect(x, y, size, size);
      ctx.strokeRect(x, y, size, size);
    }

    const altar = state.altar;
    if (altar.roomIndex < 0 || altar.got !== null) return;
    const x = this.originX + altar.x * worldScale;
    const y = this.originY + altar.y * worldScale;
    ctx.beginPath();
    ctx.arc(x, y, MINIMAP.altarMarkRadius, 0, Math.PI * 2);
    ctx.lineWidth = MINIMAP.altarMarkWidth + 2 * MINIMAP.markEdgeWidth;
    ctx.stroke();
    ctx.strokeStyle = MINIMAP.colors.altarMark;
    ctx.lineWidth = MINIMAP.altarMarkWidth;
    ctx.stroke();
  }

  /** Turn the drawing like the camera's view, so up on the map is up on the screen. */
  private turn(g: CanvasRenderingContext2D): void {
    g.translate(MINIMAP.size / 2, MINIMAP.size / 2);
    g.rotate(Math.PI / 4);
  }
}

function get2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('minimap: 2D canvas context unavailable');
  return ctx;
}
