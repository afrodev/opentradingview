import type { Candle, SymbolInfo, Ticker24h, Timeframe } from "../types";

/** Public market-data host. No API key. CORS allows any origin. */
export const BINANCE_DATA_BASE = "https://data-api.binance.vision/api/v3";

const INTERVAL: Record<Timeframe, string> = {
  "1m": "1m",
  "5m": "5m",
  "15m": "15m",
  "1h": "1h",
  "4h": "4h",
  "1d": "1d",
};

export class MarketDataError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "MarketDataError";
    this.status = status;
  }
}

async function getJson<T>(path: string, params: Record<string, string>): Promise<T> {
  const url = new URL(`${BINANCE_DATA_BASE}${path}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  let response: Response;
  try {
    response = await fetch(url);
  } catch {
    throw new MarketDataError(
      "Could not reach Binance market data. Check your network, or whether this host is blocked in your region.",
    );
  }

  if (!response.ok) {
    let detail = `${response.status} ${response.statusText}`;
    try {
      const body = (await response.json()) as { msg?: string };
      if (body.msg) detail = body.msg;
    } catch {
      // Keep the HTTP status text.
    }
    throw new MarketDataError(`Market data request failed: ${detail}`, response.status);
  }

  return (await response.json()) as T;
}

function num(value: string | number): number {
  return typeof value === "number" ? value : Number(value);
}

export function mapKlineRow(row: unknown[]): Candle {
  if (!Array.isArray(row) || row.length < 6) {
    throw new MarketDataError("Unexpected kline row from Binance.");
  }
  return {
    time: Math.floor(num(row[0] as number) / 1000),
    open: num(row[1] as string),
    high: num(row[2] as string),
    low: num(row[3] as string),
    close: num(row[4] as string),
    volume: num(row[5] as string),
  };
}

export interface BinanceKlineEvent {
  e?: string;
  s?: string;
  k?: {
    t: number;
    o: string;
    h: string;
    l: string;
    c: string;
    v: string;
    i?: string;
    x?: boolean;
  };
}

export function mapKlineEvent(event: BinanceKlineEvent): Candle | null {
  const kline = event.k;
  if (!kline) return null;
  return {
    time: Math.floor(kline.t / 1000),
    open: num(kline.o),
    high: num(kline.h),
    low: num(kline.l),
    close: num(kline.c),
    volume: num(kline.v),
  };
}

export function intervalFor(timeframe: Timeframe): string {
  return INTERVAL[timeframe];
}

export async function fetchKlines(
  symbol: string,
  timeframe: Timeframe,
  limit = 500,
): Promise<Candle[]> {
  const rows = await getJson<unknown[][]>("/klines", {
    symbol,
    interval: INTERVAL[timeframe],
    limit: String(limit),
  });

  return rows.map(mapKlineRow);
}

interface ExchangeInfoResponse {
  symbols: Array<{
    symbol: string;
    status: string;
    baseAsset: string;
    quoteAsset: string;
    isSpotTradingAllowed?: boolean;
  }>;
}

let symbolCache: SymbolInfo[] | null = null;

export async function fetchSpotSymbols(): Promise<SymbolInfo[]> {
  if (symbolCache) return symbolCache;

  const info = await getJson<ExchangeInfoResponse>("/exchangeInfo", {});
  symbolCache = info.symbols
    .filter(
      (item) =>
        item.status === "TRADING" &&
        item.isSpotTradingAllowed !== false &&
        (item.quoteAsset === "USDT" || item.quoteAsset === "USDC" || item.quoteAsset === "BTC"),
    )
    .map((item) => ({
      symbol: item.symbol,
      base: item.baseAsset,
      quote: item.quoteAsset,
    }))
    .sort((a, b) => a.symbol.localeCompare(b.symbol));

  return symbolCache;
}

export function searchSymbols(symbols: SymbolInfo[], query: string, limit = 40): SymbolInfo[] {
  const q = query.trim().toUpperCase().replace("/", "");
  if (!q) {
    const preferred = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "DOGEUSDT"];
    const picked = preferred
      .map((symbol) => symbols.find((item) => item.symbol === symbol))
      .filter((item): item is SymbolInfo => Boolean(item));
    return picked.length ? picked : symbols.slice(0, limit);
  }

  const starts: SymbolInfo[] = [];
  const contains: SymbolInfo[] = [];
  for (const item of symbols) {
    if (item.symbol.startsWith(q) || item.base.startsWith(q)) {
      starts.push(item);
    } else if (item.symbol.includes(q) || item.base.includes(q)) {
      contains.push(item);
    }
    if (starts.length >= limit) break;
  }
  return [...starts, ...contains].slice(0, limit);
}

interface TickerResponse {
  symbol: string;
  lastPrice: string;
  priceChangePercent: string;
  highPrice: string;
  lowPrice: string;
  volume: string;
  quoteVolume: string;
}

export async function fetchTicker24h(symbol: string): Promise<Ticker24h> {
  const row = await getJson<TickerResponse>("/ticker/24hr", { symbol });
  return {
    symbol: row.symbol,
    lastPrice: num(row.lastPrice),
    priceChangePercent: num(row.priceChangePercent),
    highPrice: num(row.highPrice),
    lowPrice: num(row.lowPrice),
    volume: num(row.volume),
    quoteVolume: num(row.quoteVolume),
  };
}

export async function fetchTickers24h(symbols: string[]): Promise<Ticker24h[]> {
  if (symbols.length === 0) return [];
  const unique = [...new Set(symbols)];
  const rows = await getJson<TickerResponse[]>("/ticker/24hr", {
    symbols: JSON.stringify(unique),
  });
  return rows.map((row) => ({
    symbol: row.symbol,
    lastPrice: num(row.lastPrice),
    priceChangePercent: num(row.priceChangePercent),
    highPrice: num(row.highPrice),
    lowPrice: num(row.lowPrice),
    volume: num(row.volume),
    quoteVolume: num(row.quoteVolume),
  }));
}
