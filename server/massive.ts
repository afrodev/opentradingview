import type { Candle, Timeframe } from "../src/types";

export const MASSIVE_BASE = "https://api.massive.com";
export const FUTURES_DELAY_MS = 8 * 60 * 60 * 1000;
export const FUTURES_HISTORY_MS = 2 * 365 * 24 * 60 * 60 * 1000;
export const MASSIVE_MIN_INTERVAL_MS = 12_100;
export const ROLL_DAYS_BEFORE_LAST_TRADE = 8;

const RESOLUTION: Record<Timeframe, string> = {
  "1m": "1min",
  "5m": "5min",
  "15m": "15min",
  "1h": "1hour",
  "4h": "4hour",
  "1d": "1day",
};

export interface FuturesContract {
  ticker: string;
  lastTradeDate: string;
}

export interface MassiveBar {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  window_start: number;
  session_end_date?: string;
  ticker?: string;
}

export interface SessionCandle extends Candle {
  sessionDate: string;
}

type FetchLike = typeof fetch;

export function requireMassiveKey(key: string): void {
  if (!key) {
    throw new Error("Massive key is missing. Put MASSIVE_API_KEY in local .env.local. Do not paste it into chat.");
  }
}

/** Futures Basic is delayed 8 hours and only reaches back 2 years. */
export function futuresWindow(now = new Date()): { start: Date; end: Date } {
  const end = new Date(now.getTime() - FUTURES_DELAY_MS);
  const start = new Date(end.getTime() - FUTURES_HISTORY_MS);
  return { start, end };
}

export function massiveResolution(timeframe: Timeframe): string {
  return RESOLUTION[timeframe];
}

export function toNanoseconds(date: Date): string {
  return String(BigInt(date.getTime()) * 1_000_000n);
}

export function buildContractsUrl(product: string, date: string): string {
  const url = new URL(`${MASSIVE_BASE}/futures/v1/contracts`);
  url.searchParams.set("product_code", product);
  url.searchParams.set("date", date);
  url.searchParams.set("active", "true");
  url.searchParams.set("limit", "1000");
  url.searchParams.set("sort", "ticker.asc");
  return url.toString();
}

export function buildAggsUrl(
  ticker: string,
  timeframe: Timeframe,
  start: Date,
  end: Date,
): string {
  const url = new URL(`${MASSIVE_BASE}/futures/v1/aggs/${encodeURIComponent(ticker)}`);
  url.searchParams.set("resolution", massiveResolution(timeframe));
  url.searchParams.set("window_start.gte", toNanoseconds(start));
  url.searchParams.set("window_start.lt", toNanoseconds(end));
  url.searchParams.set("limit", "50000");
  url.searchParams.set("sort", "window_start.asc");
  return url.toString();
}

export function isSingleContractTicker(ticker: string, product: string): boolean {
  return new RegExp(`^${product}[FGHJKMNQUVXZ]\\d{1,2}$`).test(ticker);
}

export function windowStartToUnixSeconds(raw: number): number {
  if (!Number.isFinite(raw)) return NaN;
  if (raw >= 1e17) return Math.floor(raw / 1_000_000_000);
  if (raw >= 1e14) return Math.floor(raw / 1_000_000);
  if (raw >= 1e11) return Math.floor(raw / 1000);
  return Math.floor(raw);
}

function utcDate(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toISOString().slice(0, 10);
}

export function mapMassiveBar(bar: MassiveBar, fallbackSessionDate = ""): SessionCandle {
  const time = windowStartToUnixSeconds(Number(bar.window_start));
  return {
    time,
    open: Number(bar.open),
    high: Number(bar.high),
    low: Number(bar.low),
    close: Number(bar.close),
    volume: Number(bar.volume),
    sessionDate: bar.session_end_date || fallbackSessionDate || utcDate(time),
  };
}

export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function rollDate(contract: FuturesContract): string {
  return addDays(contract.lastTradeDate, -ROLL_DAYS_BEFORE_LAST_TRADE);
}

/** Contracts that can be the front month somewhere inside the delayed window. */
export function contractsForWindow(
  contracts: FuturesContract[],
  start: Date,
  end: Date,
): FuturesContract[] {
  const startDate = start.toISOString().slice(0, 10);
  const endDate = end.toISOString().slice(0, 10);
  return contracts.filter(
    (contract) => contract.lastTradeDate >= startDate && rollDate(contract) >= startDate && rollDate(contract) <= addDays(endDate, 120),
  );
}

function absoluteUrl(url: string): string {
  return new URL(url, MASSIVE_BASE).toString();
}

/**
 * Front contract is the nearest one whose last trade date is more than
 * 8 calendar days after the session date. If that contract has no bar,
 * the next later contract with a bar is used. Earlier prices are shifted
 * by the close gap at each roll so the joined series does not jump.
 */
export function buildContinuousSeries(
  contracts: FuturesContract[],
  barsByTicker: Map<string, SessionCandle[]>,
): Candle[] {
  const ordered = [...contracts].sort((a, b) => a.lastTradeDate.localeCompare(b.lastTradeDate));
  const sessions = new Set<string>();
  for (const candles of barsByTicker.values()) {
    for (const candle of candles) sessions.add(candle.sessionDate);
  }

  const picked: Array<SessionCandle & { ticker: string }> = [];
  for (const sessionDate of [...sessions].sort()) {
    const candidates = ordered.filter((contract) => sessionDate < rollDate(contract));
    for (const contract of candidates) {
      const bars = (barsByTicker.get(contract.ticker) ?? [])
        .filter((candle) => candle.sessionDate === sessionDate)
        .sort((a, b) => a.time - b.time);
      if (!bars.length) continue;
      for (const candle of bars) picked.push({ ...candle, ticker: contract.ticker });
      break;
    }
  }

  picked.sort((a, b) => a.time - b.time || a.ticker.localeCompare(b.ticker));

  let shift = 0;
  const adjusted: Candle[] = new Array(picked.length);
  for (let i = picked.length - 1; i >= 0; i -= 1) {
    const current = picked[i];
    const next = picked[i + 1];
    if (next && next.ticker !== current.ticker) {
      shift += next.close - current.close;
    }
    adjusted[i] = {
      time: current.time,
      open: current.open + shift,
      high: current.high + shift,
      low: current.low + shift,
      close: current.close + shift,
      volume: current.volume,
    };
  }
  return adjusted;
}

export class MassiveClient {
  private nextAllowed = 0;

  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: FetchLike = fetch,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    private readonly now: () => number = () => Date.now(),
  ) {}

  private async getJson(url: string): Promise<Record<string, unknown>> {
    requireMassiveKey(this.apiKey);
    const wait = this.nextAllowed - this.now();
    if (wait > 0) await this.sleep(wait);
    this.nextAllowed = this.now() + MASSIVE_MIN_INTERVAL_MS;

    const request = new URL(absoluteUrl(url));
    request.searchParams.set("apiKey", this.apiKey);
    const response = await this.fetchImpl(request);
    if (response.status === 429) {
      throw new Error("Massive rate limit hit. Futures Basic allows 5 requests per minute.");
    }
    if (response.status === 403) {
      throw new Error("Massive refused this futures request. Futures Basic data is delayed 8 hours and reaches back 2 years.");
    }
    if (!response.ok) {
      throw new Error(`Massive request failed (${response.status}).`);
    }
    return (await response.json()) as Record<string, unknown>;
  }

  async listContracts(product: string, start: Date, end: Date): Promise<FuturesContract[]> {
    const found = new Map<string, FuturesContract>();
    const dates = new Set<string>();
    const cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
    while (cursor <= end) {
      dates.add(cursor.toISOString().slice(0, 10));
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
    dates.add(end.toISOString().slice(0, 10));

    for (const date of [...dates].sort()) {
      let url: string | null = buildContractsUrl(product, date);
      while (url) {
        const body = await this.getJson(url);
        const rows = (body.results as Array<Record<string, unknown>> | undefined) ?? [];
        for (const row of rows) {
          const ticker = String(row.ticker || "").toUpperCase();
          const lastTradeDate = String(row.last_trade_date || "");
          if (!isSingleContractTicker(ticker, product) || !lastTradeDate) continue;
          found.set(ticker, { ticker, lastTradeDate });
        }
        url = typeof body.next_url === "string" ? body.next_url : null;
      }
    }
    return [...found.values()].sort((a, b) => a.lastTradeDate.localeCompare(b.lastTradeDate));
  }

  async fetchContractBars(
    ticker: string,
    timeframe: Timeframe,
    start: Date,
    end: Date,
  ): Promise<SessionCandle[]> {
    const candles: SessionCandle[] = [];
    let sessionDate = "";
    let url: string | null = buildAggsUrl(ticker, timeframe, start, end);
    while (url) {
      const body = await this.getJson(url);
      const rows = (body.results as MassiveBar[] | undefined) ?? [];
      for (const row of rows) {
        if (row.session_end_date) sessionDate = row.session_end_date;
        const candle = mapMassiveBar(row, sessionDate);
        if (Number.isFinite(candle.time) && candle.close > 0) candles.push(candle);
      }
      url = typeof body.next_url === "string" ? body.next_url : null;
    }
    return candles;
  }

  async downloadContinuous(
    product: string,
    timeframe: Timeframe,
    now = new Date(),
  ): Promise<{ candles: Candle[]; contracts: string[] }> {
    requireMassiveKey(this.apiKey);
    const { start, end } = futuresWindow(now);
    const listed = await this.listContracts(product, start, end);
    const contracts = contractsForWindow(listed, start, end);
    if (!contracts.length) throw new Error(`Massive returned no ${product} contracts.`);

    const barsByTicker = new Map<string, SessionCandle[]>();
    for (const contract of contracts) {
      const bars = await this.fetchContractBars(contract.ticker, timeframe, start, end);
      if (bars.length) barsByTicker.set(contract.ticker, bars);
    }
    const candles = buildContinuousSeries(contracts, barsByTicker);
    if (!candles.length) throw new Error(`Massive returned no ${product} bars inside the delayed 2-year window.`);
    return { candles, contracts: [...barsByTicker.keys()] };
  }
}
