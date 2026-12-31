import { describe, expect, it } from "vitest";
import { mergeCandles, parseKlineCsv, toUnixSeconds } from "../src/klines";

describe("toUnixSeconds", () => {
  it("accepts seconds, milliseconds, microseconds, and nanoseconds", () => {
    expect(toUnixSeconds(1_700_000_000)).toBe(1_700_000_000);
    expect(toUnixSeconds(1_700_000_000_000)).toBe(1_700_000_000);
    expect(toUnixSeconds(1_700_000_000_000_000)).toBe(1_700_000_000);
    expect(toUnixSeconds(1_700_000_000_000_000_000)).toBe(1_700_000_000);
  });
});

describe("parseKlineCsv", () => {
  it("reads a Binance Vision row and skips a header", () => {
    const csv = [
      "open_time,open,high,low,close,volume",
      "1704067200000,10,12,9,11,100",
      "1704070800000000,11,13,10,12,80",
    ].join("\n");
    expect(parseKlineCsv(csv)).toEqual([
      { time: 1_704_067_200, open: 10, high: 12, low: 9, close: 11, volume: 100 },
      { time: 1_704_070_800, open: 11, high: 13, low: 10, close: 12, volume: 80 },
    ]);
  });
});

describe("mergeCandles", () => {
  it("replaces the same timestamp and keeps chronological order", () => {
    const merged = mergeCandles(
      [{ time: 2, open: 1, high: 1, low: 1, close: 1, volume: 1 }],
      [
        { time: 1, open: 2, high: 2, low: 2, close: 2, volume: 2 },
        { time: 2, open: 3, high: 3, low: 3, close: 3, volume: 3 },
      ],
    );
    expect(merged.map((candle) => candle.close)).toEqual([2, 3]);
  });
});
