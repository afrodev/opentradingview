import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseKlineCsv } from "../src/klines";
import type { Candle, Timeframe } from "../src/types";

const VISION = "https://data.binance.vision/data/spot";
const REST = "https://data-api.binance.vision/api/v3/klines";

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function monthStamp(date: Date): string {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`;
}

function dayStamp(date: Date): string {
  return `${monthStamp(date)}-${pad(date.getUTCDate())}`;
}

type FetchLike = typeof fetch;

async function downloadZipCsv(url: string, fetchImpl: FetchLike = fetch): Promise<string | null> {
  const response = await fetchImpl(url);
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`Binance Vision download failed (${response.status}) for ${url}`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  return unzipFirstCsv(bytes);
}

export function unzipFirstCsv(bytes: Buffer): string {
  const dir = mkdtempSync(join(tmpdir(), "otv-zip-"));
  const zipPath = join(dir, "bars.zip");
  try {
    writeFileSync(zipPath, bytes);
    return execFileSync("unzip", ["-p", zipPath], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function downloadVisionHistory(
  symbol: string,
  timeframe: Timeframe,
  months: number,
  fetchImpl: FetchLike = fetch,
): Promise<{ candles: Candle[]; files: number }> {
  const now = new Date();
  const candles: Candle[] = [];
  let files = 0;

  for (let offset = months; offset >= 1; offset -= 1) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
    const stamp = monthStamp(date);
    const url = `${VISION}/monthly/klines/${symbol}/${timeframe}/${symbol}-${timeframe}-${stamp}.zip`;
    const csv = await downloadZipCsv(url, fetchImpl);
    if (!csv) continue;
    candles.push(...parseKlineCsv(csv));
    files += 1;
  }

  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  for (let day = new Date(monthStart); day < now; day.setUTCDate(day.getUTCDate() + 1)) {
    const stamp = dayStamp(day);
    const url = `${VISION}/daily/klines/${symbol}/${timeframe}/${symbol}-${timeframe}-${stamp}.zip`;
    const csv = await downloadZipCsv(url, fetchImpl);
    if (!csv) continue;
    candles.push(...parseKlineCsv(csv));
    files += 1;
  }

  return { candles, files };
}

export async function fetchRecentKlines(
  symbol: string,
  timeframe: Timeframe,
  fetchImpl: FetchLike = fetch,
  limit = 1000,
): Promise<Candle[]> {
  const url = new URL(REST);
  url.searchParams.set("symbol", symbol);
  url.searchParams.set("interval", timeframe);
  url.searchParams.set("limit", String(limit));
  const response = await fetchImpl(url);
  if (!response.ok) {
    throw new Error(`Public kline update failed (${response.status}).`);
  }
  const rows = (await response.json()) as unknown[][];
  return rows.map((row) => ({
    time: Math.floor(Number(row[0]) / 1000),
    open: Number(row[1]),
    high: Number(row[2]),
    low: Number(row[3]),
    close: Number(row[4]),
    volume: Number(row[5]),
  }));
}

export async function fetchLastPrice(symbol: string, fetchImpl: FetchLike = fetch): Promise<number> {
  const url = new URL("https://data-api.binance.vision/api/v3/ticker/price");
  url.searchParams.set("symbol", symbol);
  const response = await fetchImpl(url);
  if (!response.ok) throw new Error(`Could not read a fill price for ${symbol}.`);
  const body = (await response.json()) as { price?: string };
  const price = Number(body.price);
  if (!Number.isFinite(price) || price <= 0) throw new Error(`No fill price for ${symbol}.`);
  return price;
}
