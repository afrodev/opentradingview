import { describe, expect, it } from "vitest";
import { runSmaCrossBacktest } from "../src/backtest";
import type { Candle } from "../src/types";

function series(closes: number[]): Candle[] {
  return closes.map((close, index) => ({
    time: 1_700_000_000 + index * 3600,
    open: close,
    high: close,
    low: close,
    close,
    volume: 1,
  }));
}

describe("runSmaCrossBacktest", () => {
  it("buys and sells after SMA crosses, filling on the next open", () => {
    const closes = [
      ...Array.from({ length: 60 }, () => 100),
      ...Array.from({ length: 40 }, (_, i) => 100 + i * 2),
      ...Array.from({ length: 40 }, (_, i) => 180 - i * 2),
    ];
    const result = runSmaCrossBacktest(series(closes), { fast: 5, slow: 15, cash: 1000 });
    expect(result.trades.length).toBeGreaterThanOrEqual(2);
    expect(result.trades[0]?.side).toBe("buy");
    expect(result.trades.some((trade) => trade.side === "sell")).toBe(true);
    expect(result.equity).toHaveLength(closes.length);
    expect(result.endEquity).toBeGreaterThan(0);
  });
});
