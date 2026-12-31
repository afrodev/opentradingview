/** Crypto pairs used by the Binance path, such as BTCUSDT. */
export function isCryptoSymbol(symbol: string): boolean {
  return /^[A-Z0-9]{2,20}$/.test(symbol) && /(USDT|USDC|BTC)$/.test(symbol) && symbol.length > 4;
}

/** CME product roots the app can chart as a rolled continuous series. */
export const FUTURES_ROOTS = [
  "NQ",
  "MNQ",
  "ES",
  "MES",
  "YM",
  "MYM",
  "RTY",
  "M2K",
  "CL",
  "MCL",
  "GC",
  "MGC",
  "SI",
  "HG",
  "ZN",
  "ZB",
  "ZF",
  "6E",
  "6J",
] as const;

const FUTURES_ROOT_SET = new Set<string>(FUTURES_ROOTS);

export function isFuturesSymbol(symbol: string): boolean {
  return FUTURES_ROOT_SET.has(symbol);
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
  return isCryptoSymbol(symbol) || isStockSymbol(symbol) || isFuturesSymbol(symbol);
}
