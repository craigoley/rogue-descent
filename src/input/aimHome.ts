import { TOUCH } from '../utils/constants';

export function aimHomeTop(viewHeight: number): number {
  return Math.max(Math.round(viewHeight * TOUCH.aimHomeY), viewHeight - TOUCH.aimHomeBottom);
}
