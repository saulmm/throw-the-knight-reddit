/** Today's UTC date as YYYY-MM-DD, the key of the daily field. */
export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}
