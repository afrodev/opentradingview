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

export async function fetchLocalBars(symbol: string, timeframe: Timeframe): Promise<Candle[]> {
  const url = `/api/bars?symbol=${encodeURIComponent(symbol)}&tf=${encodeURIComponent(timeframe)}`;
  const body = await readJson<{ candles: Candle[] }>(await fetch(url));
  return body.candles ?? [];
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

export async function runBacktest(symbol: string, timeframe: Timeframe): Promise<BacktestResult> {
  return readJson(
    await fetch("/api/backtest", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ symbol, timeframe }),
    }),
  );
}

export async function fetchConfig(): Promise<{ stocksReady: boolean; futuresReady: boolean }> {
  return readJson(await fetch("/api/config"));
}

export async function fetchStockSymbols(query = ""): Promise<SymbolInfo[]> {
  const body = await readJson<{ stocksReady: boolean; symbols: SymbolInfo[]; error?: string }>(
    await fetch(`/api/symbols?q=${encodeURIComponent(query)}`),
  );
  if (!body.stocksReady) return [];
  return body.symbols ?? [];
}
