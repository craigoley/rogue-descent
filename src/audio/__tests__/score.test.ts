import { describe, expect, it } from 'vitest';
import { FLOOR_THEMES, SCORE } from '../../utils/constants';
import { levelFor, type MusicView } from '../Music';
import { degreeHz, notesAt, pieceForDepth, type Level } from '../score';

const LOOP = SCORE.stepsPerBar * 4;
const all = (depth: number, level: Level) =>
  Array.from({ length: LOOP }, (_, s) => notesAt(pieceForDepth(depth), s, level)).flat();
const voices = (depth: number, level: Level) => new Set(all(depth, level).map((n) => n.voice));

describe('score', () => {
  it('every floor look has its own piece', () => {
    expect(SCORE.pieces.map((p) => p.fromDepth)).toEqual(FLOOR_THEMES.map((t) => t.fromDepth));
    expect(new Set(FLOOR_THEMES.map((t) => pieceForDepth(t.fromDepth))).size).toBe(FLOOR_THEMES.length);
  });

  it('a fight adds drums and bass, a boss adds the melody', () => {
    for (const { fromDepth: d } of FLOOR_THEMES) {
      expect([...voices(d, 'calm')].sort()).toEqual(['bell', 'pad']);
      expect(voices(d, 'fight').has('kick') && voices(d, 'fight').has('bass')).toBe(true);
      expect(voices(d, 'fight').has('lead')).toBe(false);
      expect(voices(d, 'boss').has('lead')).toBe(true);
      expect(all(d, 'boss').length).toBeGreaterThan(all(d, 'fight').length);
    }
  });

  it('every note is in the key and a speaker can play it', () => {
    for (const p of SCORE.pieces) {
      for (const level of ['calm', 'fight', 'boss'] as const) {
        for (const n of all(p.fromDepth, level)) {
          if (n.freq === 0) continue;
          expect(n.freq).toBeGreaterThan(45);
          expect(n.freq).toBeLessThan(2000);
          const semi = Math.round(12 * Math.log2(n.freq / p.root));
          expect(p.scale).toContain(((semi % 12) + 12) % 12);
        }
      }
    }
  });

  it('the melody fits its four bars and no two of its notes overlap', () => {
    for (const p of SCORE.pieces) {
      let end = 0;
      for (const [step, , len] of p.melody) {
        expect(step).toBeGreaterThanOrEqual(end);
        end = step + len;
      }
      expect(end).toBeLessThanOrEqual(LOOP);
      expect(degreeHz(p, p.scale.length, 0)).toBeCloseTo(p.root * 2, 6);
    }
  });

  it('is the same every time', () => {
    expect(all(1, 'calm')).toEqual(all(1, 'calm'));
  });
});

describe('levelFor', () => {
  const v = (o: Partial<MusicView>): MusicView => ({ activeRoom: -1, bossRoom: 3, runOver: false, runWon: false, run: { depth: 1 }, player: { alive: true }, ...o });
  it('follows the room, and falls calm when the run ends', () => {
    expect(levelFor(v({}))).toBe('calm');
    expect(levelFor(v({ activeRoom: 1 }))).toBe('fight');
    expect(levelFor(v({ activeRoom: 3 }))).toBe('boss');
    expect(levelFor(v({ activeRoom: 3, runOver: true }))).toBe('calm');
    expect(levelFor(v({ activeRoom: 3, player: { alive: false } }))).toBe('calm');
  });
});
