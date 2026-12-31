import type { Candle } from "./types";

/** Spot Vision files switched to microseconds in 2025. REST still uses milliseconds. Massive futures use nanoseconds. */
export function toUnixSeconds(raw: number): number {
  if (!Number.isFinite(raw)) return NaN;
  if (raw >= 1e18) return Math.floor(raw / 1_000_000_000);
  if (raw >= 1e15) return Math.floor(raw / 1_000_000);
  if (raw >= 1e12) return Math.floor(raw / 1000);
  return Math.floor(raw);
}

export function parseKlineCsv(text: string): Candle[] {
  const candles: Candle[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const cols = trimmed.split(",").map((col) => col.trim());
    if (cols.length < 6) continue;
    if (/[a-zA-Z]/.test(cols[0]) && Number.isNaN(Number(cols[0]))) continue;

    const time = toUnixSeconds(Number(cols[0]));
    const open = Number(cols[1]);
    const high = Number(cols[2]);
    const low = Number(cols[3]);
    const close = Number(cols[4]);
    const volume = Number(cols[5]);
    if (![time, open, high, low, close, volume].every(Number.isFinite)) continue;
    candles.push({ time, open, high, low, close, volume });
  }
  return candles;
}

export function mergeCandles(existing: Candle[], incoming: Candle[]): Candle[] {
  const byTime = new Map<number, Candle>();
  for (const candle of existing) byTime.set(candle.time, candle);
  for (const candle of incoming) byTime.set(candle.time, candle);
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

export { isSafeSymbol } from "./symbols";
