export type Timeframe = "1m" | "5m" | "15m" | "1h" | "4h" | "1d";

export const TIMEFRAMES: Timeframe[] = ["1m", "5m", "15m", "1h", "4h", "1d"];

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface SymbolInfo {
  symbol: string;
  base: string;
  quote: string;
}

export interface Ticker24h {
  symbol: string;
  lastPrice: number;
  priceChangePercent: number;
  highPrice: number;
  lowPrice: number;
  volume: number;
  quoteVolume: number;
}

export interface IndicatorToggles {
  sma20: boolean;
  sma50: boolean;
  ema12: boolean;
  ema26: boolean;
  rsi14: boolean;
  macd: boolean;
  bb: boolean;
}

export type DrawMode = "none" | "hline" | "trend" | "rect";

export type Drawing =
  | { id: string; type: "hline"; price: number }
  | { id: string; type: "trend"; t1: number; p1: number; t2: number; p2: number }
  | { id: string; type: "rect"; t1: number; p1: number; t2: number; p2: number };

export type FeedStatus = "connecting" | "live" | "polling";
