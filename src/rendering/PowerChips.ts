import { currentPowerupLevel, type PickupKind } from '../game/Pickup';
import type { PlayerState } from '../game/Player';
import { HUD_UI, POWERUP_MAX_LEVEL } from '../utils/constants';
import { DROP_COLOR, POWER_TEXT } from './powerText';

// EXTRA DASH already shows its level in the dash bar.
const CHIP_SPECS: readonly [kind: PickupKind, modifier: string, pipCount?: number][] = [
  ['melee', 'is-melee'],
  ['ranged', 'is-ranged'],
  ['pierce', 'is-pierce'],
  ['knockback', 'is-knockback'],
  ['lifesteal', 'is-lifesteal'],
  ['burn', 'is-burn'],
  ['chain', 'is-chain'],
  ['crit', 'is-crit'],
  ['freeze', 'is-freeze'],
  ['fireRate', 'is-fire-rate'],
  ['maxHp', 'is-maxhp'],
  ['damageReduction', 'is-armor'],
  ['fasterRecharge', 'is-fast-dash', 0],
  ['dashStrike', 'is-dash-strike', 0],
  ['riposte', 'is-riposte', 0],
];

interface Chip {
  kind: PickupKind;
  el: HTMLSpanElement;
  pips: HTMLSpanElement[];
  prevLevel: number;
  flareUntil: number;
}

export class PowerChips {
  private readonly row: HTMLDivElement;
  private readonly chips: Chip[] = [];

  constructor(container: HTMLElement) {
    this.row = document.createElement('div');
    this.row.className = 'hud-bar-row is-powers hud-powers';
    for (const [kind, modifier, pipCount = POWERUP_MAX_LEVEL] of CHIP_SPECS) {
      const el = document.createElement('span');
      el.className = `hud-chip ${modifier}`;
      el.style.setProperty('--chip-color', `#${DROP_COLOR[kind].toString(16).padStart(6, '0')}`);

      const label = document.createElement('span');
      label.className = 'hud-chip-label';
      label.textContent = POWER_TEXT[kind].name;
      el.appendChild(label);

      const pips: HTMLSpanElement[] = [];
      if (pipCount > 0) {
        const wrap = document.createElement('span');
        wrap.className = 'hud-chip-pips';
        for (let i = 0; i < pipCount; i++) {
          const pip = document.createElement('span');
          pip.className = 'hud-chip-pip';
          wrap.appendChild(pip);
          pips.push(pip);
        }
        el.appendChild(wrap);
      }
      this.chips.push({ kind, el, pips, prevLevel: 0, flareUntil: 0 });
      this.row.appendChild(el);
    }
    container.appendChild(this.row);
  }

  update(player: PlayerState, now: number, reduceMotion: boolean): void {
    let held = 0;
    for (let i = 0; i < this.chips.length; i++) {
      const chip = this.chips[i];
      const level = currentPowerupLevel(player, chip.kind);
      if (level > 0) held++;
      if (level !== chip.prevLevel) {
        if (level > chip.prevLevel) chip.flareUntil = now + HUD_UI.chipFlareMs;
        if (level === 0) chip.flareUntil = 0;
        chip.prevLevel = level;
        chip.el.classList.toggle('is-on', level > 0);
        for (let j = 0; j < chip.pips.length; j++) chip.pips[j].classList.toggle('is-filled', j < level);
      }
      const flaring = now < chip.flareUntil;
      chip.el.classList.toggle('is-flaring', flaring);
      chip.el.classList.toggle('is-flaring-scale', flaring && !reduceMotion);
    }
    this.row.classList.toggle('is-tight', held > HUD_UI.chipWordsMax);
  }
}
