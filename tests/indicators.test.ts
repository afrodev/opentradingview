import { describe, expect, it } from "vitest";
import { bollinger, ema, macd, rsi, sma } from "../src/indicators";
import type { Candle } from "../src/types";

function candlesFromCloses(closes: number[]): Candle[] {
  return closes.map((close, index) => ({
    time: 1_700_000_000 + index * 60,
    open: close,
    high: close,
    low: close,
    close,
    volume: 1,
  }));
}

describe("sma", () => {
  it("averages the last N closes", () => {
    const points = sma(candlesFromCloses([1, 2, 3, 4, 5]), 3);
    expect(points.map((point) => point.value)).toEqual([2, 3, 4]);
  });
});

describe("ema", () => {
  it("seeds with an SMA and then applies the smoothing factor", () => {
    const points = ema(candlesFromCloses([1, 2, 3, 4, 5]), 3);
    expect(points[0]?.value).toBe(2);
    expect(points[1]?.value).toBe(3);
    expect(points[2]?.value).toBe(4);
  });
});

describe("rsi", () => {
  it("returns values between 0 and 100", () => {
    const closes = [44, 44.5, 45, 44.2, 44.8, 45.1, 45.4, 45.2, 45.6, 45.8, 46, 45.7, 45.9, 46.2, 46.1, 46.4];
    const points = rsi(candlesFromCloses(closes), 14);
    expect(points.length).toBeGreaterThan(0);
    for (const point of points) {
      expect(point.value).toBeGreaterThanOrEqual(0);
      expect(point.value).toBeLessThanOrEqual(100);
    }
  });

  it("is 100 when every change is a gain", () => {
    const points = rsi(candlesFromCloses([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]), 14);
    expect(points[0]?.value).toBe(100);
  });
});

describe("macd", () => {
  it("keeps histogram equal to macd minus signal", () => {
    const closes = Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i / 3) * 4 + i * 0.1);
    const points = macd(candlesFromCloses(closes));
    expect(points.length).toBeGreaterThan(0);
    for (const point of points) {
      expect(point.histogram).toBeCloseTo(point.macd - point.signal, 10);
    }
  });
});

describe("bollinger", () => {
  it("collapses to the mean when price is constant", () => {
    const points = bollinger(
      candlesFromCloses(Array.from({ length: 25 }, () => 10)),
      20,
      2,
    );
    expect(points.length).toBeGreaterThan(0);
    for (const point of points) {
      expect(point.middle).toBe(10);
      expect(point.upper).toBe(10);
      expect(point.lower).toBe(10);
    }
  });
});
