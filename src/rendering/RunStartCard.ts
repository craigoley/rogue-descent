/**
 * RUN-START LEAN choice (meta Layer 2). A small pre-run card (the RunSummary /
 * UnlocksOverlay modal idiom: centered card, tappable rows) shown before floor 1 —
 * "CHOOSE YOUR LEAN": pick a single kind to STEER this run toward (it drops more often
 * + is the guaranteed first powerup), or "No Lean" for pure RNG (= today exactly).
 *
 * App/DOM layer. The chosen lean flows into the run as config.runStart (a pure input);
 * the card itself mutates no sim state. SUPPRESSED on a fresh save (the caller gates on
 * shouldOfferLean) — the ritual arrives after the first unlock. The last pick is
 * pre-selected (meta.runStart) for a quick, deliberate confirm.
 */

import type { PickupKind } from '../game/Pickup';
import { dayOf } from '../game/DayRun';
import { loadDayBest } from '../state/DayBest';
import { CSS_PALETTE } from '../utils/constants';
import { DAY_NAME, dayNote } from './dayText';
import { POWER_TEXT } from './powerText';

export class RunStartCard {
  private readonly root: HTMLDivElement;
  private readonly card: HTMLDivElement;
  private readonly list: HTMLDivElement;
  private onChoose: ((lean: string | null) => void) | null = null;

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'run-start-overlay';
    // Modal: swallow stray pointer/touch behind the card so the run can't be driven
    // while choosing (no kills → no drops before the lean is set).
    this.root.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: false });
    this.root.addEventListener('mousedown', (e) => e.stopPropagation());

    const card = document.createElement('div');
    card.className = 'run-start-card is-lean';
    this.card = card;

    const title = document.createElement('div');
    title.className = 'run-start-title';
    title.textContent = 'CHOOSE YOUR LEAN';
    title.style.color = CSS_PALETTE.accent;

    const sub = document.createElement('div');
    sub.className = 'run-start-sub';
    sub.textContent = 'Pick a power: it comes first, and more often.';

    this.list = document.createElement('div');
    this.list.className = 'run-start-list';

    card.append(title, sub, this.list);
    this.root.appendChild(card);
    container.appendChild(this.root);
  }

  /** Show the card for `kinds` (+ a No-Lean option), pre-selecting `current`. Resolves by
   *  invoking `onChoose` with the picked kind (or null for No Lean), then hides. */
  offer(
    kinds: readonly string[],
    current: string | null,
    onChoose: (lean: string | null) => void,
    onDay?: () => void,
  ): void {
    this.onChoose = onChoose;
    const rows: HTMLButtonElement[] = [];
    // "No lean" first: all powers equally likely.
    rows.push(this.makeRow(null, 'NO LEAN', 'All powers equally likely', current === null));
    for (const k of kinds) {
      const text = POWER_TEXT[k as PickupKind];
      rows.push(this.makeRow(k, text.name, text.what, current === k));
    }
    // The dungeon of the day is always the LAST row: the play script and the browser
    // tests find the other rows by their place.
    if (onDay) rows.push(this.makeDayRow(onDay));
    this.list.replaceChildren(...rows);
    this.root.classList.add('is-visible');
    this.card.scrollTop = 0;
    rows.find((row) => row.classList.contains('is-selected'))?.scrollIntoView({ block: 'nearest' });
  }

  private makeRow(lean: string | null, label: string, note: string, selected: boolean, pick = true): HTMLButtonElement {
    const row = document.createElement('button');
    row.className = 'run-start-row';
    row.classList.toggle('is-selected', selected); // the last pick, pre-highlighted
    const name = document.createElement('span');
    name.className = 'run-start-row-name';
    name.textContent = label;
    row.appendChild(name);
    if (note) {
      const n = document.createElement('span');
      n.className = 'run-start-row-note';
      n.textContent = note;
      row.appendChild(n);
    }
    const fire = (e: Event): void => {
      e.preventDefault();
      e.stopPropagation();
      this.choose(lean);
    };
    // Only `click`: on a phone the list is longer than the screen, and a row that
    // answers to `touchstart` is picked by the finger that wanted to scroll.
    if (pick) row.addEventListener('click', fire);
    return row;
  }

  /** The row of the dungeon of the day. A press hides the card and calls `onDay`; the lean
   *  stays as saved. Only `click`, like the other rows. */
  private makeDayRow(onDay: () => void): HTMLButtonElement {
    const row = this.makeRow(null, DAY_NAME, dayNote(loadDayBest(dayOf(new Date()))), false, false);
    row.classList.add('is-day');
    row.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.onChoose = null;
      this.root.classList.remove('is-visible');
      onDay();
    });
    return row;
  }

  private choose(lean: string | null): void {
    const cb = this.onChoose;
    this.onChoose = null;
    this.root.classList.remove('is-visible');
    if (cb) cb(lean);
  }
}
