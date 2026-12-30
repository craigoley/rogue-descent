/**
 * Stone textures drawn once on a canvas at start-up (no image files). Greyscale:
 * the theme's colour comes from the vertex colours. Both tile seamlessly.
 */

import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import { DUNGEON_LOOK } from '../utils/constants';
import { createRng, type Rng } from '../utils/rng';

const grey = (v: number, a = 1): string => {
  const n = Math.round(Math.max(0, Math.min(1, v)) * 255);
  return `rgba(${n},${n},${n},${a})`;
};

/** One block: a flat face with a lit upper-left edge and a dark lower-right edge. */
function block(g: CanvasRenderingContext2D, rng: Rng, x: number, y: number, w: number, h: number): void {
  const gap = 2;
  const v = 0.8 + rng.next() * 0.14;
  g.fillStyle = grey(v);
  g.fillRect(x + gap, y + gap, w - gap * 2, h - gap * 2);
  g.fillStyle = grey(1, 0.5);
  g.fillRect(x + gap, y + gap, w - gap * 2, 2);
  g.fillRect(x + gap, y + gap, 2, h - gap * 2);
  g.fillStyle = grey(0, 0.28);
  g.fillRect(x + gap, y + h - gap - 3, w - gap * 2, 3);
  g.fillRect(x + w - gap - 3, y + gap, 3, h - gap * 2);
  // Pits, all inside the block so the texture still tiles.
  for (let i = 0; i < 14; i++) {
    g.fillStyle = grey(rng.next() < 0.6 ? 0 : 1, 0.05 + rng.next() * 0.07);
    const s = 2 + rng.next() * 7;
    g.fillRect(x + 8 + rng.next() * (w - 24), y + 6 + rng.next() * (h - 20), s, s * 0.7);
  }
  if (rng.next() < 0.22) {
    g.strokeStyle = grey(0, 0.35);
    g.lineWidth = 2;
    g.beginPath();
    let cx = x + w * (0.25 + rng.next() * 0.5);
    let cy = y + 6;
    g.moveTo(cx, cy);
    while (cy < y + h * 0.75) {
      cx = Math.max(x + 6, Math.min(x + w - 6, cx + (rng.next() - 0.5) * 26));
      cy += 8 + rng.next() * 14;
      g.lineTo(cx, cy);
    }
    g.stroke();
  }
}

function canvasTexture(seed: number, draw: (g: CanvasRenderingContext2D, rng: Rng, size: number) => void): CanvasTexture {
  const size = DUNGEON_LOOK.textureSize;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = grey(0.4);
    g.fillRect(0, 0, size, size);
    draw(g, createRng(seed), size);
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Paving: one-tile slabs, some split into two halves or four small stones. */
export function floorTexture(): CanvasTexture {
  return canvasTexture(11, (g, rng, size) => {
    const n = DUNGEON_LOOK.textureTiles;
    const s = size / n;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const kind = rng.next();
        const px = x * s;
        const py = y * s;
        const half = s / 2;
        if (kind < 0.55) block(g, rng, px, py, s, s);
        else if (kind < 0.7) {
          block(g, rng, px, py, s, half);
          block(g, rng, px, py + half, s, half);
        } else if (kind < 0.85) {
          block(g, rng, px, py, half, s);
          block(g, rng, px + half, py, half, s);
        } else {
          for (const ox of [0, half]) for (const oy of [0, half]) block(g, rng, px + ox, py + oy, half, half);
        }
      }
    }
  });
}

/** Masonry: courses of bricks, every second course shifted by half a brick. */
export function wallTexture(): CanvasTexture {
  return canvasTexture(23, (g, rng, size) => {
    const courses = 8;
    const h = size / courses;
    const w = size / 4;
    for (let r = 0; r < courses; r++) {
      if (r % 2 === 0) for (let i = 0; i < 4; i++) block(g, rng, i * w, r * h, w, h);
      else {
        for (let i = 0; i < 3; i++) block(g, rng, (i + 0.5) * w, r * h, w, h);
        block(g, rng, 0, r * h, w / 2, h);
        block(g, rng, size - w / 2, r * h, w / 2, h);
      }
    }
  });
}

/** A ring of runes, drawn white: the material gives it the theme's lamp colour. */
export function sigilTexture(points: number, step: number): CanvasTexture {
  const size = DUNGEON_LOOK.textureSize;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  if (g) {
    const m = size / 2;
    const rng = createRng(points);
    g.strokeStyle = '#ffffff';
    g.lineWidth = size * 0.012;
    for (const r of [0.47, 0.36]) {
      g.beginPath();
      g.arc(m, m, size * r, 0, Math.PI * 2);
      g.stroke();
    }
    // A compass star: each point of the inner ring joins the one `step` further on.
    for (let i = 0; i < points; i++) {
      const a = (i / points) * Math.PI * 2;
      const b = ((i + step) / points) * Math.PI * 2;
      g.beginPath();
      g.moveTo(m + Math.cos(a) * size * 0.36, m + Math.sin(a) * size * 0.36);
      g.lineTo(m + Math.cos(b) * size * 0.36, m + Math.sin(b) * size * 0.36);
      g.stroke();
    }
    const runes = 24;
    for (let i = 0; i < runes; i++) {
      g.save();
      g.translate(m, m);
      g.rotate((i / runes) * Math.PI * 2);
      g.translate(0, -size * 0.415);
      g.beginPath();
      const u = size * 0.018;
      g.moveTo(-u, u);
      g.lineTo(-u, -u);
      g.lineTo(u, (rng.next() - 0.5) * 2 * u);
      if (rng.next() < 0.5) g.lineTo(-u, u);
      else g.lineTo(u, u);
      g.stroke();
      g.restore();
    }
  }
  return new CanvasTexture(c);
}
