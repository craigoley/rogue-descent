import { expect, it } from 'vitest';
import { NO_HEAT } from '../../game/Heat';
import { goOnNote } from '../GoOnCard';

it('ROGUEDESCENT-T58 the card names the floor to go on from', () => {
  const config = { unlocked: [], runStart: null, heat: NO_HEAT };
  expect(goOnNote({ depth: 4, config })).toBe('Floor 4');
  expect(goOnNote({ depth: 4, config: { ...config, day: '2027-01-02' } })).toBe('Dungeon of the day, floor 4');
});
