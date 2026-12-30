import { expect, test } from 'vitest';
import { runSeeds } from '../runSeed';

test('ROGUEDESCENT-T9 two visits start with different seeds', () => {
  const firstVisit = runSeeds(() => 1_800_000_000_000);
  const secondVisit = runSeeds(() => 1_800_000_001_000);

  expect(firstVisit()).not.toBe(secondVisit());
});

test('ROGUEDESCENT-T9 two restarts in the same millisecond still differ', () => {
  const freshRunSeed = runSeeds(() => 1_800_000_000_000);
  freshRunSeed(); // Initial run consumes the first seed.
  const firstRestart = freshRunSeed();

  expect(freshRunSeed()).not.toBe(firstRestart);
});
