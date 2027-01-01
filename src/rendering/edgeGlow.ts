import { playerMaxHealth, type PlayerState } from '../game/Player';
import { PLAYER_COMBAT, VIGNETTE } from '../utils/constants';
import { clamp } from '../utils/math';

export function edgeGlow(player: PlayerState, reduceMotion: boolean): number {
  const healthShare = player.health / playerMaxHealth(player);
  const lowHealth = clamp((VIGNETTE.lowFrom - healthShare) / (VIGNETTE.lowFrom - VIGNETTE.lowFull), 0, 1);
  const glow = lowHealth * VIGNETTE.lowOpacity;

  const flashPeak = reduceMotion ? VIGNETTE.reducedOpacity : VIGNETTE.peakOpacity;
  const flash = player.hitFlashTimer > 0 ? (player.hitFlashTimer / PLAYER_COMBAT.hitFlash) * flashPeak : 0;
  return Math.min(1, glow + flash);
}
