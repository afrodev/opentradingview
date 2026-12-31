/** CME roots enabled in search, chart, and backtest. */
export const FUTURES_ROOTS = ["NQ", "ES", "YM", "RTY", "CL", "GC"] as const;

const FUTURES_ROOT_SET = new Set<string>(FUTURES_ROOTS);
const MONTH_CODE = "[FGHJKMNQUVXZ]";

/** Crypto pairs used by the Binance path, such as BTCUSDT. */
export function isCryptoSymbol(symbol: string): boolean {
  return /^[A-Z0-9]{2,20}$/.test(symbol) && /(USDT|USDC|BTC)$/.test(symbol) && symbol.length > 4;
}

/** Front-month alias (`NQ`) or a dated contract (`NQH7`, `ESU5`). */
export function isFuturesSymbol(symbol: string): boolean {
  if (FUTURES_ROOT_SET.has(symbol)) return true;
  const match = symbol.match(new RegExp(`^(${FUTURES_ROOTS.join("|")})${MONTH_CODE}\\d{1,2}$`));
  return Boolean(match);
}

export function futuresRoot(symbol: string): string | null {
  if (FUTURES_ROOT_SET.has(symbol)) return symbol;
  const match = symbol.match(new RegExp(`^(${FUTURES_ROOTS.join("|")})${MONTH_CODE}\\d{1,2}$`));
  return match?.[1] ?? null;
}

/** Spot FX pair such as EURUSD. Massive tickers use the `C:` prefix. */
export function isForexSymbol(symbol: string): boolean {
  return /^(C:)?[A-Z]{6}$/.test(symbol) && !isCryptoSymbol(symbol.replace(/^C:/, ""));
}

/** Index ticker such as I:SPX. */
export function isIndexSymbol(symbol: string): boolean {
  return /^I:[A-Z0-9.]{1,12}$/.test(symbol);
}

/** US stock or ETF ticker, including a class suffix such as BRK.B. */
export function isStockSymbol(symbol: string): boolean {
  return (
    /^[A-Z]{1,5}(\.[A-Z])?$/.test(symbol) &&
    !isCryptoSymbol(symbol) &&
    !isFuturesSymbol(symbol)
  );
}

export function isSafeSymbol(symbol: string): boolean {
  return (
    isCryptoSymbol(symbol) ||
    isStockSymbol(symbol) ||
    isFuturesSymbol(symbol) ||
    isForexSymbol(symbol) ||
    isIndexSymbol(symbol)
  );
}

export function classifySymbol(
  symbol: string,
): "crypto" | "stock" | "futures" | "forex" | "index" | "unknown" {
  if (isCryptoSymbol(symbol)) return "crypto";
  if (isFuturesSymbol(symbol)) return "futures";
  if (isForexSymbol(symbol)) return "forex";
  if (isIndexSymbol(symbol)) return "index";
  if (isStockSymbol(symbol)) return "stock";
  return "unknown";
}
