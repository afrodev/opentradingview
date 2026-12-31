import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { classifySymbol, futuresRoot } from "../src/symbols";
import type { Candle, Timeframe } from "../src/types";
import { fetchSipBars } from "./alpaca";
import type { ServerSecrets } from "./env";
import {
  fetchCustomBars,
  fetchFuturesBars,
  forexTicker,
  indexTicker,
  resolveFrontContract,
} from "./massive";
import type { BarStore } from "./store";
import { downloadVisionHistory, fetchRecentKlines } from "./vision";

export const MIN_BACKTEST_BARS = 60;
export const CHART_MIN_BARS = 60;

type FetchLike = typeof fetch;

export interface HistoryResult {
  symbol: string;
  timeframe: Timeframe;
  candles: Candle[];
  source: string;
  fetched: boolean;
  contract?: string;
}

export interface EnsureHistoryOptions {
  minBars?: number;
  months?: number;
  now?: Date;
  fetchImpl?: FetchLike;
  force?: boolean;
}

const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
  "1m": 60,
  "5m": 300,
  "15m": 900,
  "1h": 3600,
  "4h": 14400,
  "1d": 86400,
};

function contractMetaPath(store: BarStore, symbol: string): string {
  return join(dirname(store.pathFor(symbol, "1d")), "front.json");
}

function readFrontContract(store: BarStore, symbol: string): string | null {
  const file = contractMetaPath(store, symbol);
  if (!existsSync(file)) return null;
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as { ticker?: string };
    return parsed.ticker ? parsed.ticker.toUpperCase() : null;
  } catch {
    return null;
  }
}

function writeFrontContract(store: BarStore, symbol: string, ticker: string): void {
  const file = contractMetaPath(store, symbol);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ ticker, updatedAt: new Date().toISOString() }));
}

function lastBarAgeSeconds(candles: Candle[], now: Date): number {
  const last = candles[candles.length - 1];
  if (!last) return Number.POSITIVE_INFINITY;
  return now.getTime() / 1000 - last.time;
}

function isFreshEnough(candles: Candle[], timeframe: Timeframe, now: Date): boolean {
  const slack = Math.max(TIMEFRAME_SECONDS[timeframe] * 3, 6 * 3600);
  return lastBarAgeSeconds(candles, now) <= slack;
}

function monthsFor(timeframe: Timeframe, requested?: number): number {
  if (requested) return Math.min(Math.max(requested, 1), 24);
  return timeframe === "1d" ? 24 : 3;
}

async function ensureCrypto(
  store: BarStore,
  symbol: string,
  timeframe: Timeframe,
  minBars: number,
  months: number,
  fetchImpl: FetchLike,
): Promise<{ candles: Candle[]; source: string }> {
  const recent = await fetchRecentKlines(symbol, timeframe, fetchImpl);
  let candles = store.merge(symbol, timeframe, recent);
  if (candles.length >= minBars) return { candles, source: "binance-klines" };

  const vision = await downloadVisionHistory(symbol, timeframe, Math.min(months, 3), fetchImpl);
  candles = store.merge(symbol, timeframe, vision.candles);
  return { candles, source: "binance-vision" };
}

async function ensureStocks(
  store: BarStore,
  secrets: ServerSecrets,
  symbol: string,
  timeframe: Timeframe,
  months: number,
  now: Date,
  fetchImpl: FetchLike,
): Promise<{ candles: Candle[]; source: string }> {
  if (secrets.alpacaKeyId && secrets.alpacaSecret) {
    const incoming = await fetchSipBars(secrets, symbol, timeframe, months, { now, fetchImpl });
    if (!incoming.length) throw new Error(`Alpaca returned no SIP bars for ${symbol}.`);
    return { candles: store.merge(symbol, timeframe, incoming), source: "alpaca-sip" };
  }
  if (secrets.massiveKey) {
    const incoming = await fetchCustomBars(secrets, symbol, timeframe, months, { now, fetchImpl });
    if (!incoming.length) throw new Error(`Massive returned no stock bars for ${symbol}.`);
    return { candles: store.merge(symbol, timeframe, incoming), source: "massive-stocks" };
  }
  throw new Error(
    "Stock history needs Alpaca keys or MASSIVE_API_KEY in local .env.local. Do not paste keys into chat.",
  );
}

async function ensureFutures(
  store: BarStore,
  secrets: ServerSecrets,
  symbol: string,
  timeframe: Timeframe,
  months: number,
  now: Date,
  fetchImpl: FetchLike,
): Promise<{ candles: Candle[]; source: string; contract: string }> {
  if (!secrets.massiveKey) {
    throw new Error("NQ and CME futures need MASSIVE_API_KEY in local .env.local. Do not paste the key into chat.");
  }
  const root = futuresRoot(symbol);
  if (!root) throw new Error(`Unsupported futures symbol ${symbol}.`);
  const dated = symbol !== root;
  const contract = dated ? symbol : await resolveFrontContract(secrets, root, { now, fetchImpl });
  const previous = readFrontContract(store, root);
  const incoming = await fetchFuturesBars(secrets, contract, timeframe, months, { now, fetchImpl });
  if (!incoming.length) throw new Error(`Massive returned no bars for ${contract}.`);

  const rolled = Boolean(previous && previous !== contract);
  const candles = rolled || dated
    ? store.write(dated ? symbol : root, timeframe, incoming)
    : store.merge(root, timeframe, incoming);
  writeFrontContract(store, dated ? symbol : root, contract);
  return { candles, source: "massive-futures", contract };
}

async function ensureMassiveTicker(
  store: BarStore,
  secrets: ServerSecrets,
  symbol: string,
  ticker: string,
  timeframe: Timeframe,
  months: number,
  now: Date,
  fetchImpl: FetchLike,
  source: string,
): Promise<{ candles: Candle[]; source: string }> {
  if (!secrets.massiveKey) {
    throw new Error(`${symbol} needs MASSIVE_API_KEY in local .env.local. Do not paste the key into chat.`);
  }
  const incoming = await fetchCustomBars(secrets, ticker, timeframe, months, { now, fetchImpl });
  if (!incoming.length) throw new Error(`Massive returned no bars for ${ticker}.`);
  return { candles: store.merge(symbol, timeframe, incoming), source };
}

export async function ensureHistory(
  store: BarStore,
  secrets: ServerSecrets,
  symbol: string,
  timeframe: Timeframe,
  options: EnsureHistoryOptions = {},
): Promise<HistoryResult> {
  const minBars = options.minBars ?? CHART_MIN_BARS;
  const months = monthsFor(timeframe, options.months);
  const now = options.now ?? new Date();
  const fetchImpl = options.fetchImpl ?? fetch;
  const force = Boolean(options.force);
  const local = store.read(symbol, timeframe);
  const kind = classifySymbol(symbol);

  if (kind === "futures" && !secrets.massiveKey) {
    throw new Error("NQ and CME futures need MASSIVE_API_KEY in local .env.local. Do not paste the key into chat.");
  }

  const root = futuresRoot(symbol);
  const cacheHit = local.length >= minBars && !force;
  const cryptoNeedsRefresh = kind === "crypto" && cacheHit && !isFreshEnough(local, timeframe, now);
  if (cacheHit && kind !== "crypto") {
    return {
      symbol,
      timeframe,
      candles: local,
      source: "cache",
      fetched: false,
      contract: root ? readFrontContract(store, symbol === root ? root : symbol) ?? undefined : undefined,
    };
  }
  if (cacheHit && kind === "crypto" && !cryptoNeedsRefresh) {
    return { symbol, timeframe, candles: local, source: "cache", fetched: false };
  }

  if (kind === "crypto") {
    const result = await ensureCrypto(store, symbol, timeframe, minBars, months, fetchImpl);
    if (result.candles.length < minBars) {
      throw new Error(`Need at least ${minBars} bars for ${symbol} ${timeframe}. Crypto history comes from Binance public klines.`);
    }
    return { symbol, timeframe, candles: result.candles, source: result.source, fetched: true };
  }

  if (kind === "stock") {
    const result = await ensureStocks(store, secrets, symbol, timeframe, months, now, fetchImpl);
    if (result.candles.length < minBars) {
      throw new Error(`Need at least ${minBars} bars for ${symbol} ${timeframe}.`);
    }
    return { symbol, timeframe, candles: result.candles, source: result.source, fetched: true };
  }

  if (kind === "futures") {
    const result = await ensureFutures(store, secrets, symbol, timeframe, months, now, fetchImpl);
    if (result.candles.length < minBars) {
      throw new Error(`Need at least ${minBars} bars for ${result.contract} ${timeframe}.`);
    }
    return {
      symbol,
      timeframe,
      candles: result.candles,
      source: result.source,
      fetched: true,
      contract: result.contract,
    };
  }

  if (kind === "forex") {
    const result = await ensureMassiveTicker(
      store,
      secrets,
      symbol,
      forexTicker(symbol.replace(/^C:/, "")),
      timeframe,
      months,
      now,
      fetchImpl,
      "massive-forex",
    );
    if (result.candles.length < minBars) throw new Error(`Need at least ${minBars} bars for ${symbol} ${timeframe}.`);
    return { symbol, timeframe, candles: result.candles, source: result.source, fetched: true };
  }

  if (kind === "index") {
    const result = await ensureMassiveTicker(
      store,
      secrets,
      symbol,
      indexTicker(symbol),
      timeframe,
      months,
      now,
      fetchImpl,
      "massive-index",
    );
    if (result.candles.length < minBars) throw new Error(`Need at least ${minBars} bars for ${symbol} ${timeframe}.`);
    return { symbol, timeframe, candles: result.candles, source: result.source, fetched: true };
  }

  throw new Error(`Unsupported symbol ${symbol}.`);
}
