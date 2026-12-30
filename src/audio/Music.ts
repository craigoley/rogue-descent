/**
 * Plays the score (`score.ts`) with Web Audio oscillators and noise. No audio files.
 *
 * `sync` runs once per frame and books the notes of the next moment on the audio clock,
 * so the beat stays even when frames are not. When the page is hidden no frames run and
 * the music stops by itself; on return it goes on from the present, not from the past.
 */

import { SCORE, type FloorPiece } from '../utils/constants';
import { notesAt, pieceForDepth, type Level, type Note } from './score';

/** What the music needs to know about the game. */
export interface MusicView {
  activeRoom: number;
  bossRoom: number;
  runOver: boolean;
  runWon: boolean;
  run: { depth: number };
  player: { alive: boolean };
}

/** How tense the music should be right now. */
export function levelFor(game: MusicView): Level {
  if (game.runOver || game.runWon || !game.player.alive || game.activeRoom < 0) return 'calm';
  return game.activeRoom === game.bossRoom ? 'boss' : 'fight';
}

export class Music {
  private bus: GainNode | null = null;
  private echo: DelayNode | null = null;
  private noise: AudioBuffer | null = null;
  private piece: FloorPiece = SCORE.pieces[0];
  private step = 0;
  private nextAt = 0;
  private on = true;

  /** Turn the music on or off, with a short fade. The sound effects are not touched. */
  setOn(on: boolean): void {
    this.on = on;
    if (this.bus) this.bus.gain.setTargetAtTime(on ? SCORE.volume : 0, this.bus.context.currentTime, SCORE.fadeSec);
  }

  /** Book the notes that fall inside the look-ahead. Call once per frame. */
  sync(ctx: BaseAudioContext, out: AudioNode, game: MusicView): void {
    if (!this.on || ctx.state !== 'running') return;
    this.play(ctx, out, pieceForDepth(game.run.depth), levelFor(game), ctx.currentTime + SCORE.lookaheadSec);
  }

  /** Book every step that starts before `until`, on the audio clock. */
  play(ctx: BaseAudioContext, out: AudioNode, piece: FloorPiece, level: Level, until: number): void {
    if (!this.bus) this.build(ctx, out);
    if (piece !== this.piece) {
      this.piece = piece;
      this.step = 0; // a new floor starts its piece from the top
    }
    if (this.nextAt < ctx.currentTime) this.nextAt = ctx.currentTime + SCORE.startSec;
    const stepSec = 60 / piece.bpm / (SCORE.stepsPerBar / 4);
    while (this.nextAt < until) {
      for (const n of notesAt(piece, this.step, level)) this.sound(ctx, n, this.nextAt, n.steps * stepSec);
      this.step++;
      this.nextAt += stepSec;
    }
  }

  private build(ctx: BaseAudioContext, out: AudioNode): void {
    this.bus = ctx.createGain();
    this.bus.gain.value = this.on ? SCORE.volume : 0;
    this.bus.connect(out);
    // One echo for the bells and the lead: a stone hall, cheaply.
    this.echo = ctx.createDelay(1);
    this.echo.delayTime.value = SCORE.echo.sec;
    const back = ctx.createGain();
    back.gain.value = SCORE.echo.feedback;
    this.echo.connect(back).connect(this.echo);
    this.echo.connect(this.bus);
    const frames = Math.floor(ctx.sampleRate * SCORE.noiseSec);
    this.noise = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    let seed = 1;
    for (let i = 0; i < frames; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = (seed / 0xffffffff) * 2 - 1;
    }
  }

  private sound(ctx: BaseAudioContext, n: Note, at: number, sec: number): void {
    const v = SCORE.voices[n.voice];
    const end = at + Math.max(sec, v.attack) + v.release;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(v.gain * n.gain, at + v.attack);
    if (v.held) g.gain.setValueAtTime(v.gain * n.gain, at + Math.max(sec, v.attack));
    g.gain.exponentialRampToValueAtTime(SCORE.silence, end);

    let src: OscillatorNode | AudioBufferSourceNode;
    if (v.type === 'noise') {
      src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
    } else {
      src = ctx.createOscillator();
      src.type = v.type;
      if (n.voice === 'kick') {
        src.frequency.setValueAtTime(SCORE.kick.from, at);
        src.frequency.exponentialRampToValueAtTime(SCORE.kick.to, at + SCORE.kick.sec);
      } else src.frequency.setValueAtTime(n.freq, at);
    }
    if (v.cutoff > 0) {
      const f = ctx.createBiquadFilter();
      f.type = v.type === 'noise' ? 'highpass' : 'lowpass';
      f.frequency.value = v.cutoff;
      src.connect(f).connect(g);
    } else src.connect(g);
    g.connect(this.bus!);
    if (v.echo) g.connect(this.echo!);
    src.start(at);
    src.stop(end);
  }
}
