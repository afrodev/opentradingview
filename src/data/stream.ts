import type { Candle, FeedStatus, Timeframe } from "../types";
import { mapKlineEvent, type BinanceKlineEvent } from "./binance";

export const BINANCE_STREAM_BASE = "wss://data-stream.binance.vision/ws";

export function klineStreamUrl(symbol: string, timeframe: Timeframe): string {
  return `${BINANCE_STREAM_BASE}/${symbol.toLowerCase()}@kline_${timeframe}`;
}

interface StreamHandlers {
  onCandle: (candle: Candle) => void;
  onStatus: (status: FeedStatus) => void;
}

export class KlineStream {
  private socket: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private attempt = 0;
  private closed = false;
  private symbol = "";
  private timeframe: Timeframe = "1h";
  private handlers: StreamHandlers | null = null;

  start(symbol: string, timeframe: Timeframe, handlers: StreamHandlers): void {
    this.stop(false);
    this.closed = false;
    this.symbol = symbol;
    this.timeframe = timeframe;
    this.handlers = handlers;
    this.attempt = 0;
    this.connect();
  }

  stop(markClosed = true): void {
    if (markClosed) this.closed = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.socket) {
      this.socket.onopen = null;
      this.socket.onmessage = null;
      this.socket.onerror = null;
      this.socket.onclose = null;
      this.socket.close();
      this.socket = null;
    }
  }

  private connect(): void {
    if (this.closed || !this.handlers) return;
    this.handlers.onStatus(this.attempt === 0 ? "connecting" : "polling");

    let socket: WebSocket;
    try {
      socket = new WebSocket(klineStreamUrl(this.symbol, this.timeframe));
    } catch {
      this.handlers.onStatus("polling");
      this.scheduleReconnect();
      return;
    }

    this.socket = socket;
    socket.onopen = () => {
      this.attempt = 0;
      this.handlers?.onStatus("live");
    };
    socket.onmessage = (event) => {
      try {
        const payload = JSON.parse(String(event.data)) as BinanceKlineEvent;
        const candle = mapKlineEvent(payload);
        if (candle) this.handlers?.onCandle(candle);
      } catch {
        // Ignore malformed ticks; the REST fallback still refreshes the chart.
      }
    };
    socket.onerror = () => {
      this.handlers?.onStatus("polling");
    };
    socket.onclose = () => {
      this.socket = null;
      if (this.closed) return;
      this.handlers?.onStatus("polling");
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect(): void {
    if (this.closed) return;
    const delay = Math.min(15_000, 1000 * 2 ** this.attempt);
    this.attempt += 1;
    this.reconnectTimer = window.setTimeout(() => this.connect(), delay);
  }
}
