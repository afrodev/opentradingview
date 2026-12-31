import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { ema, rsi, sma, type LinePoint } from "./indicators";
import type { Candle, IndicatorToggles } from "./types";

const UP = "#3dd68c";
const DOWN = "#f07178";

function toCandleData(candles: Candle[]) {
  return candles.map((candle) => ({
    time: candle.time as UTCTimestamp,
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
  }));
}

function toVolumeData(candles: Candle[]) {
  return candles.map((candle) => ({
    time: candle.time as UTCTimestamp,
    value: candle.volume,
    color: candle.close >= candle.open ? "rgba(61, 214, 140, 0.45)" : "rgba(240, 113, 120, 0.45)",
  }));
}

function toLineData(points: LinePoint[]) {
  return points.map((point) => ({
    time: point.time as UTCTimestamp,
    value: point.value,
  }));
}

export class ChartView {
  private readonly chart: IChartApi;
  private readonly candles: ISeriesApi<"Candlestick">;
  private readonly volume: ISeriesApi<"Histogram">;
  private readonly sma20: ISeriesApi<"Line">;
  private readonly sma50: ISeriesApi<"Line">;
  private readonly ema12: ISeriesApi<"Line">;
  private readonly ema26: ISeriesApi<"Line">;
  private readonly rsiLine: ISeriesApi<"Line">;
  private readonly rsiHigh: ISeriesApi<"Line">;
  private readonly rsiLow: ISeriesApi<"Line">;
  private lastCandles: Candle[] = [];
  private toggles: IndicatorToggles = {
    sma20: true,
    sma50: true,
    ema12: false,
    ema26: false,
    rsi14: true,
  };

  constructor(container: HTMLElement) {
    this.chart = createChart(container, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "#0f1419" },
        textColor: "#9aa7b5",
        fontFamily: "IBM Plex Sans, Segoe UI, sans-serif",
        panes: {
          separatorColor: "#243040",
          separatorHoverColor: "#3d4d61",
        },
      },
      grid: {
        vertLines: { color: "#1b2430" },
        horzLines: { color: "#1b2430" },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: "#243040" },
      timeScale: {
        borderColor: "#243040",
        timeVisible: true,
        secondsVisible: false,
      },
    });

    this.candles = this.chart.addSeries(CandlestickSeries, {
      upColor: UP,
      downColor: DOWN,
      borderVisible: false,
      wickUpColor: UP,
      wickDownColor: DOWN,
    });

    this.volume = this.chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "volume",
    });
    this.chart.priceScale("volume").applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });

    this.sma20 = this.chart.addSeries(LineSeries, {
      color: "#f0b429",
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
    });
    this.sma50 = this.chart.addSeries(LineSeries, {
      color: "#6cb6ff",
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
    });
    this.ema12 = this.chart.addSeries(LineSeries, {
      color: "#c792ea",
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
    });
    this.ema26 = this.chart.addSeries(LineSeries, {
      color: "#ff9e64",
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    this.rsiLine = this.chart.addSeries(
      LineSeries,
      {
        color: "#e6c07b",
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: true,
      },
      1,
    );
    this.rsiHigh = this.chart.addSeries(
      LineSeries,
      {
        color: "rgba(240, 113, 120, 0.7)",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      },
      1,
    );
    this.rsiLow = this.chart.addSeries(
      LineSeries,
      {
        color: "rgba(61, 214, 140, 0.7)",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      },
      1,
    );

    this.chart.panes()[1]?.setStretchFactor(0.28);
  }

  setToggles(toggles: IndicatorToggles): void {
    this.toggles = toggles;
    this.applyIndicators();
  }

  setCandles(candles: Candle[], fit = true): void {
    this.lastCandles = candles;
    this.candles.setData(toCandleData(candles));
    this.volume.setData(toVolumeData(candles));
    this.applyIndicators();
    if (fit) this.chart.timeScale().fitContent();
  }

  destroy(): void {
    this.chart.remove();
  }

  private applyIndicators(): void {
    const candles = this.lastCandles;
    this.sma20.setData(this.toggles.sma20 ? toLineData(sma(candles, 20)) : []);
    this.sma50.setData(this.toggles.sma50 ? toLineData(sma(candles, 50)) : []);
    this.ema12.setData(this.toggles.ema12 ? toLineData(ema(candles, 12)) : []);
    this.ema26.setData(this.toggles.ema26 ? toLineData(ema(candles, 26)) : []);

    const rsiPoints = this.toggles.rsi14 ? rsi(candles, 14) : [];
    this.rsiLine.setData(toLineData(rsiPoints));
    if (rsiPoints.length) {
      const first = rsiPoints[0].time as UTCTimestamp;
      const last = rsiPoints[rsiPoints.length - 1].time as UTCTimestamp;
      this.rsiHigh.setData([
        { time: first, value: 70 },
        { time: last, value: 70 },
      ]);
      this.rsiLow.setData([
        { time: first, value: 30 },
        { time: last, value: 30 },
      ]);
    } else {
      this.rsiHigh.setData([]);
      this.rsiLow.setData([]);
    }

    const rsiPane = this.chart.panes()[1];
    if (rsiPane) {
      rsiPane.setStretchFactor(this.toggles.rsi14 ? 0.28 : 0.001);
    }
  }
}
