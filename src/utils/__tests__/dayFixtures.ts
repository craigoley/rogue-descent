/** Consecutive day keys from January 1, 2026, independent of the device time zone. */
export function consecutiveDayKeys(count: number): string[] {
  return Array.from({ length: count }, (_, offset) =>
    new Date(Date.UTC(2026, 0, 1 + offset)).toISOString().slice(0, 10),
  );
}
