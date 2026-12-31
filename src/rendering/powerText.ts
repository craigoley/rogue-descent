// What each drop is called, what it does, and its colour. The one place for all
// three: the toast over the hero, the choice at a chest and the pickup banner.

import { currentPowerupLevel, type PickupKind } from '../game/Pickup';
import type { PlayerState } from '../game/Player';
import { PALETTE } from '../utils/constants';

/** Per-drop-kind presentation: VERB/system colour + glyph + toast label. The
 *  verb powerups borrow their verb colour (pierce = ranged blue, knockback =
 *  melee orange); the three DASH powerups share the dash magenta and differ by
 *  glyph; health keeps its own green. */
export const DROP_COLOR: Record<PickupKind, number> = {
  health: PALETTE.pickupHealth,
  melee: PALETTE.melee,
  ranged: PALETTE.projectile,
  pierce: PALETTE.projectile,
  knockback: PALETTE.melee,
  extraCharge: PALETTE.dash,
  fasterRecharge: PALETTE.dash,
  dashStrike: PALETTE.dash,
  lifesteal: PALETTE.lifesteal,
  burn: PALETTE.enemyBurning,
  chain: PALETTE.chainArc,
  crit: PALETTE.crit,
  freeze: PALETTE.enemyFrozen,
  fireRate: PALETTE.fireRate,
  maxHp: PALETTE.maxHp,
  damageReduction: PALETTE.armor,
  riposte: PALETTE.melee,
};

export const POWER_TEXT: Record<PickupKind, { name: string; what: string }> = {
  health: { name: '+HP', what: 'Restores health' },
  melee: { name: 'MELEE', what: 'Your sword hits harder' },
  ranged: { name: 'RANGED', what: 'One more bolt with every shot' },
  pierce: { name: 'PIERCE', what: 'Bolts fly on through enemies' },
  knockback: { name: 'KNOCKBACK', what: 'Your sword throws enemies back' },
  extraCharge: { name: 'EXTRA DASH', what: 'One more dash in reserve' },
  fasterRecharge: { name: 'FAST DASH', what: 'Dashes come back sooner' },
  dashStrike: { name: 'DASH STRIKE', what: 'Dashing through enemies wounds them' },
  lifesteal: { name: 'LIFESTEAL', what: 'Your hits heal you' },
  burn: { name: 'BURN', what: 'Your hits set enemies on fire' },
  chain: { name: 'CHAIN', what: 'Your hits jump to enemies nearby' },
  crit: { name: 'CRIT', what: 'Some of your hits do double damage' },
  freeze: { name: 'FREEZE', what: 'Your hits slow enemies down' },
  fireRate: { name: 'FIRE RATE', what: 'You shoot faster' },
  maxHp: { name: 'MAX HP', what: 'More health' },
  damageReduction: { name: 'ARMOR', what: 'Every blow hurts you less' },
  riposte: { name: 'RIPOSTE', what: 'Dash through a blow to strike back' },
};

export function heldPowers(player: PlayerState): { kind: PickupKind; level: number }[] {
  const powers = [];
  for (const kind of Object.keys(POWER_TEXT) as PickupKind[]) {
    if (kind === 'health') continue;
    const level = currentPowerupLevel(player, kind);
    if (level <= 0) continue;
    // Drop filtering treats an owned binary power as maxed. The summary shows it at tier I.
    powers.push({ kind, level: kind === 'fasterRecharge' || kind === 'dashStrike' || kind === 'riposte' ? 1 : level });
  }
  return powers;
}
