import { TIMEFRAMES, type Timeframe } from "./types";

export interface ChartQuery {
  symbol?: string;
  timeframe?: Timeframe;
}

export function parseChartQuery(search: string): ChartQuery {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const symbolRaw = params.get("symbol")?.trim().toUpperCase().replace("/", "");
  const tfRaw = params.get("tf")?.trim() as Timeframe | undefined;
  const query: ChartQuery = {};
  if (symbolRaw) query.symbol = symbolRaw;
  if (tfRaw && TIMEFRAMES.includes(tfRaw)) query.timeframe = tfRaw;
  return query;
}

export function chartSearch(symbol: string, timeframe: Timeframe): string {
  const params = new URLSearchParams();
  params.set("symbol", symbol.toUpperCase());
  params.set("tf", timeframe);
  return `?${params.toString()}`;
}
