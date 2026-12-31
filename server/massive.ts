import { toUnixSeconds } from "../src/klines";
import type { Candle, Timeframe } from "../src/types";
import type { ServerSecrets } from "./env";

export const MASSIVE_BASE = "https://api.massive.com";

const STOCK_TIMESPAN: Record<Timeframe, { multiplier: number; timespan: string }> = {
  "1m": { multiplier: 1, timespan: "minute" },
  "5m": { multiplier: 5, timespan: "minute" },
  "15m": { multiplier: 15, timespan: "minute" },
  "1h": { multiplier: 1, timespan: "hour" },
  "4h": { multiplier: 4, timespan: "hour" },
  "1d": { multiplier: 1, timespan: "day" },
};

const FUTURES_RESOLUTION: Record<Timeframe, string> = {
  "1m": "1min",
  "5m": "5min",
  "15m": "15min",
  "1h": "1hour",
  "4h": "4hour",
  "1d": "1session",
};

type FetchLike = typeof fetch;

export interface MassiveAgg {
  t?: number;
  o?: number;
  h?: number;
  l?: number;
  c?: number;
  v?: number;
}

export interface MassiveAggsPage {
  status?: string;
  results?: MassiveAgg[] | null;
  next_url?: string | null;
  error?: string;
  message?: string;
}

export interface MassiveFuturesAgg {
  window_start?: number;
  open?: number;
  high?: number;
  low?: number;
  close?: number;
  volume?: number;
  ticker?: string;
}

export interface MassiveFuturesPage {
  status?: string;
  results?: MassiveFuturesAgg[] | null;
  next_url?: string | null;
  error?: string;
  message?: string;
}

export interface MassiveContract {
  ticker?: string;
  product_code?: string;
  active?: boolean;
  last_trade_date?: string;
  first_trade_date?: string;
  days_to_maturity?: number;
  type?: string | null;
}

export interface MassiveContractsPage {
  results?: MassiveContract[] | null;
  next_url?: string | null;
}

export function requireMassiveKey(secrets: ServerSecrets): void {
  if (!secrets.massiveKey) {
    throw new Error("MASSIVE_API_KEY is missing. Put MASSIVE_API_KEY in .env.local. Do not paste it into chat.");
  }
}

export function massiveAuthHeaders(secrets: ServerSecrets): Record<string, string> {
  return { Authorization: `Bearer ${secrets.massiveKey}` };
}

export function stockTimespan(timeframe: Timeframe): { multiplier: number; timespan: string } {
  return STOCK_TIMESPAN[timeframe];
}

export function futuresResolution(timeframe: Timeframe): string {
  return FUTURES_RESOLUTION[timeframe];
}

export function mapMassiveAgg(bar: MassiveAgg): Candle | null {
  if (bar.t === undefined || bar.o === undefined || bar.h === undefined || bar.l === undefined || bar.c === undefined) {
    return null;
  }
  const time = toUnixSeconds(Number(bar.t));
  const candle = {
    time,
    open: Number(bar.o),
    high: Number(bar.h),
    low: Number(bar.l),
    close: Number(bar.c),
    volume: Number(bar.v ?? 0),
  };
  if (!Number.isFinite(candle.time) || candle.close <= 0) return null;
  return candle;
}

export function mapFuturesAgg(bar: MassiveFuturesAgg): Candle | null {
  if (
    bar.window_start === undefined ||
    bar.open === undefined ||
    bar.high === undefined ||
    bar.low === undefined ||
    bar.close === undefined
  ) {
    return null;
  }
  const candle = {
    time: toUnixSeconds(Number(bar.window_start)),
    open: Number(bar.open),
    high: Number(bar.high),
    low: Number(bar.low),
    close: Number(bar.close),
    volume: Number(bar.volume ?? 0),
  };
  if (!Number.isFinite(candle.time) || candle.close <= 0) return null;
  return candle;
}

export function forexTicker(symbol: string): string {
  return symbol.startsWith("C:") ? symbol : `C:${symbol}`;
}

export function indexTicker(symbol: string): string {
  return symbol.startsWith("I:") ? symbol : `I:${symbol}`;
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function historyWindow(months: number, now = new Date()): { from: string; to: string } {
  const to = new Date(now);
  const from = new Date(now);
  from.setUTCMonth(from.getUTCMonth() - months);
  return { from: isoDate(from), to: isoDate(to) };
}

export function buildCustomBarsUrl(
  ticker: string,
  timeframe: Timeframe,
  from: string,
  to: string,
): string {
  const { multiplier, timespan } = stockTimespan(timeframe);
  const url = new URL(
    `${MASSIVE_BASE}/v2/aggs/ticker/${encodeURIComponent(ticker)}/range/${multiplier}/${timespan}/${from}/${to}`,
  );
  url.searchParams.set("adjusted", "true");
  url.searchParams.set("sort", "asc");
  url.searchParams.set("limit", "50000");
  return url.toString();
}

export function buildFuturesAggsUrl(
  ticker: string,
  timeframe: Timeframe,
  from: string,
  to: string,
): string {
  const url = new URL(`${MASSIVE_BASE}/futures/v1/aggs/${encodeURIComponent(ticker)}`);
  url.searchParams.set("resolution", futuresResolution(timeframe));
  url.searchParams.set("window_start.gte", from);
  url.searchParams.set("window_start.lte", to);
  url.searchParams.set("limit", "50000");
  url.searchParams.set("sort", "window_start.asc");
  return url.toString();
}

export function buildContractsUrl(productCode: string, date: string): string {
  const url = new URL(`${MASSIVE_BASE}/futures/v1/contracts`);
  url.searchParams.set("product_code", productCode);
  url.searchParams.set("active", "true");
  url.searchParams.set("date", date);
  url.searchParams.set("type", "single");
  url.searchParams.set("limit", "100");
  url.searchParams.set("sort", "last_trade_date.asc");
  return url.toString();
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function massiveGet(
  url: string,
  secrets: ServerSecrets,
  fetchImpl: FetchLike,
): Promise<Response> {
  requireMassiveKey(secrets);
  let lastStatus = 0;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetchImpl(url, { headers: massiveAuthHeaders(secrets) });
    lastStatus = response.status;
    if (response.status !== 429) return response;
    const retryAfter = Number(response.headers.get("retry-after"));
    const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 12_000;
    await sleep(waitMs);
  }
  throw new Error(`Massive rate limit hit (${lastStatus}). Wait a minute and retry.`);
}

async function readMassiveJson<T>(response: Response, label: string): Promise<T> {
  if (response.status === 401 || response.status === 403) {
    throw new Error(`Massive rejected the ${label} request (${response.status}). Check MASSIVE_API_KEY and the plan for this asset class.`);
  }
  if (!response.ok) {
    throw new Error(`Massive ${label} failed (${response.status}).`);
  }
  return (await response.json()) as T;
}

async function paginate<TPage extends { next_url?: string | null }>(
  firstUrl: string,
  secrets: ServerSecrets,
  fetchImpl: FetchLike,
  label: string,
  maxPages: number,
): Promise<TPage[]> {
  const pages: TPage[] = [];
  let url: string | null = firstUrl;
  for (let page = 0; page < maxPages && url; page += 1) {
    const response = await massiveGet(url, secrets, fetchImpl);
    const body = await readMassiveJson<TPage>(response, label);
    pages.push(body);
    url = body.next_url ?? null;
  }
  return pages;
}

export async function fetchCustomBars(
  secrets: ServerSecrets,
  ticker: string,
  timeframe: Timeframe,
  months: number,
  options: { now?: Date; fetchImpl?: FetchLike; maxPages?: number } = {},
): Promise<Candle[]> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const { from, to } = historyWindow(months, options.now ?? new Date());
  const pages = await paginate<MassiveAggsPage>(
    buildCustomBarsUrl(ticker, timeframe, from, to),
    secrets,
    fetchImpl,
    `bars for ${ticker}`,
    options.maxPages ?? 4,
  );
  const candles: Candle[] = [];
  for (const page of pages) {
    for (const bar of page.results ?? []) {
      const candle = mapMassiveAgg(bar);
      if (candle) candles.push(candle);
    }
  }
  return candles;
}

export async function fetchFuturesBars(
  secrets: ServerSecrets,
  ticker: string,
  timeframe: Timeframe,
  months: number,
  options: { now?: Date; fetchImpl?: FetchLike; maxPages?: number } = {},
): Promise<Candle[]> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const { from, to } = historyWindow(months, options.now ?? new Date());
  const pages = await paginate<MassiveFuturesPage>(
    buildFuturesAggsUrl(ticker, timeframe, from, to),
    secrets,
    fetchImpl,
    `futures bars for ${ticker}`,
    options.maxPages ?? 4,
  );
  const candles: Candle[] = [];
  for (const page of pages) {
    for (const bar of page.results ?? []) {
      const candle = mapFuturesAgg(bar);
      if (candle) candles.push(candle);
    }
  }
  return candles;
}

/** Pick the nearest active single contract. Continuous series are not available yet. */
export function pickFrontContract(contracts: MassiveContract[], today: string): MassiveContract | null {
  const active = contracts
    .filter((row) => row.ticker && row.active !== false)
    .filter((row) => !row.last_trade_date || row.last_trade_date >= today)
    .filter((row) => !row.type || row.type === "single")
    .sort((a, b) => String(a.last_trade_date ?? "").localeCompare(String(b.last_trade_date ?? "")));
  return active[0] ?? null;
}

export async function resolveFrontContract(
  secrets: ServerSecrets,
  productCode: string,
  options: { now?: Date; fetchImpl?: FetchLike } = {},
): Promise<string> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const today = isoDate(options.now ?? new Date());
  const pages = await paginate<MassiveContractsPage>(
    buildContractsUrl(productCode, today),
    secrets,
    fetchImpl,
    `contracts for ${productCode}`,
    3,
  );
  const contracts = pages.flatMap((page) => page.results ?? []);
  const front = pickFrontContract(contracts, today);
  if (!front?.ticker) {
    throw new Error(`Massive returned no active ${productCode} contract. Continuous futures are not available yet.`);
  }
  return front.ticker.toUpperCase();
}
