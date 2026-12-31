const STORAGE_KEY = "opentradingview.watchlist.v1";
const DEFAULT_WATCHLIST = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT"];

export function loadWatchlist(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      saveWatchlist([...DEFAULT_WATCHLIST]);
      return [...DEFAULT_WATCHLIST];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [...DEFAULT_WATCHLIST];
    const symbols = parsed
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.toUpperCase())
      .filter((item, index, all) => all.indexOf(item) === index);
    return symbols.length ? symbols : [...DEFAULT_WATCHLIST];
  } catch {
    return [...DEFAULT_WATCHLIST];
  }
}

export function saveWatchlist(symbols: string[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(symbols));
}

export function addToWatchlist(symbols: string[], symbol: string): string[] {
  const next = symbol.toUpperCase();
  if (symbols.includes(next)) return symbols;
  const updated = [...symbols, next];
  saveWatchlist(updated);
  return updated;
}

export function removeFromWatchlist(symbols: string[], symbol: string): string[] {
  const updated = symbols.filter((item) => item !== symbol.toUpperCase());
  saveWatchlist(updated);
  return updated;
}
