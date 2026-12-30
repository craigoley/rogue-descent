import type { InputIntent } from '../game/Input';

export function simTime(dt: number, menuOpen: boolean): number {
  return menuOpen ? 0 : dt;
}

export function dropPresses(intent: InputIntent): void {
  intent.dash = false;
  intent.melee = false;
}
