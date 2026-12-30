import { FLOOR_THEMES, type FloorTheme } from '../utils/constants';

/** The theme of a depth: the deepest one that has begun. */
export function themeForDepth(depth: number): FloorTheme {
  let theme = FLOOR_THEMES[0];
  for (const t of FLOOR_THEMES) if (depth >= t.fromDepth) theme = t;
  return theme;
}
