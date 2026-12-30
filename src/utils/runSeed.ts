export function runSeeds(now: () => number): () => number {
  // The counter gives runs started in the same millisecond distinct seeds.
  let counter = 0;
  return () => (now() + Math.imul(++counter, 0x9e3779b9)) >>> 0;
}
