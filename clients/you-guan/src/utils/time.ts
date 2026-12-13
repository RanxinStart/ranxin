const YEAR_2000_MS = 946684800000;

export function normalizeTimestamp(ts: number): number {
  if (!ts || ts <= 0) return ts;
  if (ts < YEAR_2000_MS) {
    return ts * 1000;
  }
  return ts;
}