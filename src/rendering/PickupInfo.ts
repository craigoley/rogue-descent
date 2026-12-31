/**
 * Says what a power does: two cards for a pickup choice or altar trade, and one
 * card after a single pickup or completed trade. DOM overlay; reads the game
 * state, changes nothing in it, and updates the DOM when the display changes.
 */

import { altarDeal, type AltarDeal } from '../game/Altar';
import { playerRoomIndex } from '../game/Encounter';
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
export function openChoice(picks: readonly Pickup[], room?: number): [Pickup, Pickup] | null {
  for (let i = 0; i < picks.length; i++) {
    const a = picks[i];
    if (!a.active || a.pairId < 0 || (room !== undefined && a.room !== room)) continue;
    for (let j = i + 1; j < picks.length; j++) {
      const b = picks[j];
      if (!b.active || b.pairId !== a.pairId || (room !== undefined && b.room !== room)) continue;
      // On the turned view, screen-right is +x and -y.
      return a.x - a.y <= b.x - b.y ? [a, b] : [b, a];
    }
  }
  return null;
}

export class PickupInfo {
  private readonly root: HTMLDivElement;
  private readonly cards: [Card, Card];
  /** What is on show, so a frame without news leaves the DOM alone. */
  private shown = '';
  private lower = false;
  private seed: number | undefined;
  private readonly wasSingle: boolean[] = [];
  private readonly deal: AltarDeal = { give: 'melee', get: 'ranged', level: 0 };
  private previousTrade: PickupKind | null = null;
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

  update(state: GameState, now: number, slotTaken: boolean): void {
    if (this.seed !== undefined && this.seed !== state.seed) {
      this.news = null;
      this.newsUntil = 0;
      this.wasSingle.fill(false);
      this.previousTrade = null;
      // Clear the old words immediately so they cannot fade over the floor title.
      this.root.style.visibility = 'hidden';
      this.show(null, null, false);
    }
    this.seed = state.seed;

    for (let i = 0; i < state.pickups.length; i++) {
      const p = state.pickups[i];
      if (this.wasSingle[i] && !p.active && p.collected && p.kind !== 'health') {
        this.news = p.kind;
        this.newsUntil = now + HUD_UI.pickupNewsMs;
      }
      this.wasSingle[i] = p.active && p.pairId < 0;
    }
    const { altar } = state;
    if (altar.got !== null && this.previousTrade === null) {
      this.news = altar.got;
      this.newsUntil = now + HUD_UI.pickupNewsMs;
    }
    this.previousTrade = altar.got;

    const room = playerRoomIndex(state);
    const choice = openChoice(state.pickups, room);
    if (choice) {
      this.show(choice[0].kind, choice[1].kind, slotTaken);
      return;
    }

    const deal = room === altar.roomIndex && state.rooms[room]?.phase === 'cleared'
      ? altarDeal(state, this.deal)
      : null;
    if (deal) this.show(deal.give, deal.get, slotTaken, deal.level);
    else if (this.news && now < this.newsUntil) this.show(this.news, null, slotTaken);
    else this.show(null, null, slotTaken);
  }

  private show(left: PickupKind | null, right: PickupKind | null, slotTaken: boolean, tradeLevel = 0): void {
    const key = `${left ?? ''}|${right ?? ''}|${tradeLevel}`;
    const sameWords = key === this.shown;
    if (left !== null) {
      const lower = slotTaken || (sameWords && this.lower);
      if (lower !== this.lower) {
        this.lower = lower;
        this.root.classList.toggle('is-lower', lower);
      }
    }
    if (sameWords) return;
    this.shown = key;
    // Hiding keeps the words in place, so they fade out instead of vanishing.
    this.root.classList.toggle('is-visible', left !== null);
    if (left === null) return;
    this.root.style.visibility = '';
    const tier = tradeLevel > 1 ? ` ${'I'.repeat(tradeLevel)}` : '';
    this.fill(this.cards[0], left, tradeLevel ? 'GIVE ' : '', tier);
    if (tradeLevel) this.cards[0].what.textContent = 'Stand on the altar to trade it';
    this.cards[1].el.style.display = right ? '' : 'none';
    if (right) this.fill(this.cards[1], right, tradeLevel ? 'GET ' : '', tier);
  }

  private fill(card: Card, kind: PickupKind, prefix = '', tier = ''): void {
    const text = POWER_TEXT[kind];
    card.name.textContent = `${prefix}${text.name}${tier}`;
    card.what.textContent = text.what;
    card.el.style.setProperty('--card-color', `#${DROP_COLOR[kind].toString(16).padStart(6, '0')}`);
  }
}
