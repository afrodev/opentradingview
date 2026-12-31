import { describe, expect, it } from "vitest";
import { mapKlineEvent, mapKlineRow } from "../src/data/binance";
import { klineStreamUrl } from "../src/data/stream";
import { chartSearch, parseChartQuery } from "../src/url";

describe("mapKlineRow", () => {
  it("converts a Binance REST kline array into a candle", () => {
    const candle = mapKlineRow([
      1_700_000_000_000,
      "10.5",
      "12",
      "9.25",
      "11.75",
      "123.4",
    ]);
    expect(candle).toEqual({
      time: 1_700_000_000,
      open: 10.5,
      high: 12,
      low: 9.25,
      close: 11.75,
      volume: 123.4,
    });
  });
});

describe("mapKlineEvent", () => {
  it("converts a websocket kline payload into a candle", () => {
    const candle = mapKlineEvent({
      e: "kline",
      s: "BTCUSDT",
      k: {
        t: 1_700_000_060_000,
        o: "11.75",
        h: "12.1",
        l: "11.7",
        c: "12.0",
        v: "8.5",
      },
    });
    expect(candle).toEqual({
      time: 1_700_000_060,
      open: 11.75,
      high: 12.1,
      low: 11.7,
      close: 12,
      volume: 8.5,
    });
  });
});

describe("klineStreamUrl", () => {
  it("builds the public market-data websocket URL", () => {
    expect(klineStreamUrl("BTCUSDT", "1h")).toBe(
      "wss://data-stream.binance.vision/ws/btcusdt@kline_1h",
    );
  });
});

describe("chart query", () => {
  it("reads and writes shareable symbol and timeframe params", () => {
    expect(parseChartQuery("?symbol=eth/usdt&tf=4h")).toEqual({
      symbol: "ETHUSDT",
      timeframe: "4h",
    });
    expect(chartSearch("solusdt", "1d")).toBe("?symbol=SOLUSDT&tf=1d");
  });
});
