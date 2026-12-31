import type { Candle, SymbolInfo, Timeframe } from "../src/types";
import type { ServerSecrets } from "./env";

export const ALPACA_DATA_BASE = "https://data.alpaca.markets/v2";
export const SIP_DELAY_MS = 15 * 60 * 1000;

const TIMEFRAME: Record<Timeframe, string> = {
  "1m": "1Min",
  "5m": "5Min",
  "15m": "15Min",
  "1h": "1Hour",
  "4h": "4Hour",
  "1d": "1Day",
};

export interface AlpacaBar {
  t: string;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export interface BarsPage {
  bars?: AlpacaBar[] | null;
  next_page_token?: string | null;
}

type FetchLike = typeof fetch;

/** Basic-plan SIP history must end at least 15 minutes before now. */
export function sipHistoryEnd(now = new Date()): Date {
  return new Date(now.getTime() - SIP_DELAY_MS);
}

export function alpacaTimeframe(timeframe: Timeframe): string {
  return TIMEFRAME[timeframe];
}

export function buildSipBarsUrl(
  symbol: string,
  timeframe: Timeframe,
  start: Date,
  end: Date,
  pageToken?: string | null,
): string {
  const url = new URL(`${ALPACA_DATA_BASE}/stocks/${encodeURIComponent(symbol)}/bars`);
  url.searchParams.set("timeframe", alpacaTimeframe(timeframe));
  url.searchParams.set("start", start.toISOString());
  url.searchParams.set("end", end.toISOString());
  url.searchParams.set("feed", "sip");
  url.searchParams.set("adjustment", "split");
  url.searchParams.set("limit", "10000");
  url.searchParams.set("sort", "asc");
  if (pageToken) url.searchParams.set("page_token", pageToken);
  return url.toString();
}

export function mapAlpacaBar(bar: AlpacaBar): Candle {
  const time = Math.floor(Date.parse(bar.t) / 1000);
  return {
    time,
    open: Number(bar.o),
    high: Number(bar.h),
    low: Number(bar.l),
    close: Number(bar.c),
    volume: Number(bar.v),
  };
}

function authHeaders(secrets: ServerSecrets): Record<string, string> {
  return {
    "APCA-API-KEY-ID": secrets.alpacaKeyId,
    "APCA-API-SECRET-KEY": secrets.alpacaSecret,
  };
}

export function requireAlpacaKeys(secrets: ServerSecrets): void {
  if (!secrets.alpacaKeyId || !secrets.alpacaSecret) {
    throw new Error("Alpaca keys are missing. Put them in local .env.local. Do not paste them into chat.");
  }
}

export async function fetchSipBars(
  secrets: ServerSecrets,
  symbol: string,
  timeframe: Timeframe,
  months: number,
  options: { now?: Date; fetchImpl?: FetchLike } = {},
): Promise<Candle[]> {
  requireAlpacaKeys(secrets);
  const fetchImpl = options.fetchImpl ?? fetch;
  const end = sipHistoryEnd(options.now ?? new Date());
  const start = new Date(end);
  start.setUTCMonth(start.getUTCMonth() - months);

  const candles: Candle[] = [];
  let pageToken: string | null = null;
  for (let page = 0; page < 20; page += 1) {
    const url = buildSipBarsUrl(symbol, timeframe, start, end, pageToken);
    if (url.includes("feed=iex")) {
      throw new Error("Refusing IEX bars. Stock history must use SIP.");
    }
    const response = await fetchImpl(url, { headers: authHeaders(secrets) });
    if (!response.ok) {
      throw new Error(`Alpaca SIP bars failed (${response.status}).`);
    }
    const body = (await response.json()) as BarsPage;
    for (const bar of body.bars ?? []) {
      const candle = mapAlpacaBar(bar);
      if (Number.isFinite(candle.time) && candle.close > 0) candles.push(candle);
    }
    pageToken = body.next_page_token ?? null;
    if (!pageToken) break;
  }
  return candles;
}

interface AlpacaAsset {
  symbol?: string;
  name?: string;
  status?: string;
  tradable?: boolean;
  class?: string;
}

export async function fetchStockAssets(
  secrets: ServerSecrets,
  fetchImpl: FetchLike = fetch,
): Promise<SymbolInfo[]> {
  requireAlpacaKeys(secrets);
  const hosts = ["https://paper-api.alpaca.markets", "https://api.alpaca.markets"];
  let lastStatus = 0;
  for (const host of hosts) {
    const response = await fetchImpl(`${host}/v2/assets?status=active&asset_class=us_equity`, {
      headers: authHeaders(secrets),
    });
    lastStatus = response.status;
    if (!response.ok) continue;
    const rows = (await response.json()) as AlpacaAsset[];
    return rows
      .filter((row) => row.symbol && row.status === "active")
      .map((row) => ({
        symbol: String(row.symbol).toUpperCase(),
        base: String(row.symbol).toUpperCase(),
        quote: "USD",
      }))
      .sort((a, b) => a.symbol.localeCompare(b.symbol));
  }
  throw new Error(`Alpaca asset list failed (${lastStatus || "no response"}).`);
}

export function searchStockAssets(assets: SymbolInfo[], query: string, limit = 20): SymbolInfo[] {
  const q = query.trim().toUpperCase();
  if (!q) return assets.filter((item) => ["AAPL", "MSFT", "SPY", "QQQ", "NVDA"].includes(item.symbol));
  const starts = assets.filter((item) => item.symbol.startsWith(q));
  const contains = assets.filter((item) => !item.symbol.startsWith(q) && item.symbol.includes(q));
  return [...starts, ...contains].slice(0, limit);
}
