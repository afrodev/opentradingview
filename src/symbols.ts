/** Crypto pairs used by the Binance path, such as BTCUSDT. */
export function isCryptoSymbol(symbol: string): boolean {
  return /^[A-Z0-9]{2,20}$/.test(symbol) && /(USDT|USDC|BTC)$/.test(symbol) && symbol.length > 4;
}

/** US stock or ETF ticker, including a class suffix such as BRK.B. */
export function isStockSymbol(symbol: string): boolean {
  return /^[A-Z]{1,5}(\.[A-Z])?$/.test(symbol) && !isCryptoSymbol(symbol);
}

export function isSafeSymbol(symbol: string): boolean {
  return isCryptoSymbol(symbol) || isStockSymbol(symbol);
}
