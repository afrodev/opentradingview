import type { Candle } from "./types";

export interface LinePoint {
  time: number;
  value: number;
}

export function sma(candles: Candle[], period: number): LinePoint[] {
  if (period <= 0 || candles.length < period) return [];
  const out: LinePoint[] = [];
  let sum = 0;
  for (let i = 0; i < candles.length; i += 1) {
    sum += candles[i].close;
    if (i >= period) sum -= candles[i - period].close;
    if (i >= period - 1) {
      out.push({ time: candles[i].time, value: sum / period });
    }
  }
  return out;
}

export function ema(candles: Candle[], period: number): LinePoint[] {
  if (period <= 0 || candles.length < period) return [];
  const k = 2 / (period + 1);
  let prev = 0;
  for (let i = 0; i < period; i += 1) prev += candles[i].close;
  prev /= period;

  const out: LinePoint[] = [{ time: candles[period - 1].time, value: prev }];
  for (let i = period; i < candles.length; i += 1) {
    prev = candles[i].close * k + prev * (1 - k);
    out.push({ time: candles[i].time, value: prev });
  }
  return out;
}

export interface MacdPoint {
  time: number;
  macd: number;
  signal: number;
  histogram: number;
}

export interface BandPoint {
  time: number;
  middle: number;
  upper: number;
  lower: number;
}

function emaFromPoints(points: LinePoint[], period: number): LinePoint[] {
  if (period <= 0 || points.length < period) return [];
  const k = 2 / (period + 1);
  let prev = 0;
  for (let i = 0; i < period; i += 1) prev += points[i].value;
  prev /= period;
  const out: LinePoint[] = [{ time: points[period - 1].time, value: prev }];
  for (let i = period; i < points.length; i += 1) {
    prev = points[i].value * k + prev * (1 - k);
    out.push({ time: points[i].time, value: prev });
  }
  return out;
}

/** MACD 12/26/9. */
export function macd(
  candles: Candle[],
  fast = 12,
  slow = 26,
  signalPeriod = 9,
): MacdPoint[] {
  const fastEma = ema(candles, fast);
  const slowEma = ema(candles, slow);
  if (!fastEma.length || !slowEma.length) return [];

  const fastByTime = new Map(fastEma.map((point) => [point.time, point.value]));
  const macdLine: LinePoint[] = [];
  for (const point of slowEma) {
    const fastValue = fastByTime.get(point.time);
    if (fastValue === undefined) continue;
    macdLine.push({ time: point.time, value: fastValue - point.value });
  }

  const signal = emaFromPoints(macdLine, signalPeriod);
  const signalByTime = new Map(signal.map((point) => [point.time, point.value]));
  const out: MacdPoint[] = [];
  for (const point of macdLine) {
    const signalValue = signalByTime.get(point.time);
    if (signalValue === undefined) continue;
    out.push({
      time: point.time,
      macd: point.value,
      signal: signalValue,
      histogram: point.value - signalValue,
    });
  }
  return out;
}

/** Bollinger Bands: SMA ± 2 population standard deviations. */
export function bollinger(candles: Candle[], period = 20, mult = 2): BandPoint[] {
  if (period <= 0 || candles.length < period) return [];
  const out: BandPoint[] = [];
  for (let i = period - 1; i < candles.length; i += 1) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j += 1) sum += candles[j].close;
    const middle = sum / period;
    let variance = 0;
    for (let j = i - period + 1; j <= i; j += 1) {
      const delta = candles[j].close - middle;
      variance += delta * delta;
    }
    const stdev = Math.sqrt(variance / period);
    out.push({
      time: candles[i].time,
      middle,
      upper: middle + mult * stdev,
      lower: middle - mult * stdev,
    });
  }
  return out;
}

/** Wilder RSI. */
export function rsi(candles: Candle[], period = 14): LinePoint[] {
  if (candles.length <= period) return [];

  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i += 1) {
    const delta = candles[i].close - candles[i - 1].close;
    if (delta >= 0) gain += delta;
    else loss -= delta;
  }

  let avgGain = gain / period;
  let avgLoss = loss / period;
  const out: LinePoint[] = [];

  const first = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  out.push({ time: candles[period].time, value: first });

  for (let i = period + 1; i < candles.length; i += 1) {
    const delta = candles[i].close - candles[i - 1].close;
    const up = delta > 0 ? delta : 0;
    const down = delta < 0 ? -delta : 0;
    avgGain = (avgGain * (period - 1) + up) / period;
    avgLoss = (avgLoss * (period - 1) + down) / period;
    const value = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    out.push({ time: candles[i].time, value });
  }

  return out;
}
