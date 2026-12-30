/**
 * Says what a power does: two cards while a chest offers a choice, and one line
 * after a power that was picked up without a choice. DOM overlay; reads the game
 * state, changes nothing in it, and touches the DOM only when the text changes.
 */

import type { GameState } from '../game/GameState';
import type { Pickup, PickupKind } from '../game/Pickup';
import { HUD_UI } from '../utils/constants';
import { DROP_COLOR, POWER_TEXT } from './powerText';

interface Card {
  el: HTMLDivElement;
  name: HTMLDivElement;
  what: HTMLDivElement;
}

/** The two picks of an open choice, in the order they stand on the SCREEN. */
export function openChoice(picks: readonly Pickup[]): [Pickup, Pickup] | null {
  for (let i = 0; i < picks.length; i++) {
    const a = picks[i];
    if (!a.active || a.pairId < 0) continue;
    for (let j = i + 1; j < picks.length; j++) {
      const b = picks[j];
      // On the turned view, screen-right is +x and -y.
      if (b.active && b.pairId === a.pairId) return a.x - a.y <= b.x - b.y ? [a, b] : [b, a];
    }
  }
  return null;
}

export class PickupInfo {
  private readonly root: HTMLDivElement;
  private readonly cards: [Card, Card];
  /** What is on show, so a frame without news leaves the DOM alone. */
  private shown = '';
  private readonly wasSingle: boolean[] = [];
  private news: PickupKind | null = null;
  private newsUntil = 0;

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'hud-pickup-info';
    this.root.setAttribute('role', 'status');
    this.cards = [this.makeCard(), this.makeCard()];
    container.appendChild(this.root);
  }

  private makeCard(): Card {
    const el = document.createElement('div');
    el.className = 'hud-pickup-card';
    const name = document.createElement('div');
    name.className = 'hud-pickup-name';
    const what = document.createElement('div');
    what.className = 'hud-pickup-what';
    el.append(name, what);
    this.root.appendChild(el);
    return { el, name, what };
  }

  update(state: GameState, now: number): void {
    for (let i = 0; i < state.pickups.length; i++) {
      const p = state.pickups[i];
      if (this.wasSingle[i] && !p.active && p.collected && p.kind !== 'health') {
        this.news = p.kind;
        this.newsUntil = now + HUD_UI.pickupNewsMs;
      }
      this.wasSingle[i] = p.active && p.pairId < 0;
    }
    const choice = openChoice(state.pickups);
    if (choice) this.show(choice[0].kind, choice[1].kind);
    else if (this.news && now < this.newsUntil) this.show(this.news, null);
    else this.show(null, null);
  }

  private show(left: PickupKind | null, right: PickupKind | null): void {
    const key = `${left ?? ''}|${right ?? ''}`;
    if (key === this.shown) return;
    this.shown = key;
    // Hiding keeps the words in place, so they fade out instead of vanishing.
    this.root.classList.toggle('is-visible', left !== null);
    if (left === null) return;
    this.fill(this.cards[0], left);
    this.cards[1].el.style.display = right ? '' : 'none';
    if (right) this.fill(this.cards[1], right);
  }

  private fill(card: Card, kind: PickupKind): void {
    const text = POWER_TEXT[kind];
    card.name.textContent = text.name;
    card.what.textContent = text.what;
    card.el.style.setProperty('--card-color', `#${DROP_COLOR[kind].toString(16).padStart(6, '0')}`);
  }
}
