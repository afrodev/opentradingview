import { mkdirSync, readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { mergeCandles } from "../src/klines";
import type { Candle, Timeframe } from "../src/types";
import { TIMEFRAMES } from "../src/types";

export class BarStore {
  constructor(private readonly root: string) {
    mkdirSync(this.root, { recursive: true });
  }

  pathFor(symbol: string, timeframe: Timeframe): string {
    return join(this.root, "bars", symbol, `${timeframe}.json`);
  }

  read(symbol: string, timeframe: Timeframe): Candle[] {
    const file = this.pathFor(symbol, timeframe);
    if (!existsSync(file)) return [];
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Candle[];
    return Array.isArray(parsed) ? parsed : [];
  }

  write(symbol: string, timeframe: Timeframe, candles: Candle[]): Candle[] {
    const merged = mergeCandles([], candles);
    const file = this.pathFor(symbol, timeframe);
    mkdirSync(join(this.root, "bars", symbol), { recursive: true });
    writeFileSync(file, JSON.stringify(merged));
    return merged;
  }

  merge(symbol: string, timeframe: Timeframe, candles: Candle[]): Candle[] {
    return this.write(symbol, timeframe, mergeCandles(this.read(symbol, timeframe), candles));
  }

  list(): Array<{ symbol: string; timeframe: Timeframe; bars: number; from: number; to: number }> {
    const barsRoot = join(this.root, "bars");
    if (!existsSync(barsRoot)) return [];
    const rows: Array<{ symbol: string; timeframe: Timeframe; bars: number; from: number; to: number }> = [];
    for (const symbol of readdirSync(barsRoot)) {
      for (const timeframe of TIMEFRAMES) {
        const candles = this.read(symbol, timeframe);
        if (!candles.length) continue;
        rows.push({
          symbol,
          timeframe,
          bars: candles.length,
          from: candles[0].time,
          to: candles[candles.length - 1].time,
        });
      }
    }
    return rows.sort((a, b) => a.symbol.localeCompare(b.symbol) || a.timeframe.localeCompare(b.timeframe));
  }
}
