import { sma } from "./indicators";
import type { Candle } from "./types";

export interface BacktestTrade {
  side: "buy" | "sell";
  time: number;
  price: number;
  qty: number;
  cashAfter: number;
}

export interface EquityPoint {
  time: number;
  equity: number;
}

export interface BacktestResult {
  strategy: string;
  bars: number;
  trades: BacktestTrade[];
  equity: EquityPoint[];
  startCash: number;
  endEquity: number;
  returnPct: number;
}

/**
 * Long-only SMA crossover.
 * Signal is read on the close. The fill is the next bar's open, so the test
 * does not trade on information from the same bar it just observed.
 */
export function runSmaCrossBacktest(
  candles: Candle[],
  options: { fast?: number; slow?: number; cash?: number } = {},
): BacktestResult {
  const fastPeriod = options.fast ?? 20;
  const slowPeriod = options.slow ?? 50;
  const startCash = options.cash ?? 10_000;
  const fast = sma(candles, fastPeriod);
  const slow = sma(candles, slowPeriod);
  const fastByTime = new Map(fast.map((point) => [point.time, point.value]));
  const slowByTime = new Map(slow.map((point) => [point.time, point.value]));

  let cash = startCash;
  let qty = 0;
  const trades: BacktestTrade[] = [];
  const equity: EquityPoint[] = [];

  for (let i = 0; i < candles.length; i += 1) {
    const bar = candles[i];
    equity.push({ time: bar.time, equity: cash + qty * bar.close });

    if (i === 0 || i === candles.length - 1) continue;
    const prev = candles[i - 1];
    const fastNow = fastByTime.get(bar.time);
    const slowNow = slowByTime.get(bar.time);
    const fastPrev = fastByTime.get(prev.time);
    const slowPrev = slowByTime.get(prev.time);
    if (
      fastNow === undefined ||
      slowNow === undefined ||
      fastPrev === undefined ||
      slowPrev === undefined
    ) {
      continue;
    }

    const next = candles[i + 1];
    const crossedUp = fastPrev <= slowPrev && fastNow > slowNow;
    const crossedDown = fastPrev >= slowPrev && fastNow < slowNow;

    if (crossedUp && qty === 0 && cash > 0 && next.open > 0) {
      qty = cash / next.open;
      cash = 0;
      trades.push({
        side: "buy",
        time: next.time,
        price: next.open,
        qty,
        cashAfter: cash,
      });
    } else if (crossedDown && qty > 0) {
      cash = qty * next.open;
      trades.push({
        side: "sell",
        time: next.time,
        price: next.open,
        qty,
        cashAfter: cash,
      });
      qty = 0;
    }
  }

  const last = candles[candles.length - 1];
  const endEquity = last ? cash + qty * last.close : startCash;
  return {
    strategy: `SMA ${fastPeriod}/${slowPeriod} cross, fill next open`,
    bars: candles.length,
    trades,
    equity,
    startCash,
    endEquity,
    returnPct: startCash === 0 ? 0 : ((endEquity - startCash) / startCash) * 100,
  };
}
