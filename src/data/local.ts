import type { Candle, SymbolInfo, Timeframe } from "../types";
import type { PaperAccount } from "../paper";
import type { BacktestResult } from "../backtest";

async function readJson<T>(response: Response): Promise<T> {
  const body = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(body.error || `Local server request failed (${response.status}).`);
  }
  return body;
}

export interface LocalBarsResponse {
  candles: Candle[];
  source?: string;
  fetched?: boolean;
  contract?: string | null;
}

export async function fetchLocalBars(symbol: string, timeframe: Timeframe): Promise<LocalBarsResponse> {
  const url = `/api/bars?symbol=${encodeURIComponent(symbol)}&tf=${encodeURIComponent(timeframe)}`;
  const body = await readJson<LocalBarsResponse>(await fetch(url));
  return {
    candles: body.candles ?? [],
    source: body.source,
    fetched: body.fetched,
    contract: body.contract ?? null,
  };
}

export async function downloadHistory(
  symbol: string,
  timeframe: Timeframe,
  months = 3,
): Promise<{ bars: number; files: number }> {
  return readJson(
    await fetch("/api/download", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ symbol, timeframe, months }),
    }),
  );
}

export async function updateHistory(symbol: string, timeframe: Timeframe): Promise<{ bars: number }> {
  return readJson(
    await fetch("/api/update", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ symbol, timeframe }),
    }),
  );
}

export async function importHistory(
  symbol: string,
  timeframe: Timeframe,
  file: File,
): Promise<{ bars: number; imported: number }> {
  const url = `/api/import?symbol=${encodeURIComponent(symbol)}&tf=${encodeURIComponent(timeframe)}&name=${encodeURIComponent(file.name)}`;
  return readJson(
    await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: file,
    }),
  );
}

export async function fetchPaper(): Promise<PaperAccount> {
  return readJson(await fetch("/api/paper"));
}

export async function placePaperOrder(
  symbol: string,
  side: "buy" | "sell",
  qty: number,
): Promise<PaperAccount> {
  return readJson(
    await fetch("/api/paper/order", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ symbol, side, qty }),
    }),
  );
}

export async function runBacktest(
  symbol: string,
  timeframe: Timeframe,
): Promise<BacktestResult & { source?: string; contract?: string | null }> {
  return readJson(
    await fetch("/api/backtest", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ symbol, timeframe }),
    }),
  );
}

export interface AppConfig {
  stocksReady: boolean;
  futuresReady: boolean;
  alpacaReady?: boolean;
  massiveReady?: boolean;
  stockSource?: string | null;
  stocks?: string;
  futures?: string;
}

export async function fetchConfig(): Promise<AppConfig> {
  return readJson(await fetch("/api/config"));
}

export async function fetchStockSymbols(query = ""): Promise<SymbolInfo[]> {
  const body = await readJson<{ stocksReady: boolean; symbols: SymbolInfo[]; error?: string }>(
    await fetch(`/api/symbols?q=${encodeURIComponent(query)}`),
  );
  if (!body.stocksReady) return [];
  return body.symbols ?? [];
}

export async function fetchFuturesSymbols(): Promise<SymbolInfo[]> {
  const body = await readJson<{ futuresReady: boolean; symbols: SymbolInfo[] }>(await fetch("/api/futures"));
  if (!body.futuresReady) return [];
  return body.symbols ?? [];
}
