/**
 * Run-END overlay (Phase 7b permadeath + the W=8 climax). Shown when a run ENDS — in
 * either DEATH (state.runOver, after the death pause → "RUN OVER", accent-red) or
 * VICTORY (state.runWon, beating the final boss → "VICTORY", player-mint + a celebratory
 * variant). Reads UNAMBIGUOUSLY as run-over (not a same-run respawn), then a one-tap/
 * -click/-key RESTART starts a FRESH run via the injected callback. The two end-states
 * are mutually exclusive (the sim guarantees it). PURE RENDER + DOM: reads game state,
 * mutates none.
 *
 * Restart is a plain "start fresh run" callback so a future Phase 9 title screen
 * can redirect it without this overlay assuming anything about menus.
 */

import type { GameState } from '../game/GameState';
import { heatTotal } from '../game/Heat';
import { recordRunDepth } from '../state/Best';
import { loadDayBest, recordDayResult } from '../state/DayBest';
import { dayOf } from '../game/DayRun';
import { applyRunResult, loadMeta, newlyUnlocked, nextUnlock, saveMeta, UNLOCKS } from '../state/Meta';
import { CSS_PALETTE, HEAT } from '../utils/constants';
import { DAY_NAME, dayNote } from './dayText';
import { deathText } from './foeText';
import { DROP_COLOR, heldPowers, POWER_TEXT } from './powerText';
import { unlockStatus } from './UnlocksOverlay';

/** Seconds -> "m:ss". */
function formatTime(totalSec: number): string {
  const s = Math.floor(totalSec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Human-readable labels for unlock ids (the run-end toast) — sourced from the unlock
 *  CATALOG (the single source of truth) so the toast + the Unlocks surface never drift. */
const UNLOCK_LABELS: Record<string, string> = Object.fromEntries(UNLOCKS.map((u) => [u.id, u.label]));
const labelFor = (id: string): string => UNLOCK_LABELS[id] ?? id.toUpperCase();
/** What a gained unlock does — the first catalog row of the id (Fire Rate has two). */
const describe = (id: string): string => UNLOCKS.find((u) => u.id === id)?.description ?? '';

/** The two lines of the unlock block: the headline, and below it what it does or how the
 *  next one opens. Both are empty once everything is open. PURE. */
function unlockLines(gained: readonly string[], next: ReturnType<typeof nextUnlock>): { head: string; what: string } {
  if (gained.length > 0) {
    const head = `🔓 UNLOCKED: ${gained.map(labelFor).join(', ')}`;
    if (gained.length === 1) return { head, what: describe(gained[0]) };
    if (gained.length === 2) return { head, what: gained.map((id) => `${labelFor(id)} · ${describe(id)}`).join('\n') };
    return { head, what: 'Settings › Unlocks says what each one does.' };
  }
  if (!next) return { head: '', what: '' };
  const count = unlockStatus(next);
  return { head: `NEXT UNLOCK: ${next.label}`, what: count ? `${next.hint} · ${count}` : next.hint };
}

export class RunSummary {
  private readonly root: HTMLDivElement;
  private readonly values: Record<string, HTMLSpanElement> = {};
  private readonly bestEl: HTMLDivElement;
  /** The title — "RUN OVER" (death) or "VICTORY" (win); swapped in update(). */
  private readonly titleEl: HTMLDivElement;
  private readonly causeEl: HTMLDivElement;
  private readonly tipEl: HTMLDivElement;
  private readonly powersEl: HTMLDivElement;
  /** Meta unlock line ("🔓 UNLOCKED: Freeze") — shown only when a run earns one. */
  private readonly unlockEl: HTMLDivElement;
  /** Under the unlock line: what the new unlock does, or the deed for the next one. */
  private readonly unlockWhatEl: HTMLDivElement;
  /** After a day's run: DAY_NAME and the day. Empty (no room) after a normal run. */
  private readonly dayEl: HTMLDivElement;
  /** The button of the dungeon of the day, and the note under its name. */
  private readonly dayBtn: HTMLButtonElement;
  private readonly dayBtnNote: HTMLSpanElement;
  private shown = false;
  /** The date the note of the day button was written for. */
  private noteDay = '';
  private readonly onRestart: () => void;
  private readonly onDay: () => void;

  constructor(container: HTMLElement, onRestart: () => void, onDay: () => void = () => {}) {
    this.onRestart = onRestart;
    this.onDay = onDay;

    this.root = document.createElement('div');
    this.root.className = 'run-summary';
    // Block input behind the modal (the move/aim sticks listen on the container);
    // the sim is frozen anyway, this just stops stray stick visuals.
    this.root.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: false });
    this.root.addEventListener('mousedown', (e) => e.stopPropagation());

    const title = document.createElement('div');
    title.className = 'run-summary-title';
    title.textContent = 'RUN OVER';
    title.style.color = CSS_PALETTE.accent;
    this.titleEl = title;

    this.dayEl = document.createElement('div');
    this.dayEl.className = 'run-summary-day';

    this.causeEl = document.createElement('div');
    this.causeEl.className = 'run-summary-cause';
    this.tipEl = document.createElement('div');
    this.tipEl.className = 'run-summary-tip';

    const stats = document.createElement('div');
    stats.className = 'run-summary-stats';
    for (const [key, label] of [
      ['depth', 'DEPTH'],
      ['floors', 'FLOORS CLEARED'],
      ['kills', 'KILLS'],
      ['time', 'TIME'],
    ] as const) {
      const row = document.createElement('div');
      row.className = 'run-summary-row';
      const l = document.createElement('span');
      l.className = 'run-summary-label';
      l.textContent = label;
      const v = document.createElement('span');
      v.className = 'run-summary-value';
      this.values[key] = v;
      row.append(l, v);
      stats.appendChild(row);
    }

    this.powersEl = document.createElement('div');
    this.powersEl.className = 'run-summary-powers';

    this.bestEl = document.createElement('div');
    this.bestEl.className = 'run-summary-best';

    // Meta unlock line — empty (no visible space) unless this run earned an unlock.
    this.unlockEl = document.createElement('div');
    this.unlockEl.className = 'run-summary-best';
    this.unlockWhatEl = document.createElement('div');
    this.unlockWhatEl.className = 'run-summary-unlock-what';

    const btn = document.createElement('button');
    btn.className = 'run-summary-restart';
    btn.textContent = 'RESTART';
    btn.style.color = CSS_PALETTE.player;
    const fire = (e: Event): void => {
      e.preventDefault();
      e.stopPropagation();
      this.onRestart();
    };
    btn.addEventListener('click', fire);
    btn.addEventListener('touchstart', fire, { passive: false });

    const dayBtn = document.createElement('button');
    dayBtn.className = 'run-summary-day-btn';
    const dayName = document.createElement('span');
    dayName.className = 'run-summary-day-name';
    dayName.textContent = DAY_NAME;
    this.dayBtnNote = document.createElement('span');
    this.dayBtnNote.className = 'run-summary-day-note';
    dayBtn.append(dayName, this.dayBtnNote);
    const fireDay = (e: Event): void => {
      e.preventDefault();
      e.stopPropagation();
      this.onDay();
    };
    dayBtn.addEventListener('click', fireDay);
    dayBtn.addEventListener('touchstart', fireDay, { passive: false });
    this.dayBtn = dayBtn;

    const buttons = document.createElement('div');
    buttons.className = 'run-summary-buttons';
    buttons.append(btn, dayBtn);

    this.root.append(title, this.dayEl, this.causeEl, this.tipEl, stats, this.powersEl, this.bestEl, this.unlockEl, this.unlockWhatEl, buttons);
    container.appendChild(this.root);

    window.addEventListener('keydown', this.onKey);
  }

  /** Desktop: Enter restarts while the summary is up. (Space is intentionally
   *  NOT bound — it's the dash key, and would queue a stray dash on the new run.) */
  private onKey = (e: KeyboardEvent): void => {
    if (!this.shown) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      // A held Enter repeats: the one that confirmed 'End this run' must not skip this screen.
      if (e.repeat) return;
      // The day button has the focus: Enter presses it. Any other Enter restarts.
      if (document.activeElement === this.dayBtn) this.onDay();
      else this.onRestart();
    }
  };

  /** Write the note of the day button for the date of the device now. */
  private refreshDayNote(): void {
    const day = dayOf(new Date());
    this.noteDay = day;
    this.dayBtnNote.textContent = dayNote(loadDayBest(day));
  }

  /** Show on a run END — death (runOver) OR victory (runWon) — recording the best +
   *  outcome once, hidden when a fresh run begins. The two end-states are mutually
   *  exclusive (sim-guaranteed); `won` distinguishes the title/colour + the meta flag. */
  update(state: GameState): void {
    const ended = state.runOver || state.runWon;
    if (ended && !this.shown) {
      const won = state.runWon;
      // VICTORY (mint, celebratory) vs RUN OVER (accent-red). The .is-victory class adds
      // the win-only flourish in CSS; both reuse the same stat block + restart.
      this.titleEl.textContent = won ? 'VICTORY' : 'RUN OVER';
      this.titleEl.style.color = won ? CSS_PALETTE.player : CSS_PALETTE.accent;
      this.root.classList.toggle('is-victory', won);

      const death = won ? null : deathText(state.run.lastHitBy, state.boss?.gimmick ?? null);
      this.causeEl.textContent = death?.what ?? '';
      this.tipEl.textContent = death?.tip ?? '';

      const heat = heatTotal(state.config.heat);
      this.values.depth.textContent = heat > 0 ? `${state.run.depth} · HEAT ${heat}` : `${state.run.depth}`;
      this.values.floors.textContent = `${state.run.floorsCleared}`;
      this.values.kills.textContent = `${state.run.kills}`;
      this.values.time.textContent = formatTime(state.run.timeSec);
      this.powersEl.replaceChildren(...heldPowers(state.player).map(({ kind, level }) => {
        const tag = document.createElement('span');
        const tier = level > 1 ? ` ${'I'.repeat(level)}` : '';
        tag.className = 'run-summary-power';
        tag.textContent = `${POWER_TEXT[kind].name}${tier}`;
        tag.style.color = `#${DROP_COLOR[kind].toString(16).padStart(6, '0')}`;
        return tag;
      }));
      const best = recordRunDepth(state.run.depth);
      // The day's result is recorded BEFORE the note is written, so the note shows it.
      const ranDay = state.config.day;
      if (ranDay !== undefined) {
        recordDayResult({ day: ranDay, depth: state.run.depth, kills: state.run.kills, won });
        this.dayEl.textContent = `${DAY_NAME} · ${ranDay}`;
      } else {
        this.dayEl.textContent = '';
      }
      this.refreshDayNote();
      // META: apply this run's outcome to the unlock state + show any new unlock. The
      // "beat a boss" signal without new sim state: floorsCleared >= 1 (descent gates
      // on the boss being dead) OR the current floor's boss is dead (killed-but-died-
      // before-descending) OR a WIN (the final boss is dead by definition). The unlock
      // applies to the NEXT run (restart re-reads meta).
      const before = loadMeta();
      const after = applyRunResult(before, {
        depth: state.run.depth,
        bossDefeated: won || state.run.floorsCleared >= 1 || state.bossDefeated,
        cleanBossKill: state.run.cleanBossKill,
        wildfireKills: state.run.wildfireKills, // This run's count for the Fire Rate milestone.
        heat,
        reachedWinDepth: state.run.depth >= HEAT.unlockDepth,
        won,
      });
      saveMeta(after);
      const bestHeatWon = after.bestHeatWon ?? 0;
      this.bestEl.textContent = bestHeatWon > 0 ? `BEST: WON AT HEAT ${bestHeatWon}` : `BEST: DEPTH ${best.depth}`;
      const gained = newlyUnlocked(before, after);
      const { head, what } = unlockLines(gained, nextUnlock(after));
      // A gained unlock glows in the Freeze blue; the next deed is quieter (the .is-next rule).
      const isNext = gained.length === 0;
      this.unlockEl.classList.toggle('is-next', isNext);
      this.unlockEl.style.color = isNext ? '' : CSS_PALETTE.freeze;
      this.unlockEl.textContent = head;
      this.unlockWhatEl.textContent = what;
      this.root.classList.add('is-visible');
      this.shown = true;
    } else if (ended && this.shown) {
      // The screen stays open through local midnight: the button starts TODAY's dungeon,
      // so the note beside it must follow the date. Only the note is refreshed; nothing is recorded.
      if (dayOf(new Date()) !== this.noteDay) this.refreshDayNote();
    } else if (!ended && this.shown) {
      this.root.classList.remove('is-visible');
      this.shown = false;
    }
  }
}
