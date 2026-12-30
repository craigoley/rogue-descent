/**
 * The score: which notes sound on which step. Pure and deterministic (same floor, step
 * and level = same notes), so it is tested without a browser. `Music.ts` plays it.
 *
 * Each floor look has its own piece: key, mode, tempo and a four-bar chord loop. The
 * piece never stops when a fight starts; layers join it on the next step:
 *   calm  pad and a sparse bell line
 *   fight + bass, drums and a quick arpeggio
 *   boss  + a driving bass, more drums and the theme's melody
 */

import { SCORE, type FloorPiece } from '../utils/constants';

export type Level = 'calm' | 'fight' | 'boss';
export type Voice = 'pad' | 'bell' | 'arp' | 'bass' | 'lead' | 'kick' | 'snare' | 'hat';

export interface Note {
  voice: Voice;
  /** Pitch in Hz; 0 for drums. */
  freq: number;
  /** Loudness relative to the voice's own level, 0..1. */
  gain: number;
  /** Length in steps. */
  steps: number;
}

/** Hz of a scale degree (0 = root; may be negative or beyond the octave). */
export function degreeHz(piece: FloorPiece, degree: number, octave: number): number {
  const n = piece.scale.length;
  const wrap = ((degree % n) + n) % n;
  const semis = piece.scale[wrap] + 12 * (Math.floor(degree / n) + octave);
  return piece.root * Math.pow(2, semis / 12);
}

/** A steady pseudo-random number in [0, 1) for one step of one loop. */
function roll(a: number, b: number): number {
  let h = Math.imul(a + 1, 374761393) ^ Math.imul(b + 7, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The notes that start on `step` (counted from the start of the piece). */
export function notesAt(piece: FloorPiece, step: number, level: Level): Note[] {
  const { stepsPerBar } = SCORE;
  const out: Note[] = [];
  const s = step % stepsPerBar;
  const bar = Math.floor(step / stepsPerBar);
  const loopBar = bar % piece.chords.length;
  const chord = piece.chords[loopBar];
  const fighting = level !== 'calm';

  // Pad: the chord, held for the bar.
  if (s === 0) {
    for (const t of [0, 2, 4]) out.push({ voice: 'pad', freq: degreeHz(piece, chord + t, 0), gain: 1, steps: stepsPerBar });
    out.push({ voice: 'pad', freq: degreeHz(piece, chord, -1), gain: 1, steps: stepsPerBar });
  }

  // Bells: a few chord notes per bar, never the same bar twice in a row.
  if (!fighting && s % 2 === 0 && roll(bar, s) < SCORE.bellChance) {
    const t = [0, 2, 4, 7][Math.floor(roll(bar + 99, s) * 4)];
    out.push({ voice: 'bell', freq: degreeHz(piece, chord + t, 1), gain: s === 0 ? 1 : 0.7, steps: 6 });
  }

  if (fighting) {
    const boss = level === 'boss';
    if (s % 2 === 0) {
      const t = [0, 2, 4, 7, 4, 2, 4, 2][s / 2];
      out.push({ voice: 'arp', freq: degreeHz(piece, chord + t, 1), gain: s % 8 === 0 ? 1 : 0.65, steps: 2 });
    }
    const bassHit = boss ? s % 4 !== 1 : [0, 3, 6, 8, 11, 14].includes(s);
    if (bassHit) {
      const up = s === 14 || (boss && s % 8 === 6);
      out.push({ voice: 'bass', freq: degreeHz(piece, chord, up ? 0 : -1), gain: s % 8 === 0 ? 1 : 0.75, steps: 2 });
    }
    if (boss ? s % 4 === 0 : s === 0 || s === 8 || s === 10) out.push({ voice: 'kick', freq: 0, gain: s === 10 ? 0.7 : 1, steps: 2 });
    if (s === 4 || s === 12) out.push({ voice: 'snare', freq: 0, gain: 1, steps: 2 });
    if (boss ? s % 2 === 0 : s % 4 === 2) out.push({ voice: 'hat', freq: 0, gain: s % 4 === 2 ? 1 : 0.5, steps: 1 });
    // The last bar of the loop ends in a fill, so the four bars read as a phrase.
    if (loopBar === piece.chords.length - 1 && s >= 13) out.push({ voice: 'snare', freq: 0, gain: 0.35 + 0.2 * (s - 13), steps: 1 });
    if (boss) {
      const m = piece.melody.find((n) => n[0] === loopBar * stepsPerBar + s);
      if (m) out.push({ voice: 'lead', freq: degreeHz(piece, m[1], 1), gain: 1, steps: m[2] });
    }
  }
  return out;
}

/** The piece for a floor: the same split as the floor looks. */
export function pieceForDepth(depth: number): FloorPiece {
  let piece = SCORE.pieces[0];
  for (const p of SCORE.pieces) if (depth >= p.fromDepth) piece = p;
  return piece;
}
