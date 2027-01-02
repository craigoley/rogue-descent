import type { BossGimmick } from '../game/Boss';
import type { HitSource } from '../game/Combat';
import { HUD_UI } from '../utils/constants';

export const BOSS_NAME: Record<BossGimmick, string> = {
  positioning: 'THE GATEKEEPER',
  adds: 'THE BONE CALLER',
  knockback: 'THE HEADSMAN',
  final: 'THE LAST KING',
};

export function bossTip(
  gimmick: BossGimmick,
  depth: number,
  hurt: boolean,
  knockbackLevel: number,
  stopped: boolean,
): string {
  const canTeachInterrupt = (gimmick === 'knockback' || gimmick === 'final') && knockbackLevel > 0 && !stopped;
  if (depth <= HUD_UI.bossTipDepth && (!hurt || !canTeachInterrupt)) {
    return 'Only its glowing side can be hurt';
  }
  return canTeachInterrupt ? 'Your sword can stop its long swing' : '';
}

export function deathText(by: HitSource | null, boss: BossGimmick | null): { what: string; tip: string } | null {
  switch (by) {
    case 'chaser':
    case 'armored':
      return {
        what: by === 'chaser' ? 'Killed by a ghoul' : 'Killed by a knight',
        tip: 'It glows before it strikes. Step back or dash.',
      };
    case 'mimic':
      return { what: 'Killed by a mimic', tip: 'Some chests bite. Open them with health to spare.' };
    case 'ranged':
      return { what: "Killed by a cultist's bolt", tip: 'Its bolts are slow. Step aside.' };
    case 'swarmer':
      return { what: 'Killed by a swarm of beetles', tip: 'They are weak. Shoot before they reach you.' };
    case 'bruiser':
      return { what: "Killed by an ogre's leap", tip: 'It leaps straight ahead. Dash to its side.' };
    case 'burst':
      return { what: 'Killed by a bursting enemy', tip: 'It lights up first. Finish it or get away.' };
    case 'bossadd':
      return { what: 'Killed by a burning skull', tip: 'It breaks easily. Shoot it as it comes.' };
    case 'slam':
      return {
        what: `Killed by the slam of ${boss ? BOSS_NAME[boss] : 'the boss'}`,
        tip: 'It winds up first. Get well away, or dash.',
      };
    case 'cleave':
      return {
        what: `Killed by the cleave of ${boss ? BOSS_NAME[boss] : 'the boss'}`,
        tip: 'A long wind-up and a wide swing. Dash as it lands.',
      };
    case null:
      return null;
  }
}
