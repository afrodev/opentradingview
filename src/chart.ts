import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type MouseEventParams,
  type UTCTimestamp,
} from "lightweight-charts";
import { bollinger, ema, macd, rsi, sma, type LinePoint } from "./indicators";
import { newDrawingId } from "./drawings";
import { TrendLinesPrimitive } from "./trend-primitive";
import type { Candle, DrawMode, Drawing, IndicatorToggles } from "./types";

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

function toVolumeBar(candle: Candle) {
  return {
    time: candle.time as UTCTimestamp,
    value: candle.volume,
    color: candle.close >= candle.open ? "rgba(61, 214, 140, 0.45)" : "rgba(240, 113, 120, 0.45)",
  };
}

function toVolumeData(candles: Candle[]) {
  return candles.map(toVolumeBar);
}

function toLineData(points: LinePoint[]) {
  return points.map((point) => ({
    time: point.time as UTCTimestamp,
    value: point.value,
  }));
}

function upsertCandle(candles: Candle[], next: Candle): Candle[] {
  if (!candles.length) return [next];
  const last = candles[candles.length - 1];
  if (next.time === last.time) {
    return [...candles.slice(0, -1), next];
  }
  if (next.time > last.time) {
    return [...candles, next];
  }
  const index = candles.findIndex((candle) => candle.time === next.time);
  if (index === -1) return candles;
  const copy = candles.slice();
  copy[index] = next;
  return copy;
}

export class ChartView {
  private readonly chart: IChartApi;
  private readonly candles: ISeriesApi<"Candlestick">;
  private readonly volume: ISeriesApi<"Histogram">;
  private readonly sma20: ISeriesApi<"Line">;
  private readonly sma50: ISeriesApi<"Line">;
  private readonly ema12: ISeriesApi<"Line">;
  private readonly ema26: ISeriesApi<"Line">;
  private readonly bbMid: ISeriesApi<"Line">;
  private readonly bbUpper: ISeriesApi<"Line">;
  private readonly bbLower: ISeriesApi<"Line">;
  private readonly rsiLine: ISeriesApi<"Line">;
  private readonly rsiHigh: ISeriesApi<"Line">;
  private readonly rsiLow: ISeriesApi<"Line">;
  private readonly macdLine: ISeriesApi<"Line">;
  private readonly macdSignal: ISeriesApi<"Line">;
  private readonly macdHist: ISeriesApi<"Histogram">;
  private readonly trendPrimitive = new TrendLinesPrimitive();
  private lastCandles: Candle[] = [];
  private drawings: Drawing[] = [];
  private priceLines: IPriceLine[] = [];
  private drawMode: DrawMode = "none";
  private pendingTrend: { time: number; price: number } | null = null;
  private drawingsListener: ((drawings: Drawing[]) => void) | null = null;
  private toggles: IndicatorToggles = {
    sma20: true,
    sma50: true,
    ema12: false,
    ema26: false,
    rsi14: true,
    macd: false,
    bb: false,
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
    this.candles.attachPrimitive(this.trendPrimitive);

    this.volume = this.chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "volume",
    });
    this.chart.priceScale("volume").applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });

    this.sma20 = this.line("#f0b429");
    this.sma50 = this.line("#6cb6ff");
    this.ema12 = this.line("#c792ea");
    this.ema26 = this.line("#ff9e64");
    this.bbMid = this.line("#8b9aab", LineStyle.Dashed);
    this.bbUpper = this.line("#5c6b7a", LineStyle.Dashed);
    this.bbLower = this.line("#5c6b7a", LineStyle.Dashed);

    this.rsiLine = this.chart.addSeries(
      LineSeries,
      { color: "#e6c07b", lineWidth: 2, priceLineVisible: false, lastValueVisible: true },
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

    this.macdHist = this.chart.addSeries(
      HistogramSeries,
      { priceLineVisible: false, lastValueVisible: false },
      2,
    );
    this.macdLine = this.chart.addSeries(
      LineSeries,
      { color: "#6cb6ff", lineWidth: 2, priceLineVisible: false, lastValueVisible: false },
      2,
    );
    this.macdSignal = this.chart.addSeries(
      LineSeries,
      { color: "#f0b429", lineWidth: 2, priceLineVisible: false, lastValueVisible: false },
      2,
    );

    this.chart.panes()[1]?.setStretchFactor(0.28);
    this.chart.panes()[2]?.setStretchFactor(0.001);
    this.chart.subscribeClick(this.handleClick);
  }

  onDrawingsChange(listener: (drawings: Drawing[]) => void): void {
    this.drawingsListener = listener;
  }

  setDrawMode(mode: DrawMode): void {
    this.drawMode = mode;
    this.pendingTrend = null;
    this.trendPrimitive.setDrawings(this.drawings, this.pendingTrend);
  }

  setDrawings(drawings: Drawing[]): void {
    this.drawings = drawings;
    this.pendingTrend = null;
    this.renderDrawings();
  }

  clearDrawings(): void {
    this.drawings = [];
    this.pendingTrend = null;
    this.renderDrawings();
    this.drawingsListener?.(this.drawings);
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
    this.renderDrawings();
    if (fit) this.chart.timeScale().fitContent();
  }

  updateCandle(candle: Candle): void {
    this.lastCandles = upsertCandle(this.lastCandles, candle);
    this.candles.update({
      time: candle.time as UTCTimestamp,
      open: candle.open,
      high: candle.high,
      low: candle.low,
      close: candle.close,
    });
    this.volume.update(toVolumeBar(candle));
    this.applyIndicators();
  }

  destroy(): void {
    this.chart.unsubscribeClick(this.handleClick);
    this.chart.remove();
  }

  private line(color: string, style: LineStyle = LineStyle.Solid): ISeriesApi<"Line"> {
    return this.chart.addSeries(LineSeries, {
      color,
      lineWidth: 2,
      lineStyle: style,
      priceLineVisible: false,
      lastValueVisible: false,
    });
  }

  private readonly handleClick = (param: MouseEventParams): void => {
    if (this.drawMode === "none" || !param.point) return;
    if (param.paneIndex !== undefined && param.paneIndex !== 0) return;
    const price = this.candles.coordinateToPrice(param.point.y);
    const rawTime =
      typeof param.time === "number"
        ? param.time
        : this.chart.timeScale().coordinateToTime(param.point.x);
    const timeValue = typeof rawTime === "number" ? rawTime : null;
    if (price === null) return;

    if (this.drawMode === "hline") {
      this.drawings = [...this.drawings, { id: newDrawingId(), type: "hline", price }];
      this.renderDrawings();
      this.drawingsListener?.(this.drawings);
      return;
    }

    if (typeof timeValue !== "number") return;
    if (this.drawMode !== "trend" && this.drawMode !== "rect") return;
    if (!this.pendingTrend) {
      this.pendingTrend = { time: timeValue, price };
      this.trendPrimitive.setDrawings(this.drawings, this.pendingTrend);
      return;
    }

    this.drawings = [
      ...this.drawings,
      {
        id: newDrawingId(),
        type: this.drawMode,
        t1: this.pendingTrend.time,
        p1: this.pendingTrend.price,
        t2: timeValue,
        p2: price,
      },
    ];
    this.pendingTrend = null;
    this.renderDrawings();
    this.drawingsListener?.(this.drawings);
  };

  private renderDrawings(): void {
    for (const line of this.priceLines) this.candles.removePriceLine(line);
    this.priceLines = this.drawings
      .filter((item): item is Extract<Drawing, { type: "hline" }> => item.type === "hline")
      .map((item) =>
        this.candles.createPriceLine({
          price: item.price,
          color: "#9ecbff",
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: "",
        }),
      );
    this.trendPrimitive.setDrawings(this.drawings, this.pendingTrend);
  }

  private applyIndicators(): void {
    const candles = this.lastCandles;
    this.sma20.setData(this.toggles.sma20 ? toLineData(sma(candles, 20)) : []);
    this.sma50.setData(this.toggles.sma50 ? toLineData(sma(candles, 50)) : []);
    this.ema12.setData(this.toggles.ema12 ? toLineData(ema(candles, 12)) : []);
    this.ema26.setData(this.toggles.ema26 ? toLineData(ema(candles, 26)) : []);

    const bands = this.toggles.bb ? bollinger(candles, 20, 2) : [];
    this.bbMid.setData(bands.map((point) => ({ time: point.time as UTCTimestamp, value: point.middle })));
    this.bbUpper.setData(bands.map((point) => ({ time: point.time as UTCTimestamp, value: point.upper })));
    this.bbLower.setData(bands.map((point) => ({ time: point.time as UTCTimestamp, value: point.lower })));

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

    const macdPoints = this.toggles.macd ? macd(candles) : [];
    this.macdLine.setData(
      macdPoints.map((point) => ({ time: point.time as UTCTimestamp, value: point.macd })),
    );
    this.macdSignal.setData(
      macdPoints.map((point) => ({ time: point.time as UTCTimestamp, value: point.signal })),
    );
    this.macdHist.setData(
      macdPoints.map((point) => ({
        time: point.time as UTCTimestamp,
        value: point.histogram,
        color: point.histogram >= 0 ? "rgba(61, 214, 140, 0.55)" : "rgba(240, 113, 120, 0.55)",
      })),
    );

    this.chart.panes()[1]?.setStretchFactor(this.toggles.rsi14 ? 0.28 : 0.001);
    this.chart.panes()[2]?.setStretchFactor(this.toggles.macd ? 0.28 : 0.001);
  }
}
