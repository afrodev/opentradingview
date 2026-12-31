import type { CanvasRenderingTarget2D } from "fancy-canvas";
import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
  UTCTimestamp,
} from "lightweight-charts";
import type { Drawing } from "./types";

interface TrendLine {
  t1: number;
  p1: number;
  t2: number;
  p2: number;
}

interface RectShape {
  t1: number;
  p1: number;
  t2: number;
  p2: number;
}

class TrendRenderer implements IPrimitivePaneRenderer {
  constructor(
    private readonly chart: IChartApi,
    private readonly series: ISeriesApi<"Candlestick">,
    private readonly lines: TrendLine[],
    private readonly rects: RectShape[],
    private readonly pending: { time: number; price: number } | null,
  ) {}

  draw(target: CanvasRenderingTarget2D): void {
    target.useMediaCoordinateSpace(({ context }) => {
      context.save();
      context.strokeStyle = "#f0b429";
      context.lineWidth = 1.5;
      for (const line of this.lines) {
        const x1 = this.chart.timeScale().timeToCoordinate(line.t1 as UTCTimestamp);
        const x2 = this.chart.timeScale().timeToCoordinate(line.t2 as UTCTimestamp);
        const y1 = this.series.priceToCoordinate(line.p1);
        const y2 = this.series.priceToCoordinate(line.p2);
        if (x1 === null || x2 === null || y1 === null || y2 === null) continue;
        context.beginPath();
        context.moveTo(x1, y1);
        context.lineTo(x2, y2);
        context.stroke();
      }
      context.strokeStyle = "#6cb6ff";
      for (const rect of this.rects) {
        const x1 = this.chart.timeScale().timeToCoordinate(rect.t1 as UTCTimestamp);
        const x2 = this.chart.timeScale().timeToCoordinate(rect.t2 as UTCTimestamp);
        const y1 = this.series.priceToCoordinate(rect.p1);
        const y2 = this.series.priceToCoordinate(rect.p2);
        if (x1 === null || x2 === null || y1 === null || y2 === null) continue;
        context.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
      }
      if (this.pending) {
        const x = this.chart.timeScale().timeToCoordinate(this.pending.time as UTCTimestamp);
        const y = this.series.priceToCoordinate(this.pending.price);
        if (x !== null && y !== null) {
          context.fillStyle = "#f0b429";
          context.beginPath();
          context.arc(x, y, 3, 0, Math.PI * 2);
          context.fill();
        }
      }
      context.restore();
    });
  }
}

class TrendPaneView implements IPrimitivePaneView {
  constructor(private readonly primitive: TrendLinesPrimitive) {}

  zOrder() {
    return "top" as const;
  }

  renderer(): IPrimitivePaneRenderer | null {
    const chart = this.primitive.chart;
    const series = this.primitive.series;
    if (!chart || !series) return null;
    return new TrendRenderer(
      chart,
      series,
      this.primitive.lines,
      this.primitive.rects,
      this.primitive.pending,
    );
  }
}

export class TrendLinesPrimitive implements ISeriesPrimitive<Time> {
  chart: IChartApi | null = null;
  series: ISeriesApi<"Candlestick"> | null = null;
  lines: TrendLine[] = [];
  rects: RectShape[] = [];
  pending: { time: number; price: number } | null = null;
  private requestUpdate: (() => void) | null = null;
  private readonly paneView = new TrendPaneView(this);

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart;
    this.series = param.series as ISeriesApi<"Candlestick">;
    this.requestUpdate = param.requestUpdate;
  }

  detached(): void {
    this.chart = null;
    this.series = null;
    this.requestUpdate = null;
  }

  setDrawings(drawings: Drawing[], pending: { time: number; price: number } | null): void {
    this.lines = drawings
      .filter((item): item is Extract<Drawing, { type: "trend" }> => item.type === "trend")
      .map((item) => ({ t1: item.t1, p1: item.p1, t2: item.t2, p2: item.p2 }));
    this.rects = drawings
      .filter((item): item is Extract<Drawing, { type: "rect" }> => item.type === "rect")
      .map((item) => ({ t1: item.t1, p1: item.p1, t2: item.t2, p2: item.p2 }));
    this.pending = pending;
    this.requestUpdate?.();
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.paneView];
  }

  updateAllViews(): void {
    // Coordinates are resolved at draw time.
  }
}
