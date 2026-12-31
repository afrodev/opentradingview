import "./style.css";
import { ChartView } from "./chart";
import {
  fetchKlines,
  fetchSpotSymbols,
  fetchTicker24h,
  fetchTickers24h,
  searchSymbols,
} from "./data/binance";
import { KlineStream } from "./data/stream";
import { loadDrawings, saveDrawings } from "./drawings";
import { formatPct, formatPrice, formatVolume, splitSymbol } from "./format";
import type {
  DrawMode,
  FeedStatus,
  IndicatorToggles,
  SymbolInfo,
  Ticker24h,
  Timeframe,
} from "./types";
import { TIMEFRAMES } from "./types";
import { chartSearch, parseChartQuery } from "./url";
import {
  addToWatchlist,
  loadWatchlist,
  removeFromWatchlist,
} from "./watchlist";

const LAST_SYMBOL_KEY = "opentradingview.lastSymbol";
const LAST_TF_KEY = "opentradingview.lastTimeframe";
const INDICATORS_KEY = "opentradingview.indicators";

function loadTimeframe(): Timeframe {
  const stored = localStorage.getItem(LAST_TF_KEY);
  return TIMEFRAMES.includes(stored as Timeframe) ? (stored as Timeframe) : "1h";
}

function loadIndicators(): IndicatorToggles {
  const fallback: IndicatorToggles = {
    sma20: true,
    sma50: true,
    ema12: false,
    ema26: false,
    rsi14: true,
    macd: false,
    bb: false,
  };
  try {
    const raw = localStorage.getItem(INDICATORS_KEY);
    if (!raw) return fallback;
    return { ...fallback, ...(JSON.parse(raw) as Partial<IndicatorToggles>) };
  } catch {
    return fallback;
  }
}

function initialSymbol(): string {
  return parseChartQuery(window.location.search).symbol || localStorage.getItem(LAST_SYMBOL_KEY) || "BTCUSDT";
}

function initialTimeframe(): Timeframe {
  return parseChartQuery(window.location.search).timeframe || loadTimeframe();
}

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("Missing #app");

app.innerHTML = `
  <div class="app">
    <header class="topbar">
      <div class="brand">
        <strong>OpenTradingView</strong>
        <span>Open-source crypto charts</span>
      </div>
      <div class="search-wrap">
        <input id="search" type="search" placeholder="Search symbol, e.g. BTC or ETHUSDT" autocomplete="off" />
        <div id="search-results" class="search-results" hidden></div>
      </div>
      <div class="tf-group" id="timeframes"></div>
      <div class="ind-group" id="indicators"></div>
      <div class="draw-group" id="drawings"></div>
      <button class="ghost" id="add-watch" type="button">Add to watchlist</button>
    </header>
    <div class="workspace">
      <aside class="watchlist">
        <header>
          <span>Watchlist</span>
          <span id="watch-count"></span>
        </header>
        <div class="watchlist-list" id="watchlist"></div>
      </aside>
      <section class="chart-pane">
        <div>
          <div class="quote">
            <h1 id="quote-symbol">BTCUSDT</h1>
            <div class="last" id="quote-last">—</div>
            <div class="meta" id="quote-change">—</div>
            <div class="meta" id="quote-range">H — · L —</div>
            <div class="meta" id="quote-vol">Vol —</div>
            <div class="feed" id="feed-status">Connecting…</div>
          </div>
          <div id="error" class="error-banner" hidden></div>
        </div>
        <div id="chart"></div>
      </section>
    </div>
    <footer class="status">
      <span>Market data: Binance public spot API. No account or key. Charts by <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">TradingView Lightweight Charts</a>.</span>
      <span>Not affiliated with TradingView or Binance. Data may be delayed or incomplete.</span>
    </footer>
  </div>
`;

const searchInput = document.querySelector<HTMLInputElement>("#search")!;
const searchResults = document.querySelector<HTMLDivElement>("#search-results")!;
const timeframeBar = document.querySelector<HTMLDivElement>("#timeframes")!;
const indicatorBar = document.querySelector<HTMLDivElement>("#indicators")!;
const drawingBar = document.querySelector<HTMLDivElement>("#drawings")!;
const watchlistEl = document.querySelector<HTMLDivElement>("#watchlist")!;
const watchCount = document.querySelector<HTMLSpanElement>("#watch-count")!;
const chartEl = document.querySelector<HTMLDivElement>("#chart")!;
const errorEl = document.querySelector<HTMLDivElement>("#error")!;
const addWatchBtn = document.querySelector<HTMLButtonElement>("#add-watch")!;
const feedStatusEl = document.querySelector<HTMLDivElement>("#feed-status")!;

let symbol = initialSymbol();
let timeframe = initialTimeframe();
let indicators = loadIndicators();
let watchlist = loadWatchlist();
let symbols: SymbolInfo[] = [];
let tickers = new Map<string, Ticker24h>();
let chartView: ChartView | null = null;
let loadSeq = 0;
let searchIndex = 0;
let drawMode: DrawMode = "none";
let feedStatus: FeedStatus = "connecting";
const stream = new KlineStream();

function showError(message: string | null): void {
  if (!message) {
    errorEl.hidden = true;
    errorEl.textContent = "";
    return;
  }
  errorEl.hidden = false;
  errorEl.textContent = message;
}

function syncUrl(): void {
  const next = `${window.location.pathname}${chartSearch(symbol, timeframe)}${window.location.hash}`;
  window.history.replaceState(null, "", next);
}

function renderFeedStatus(): void {
  const labels: Record<FeedStatus, string> = {
    connecting: "Connecting…",
    live: "Live",
    polling: "Polling",
  };
  feedStatusEl.textContent = labels[feedStatus];
  feedStatusEl.dataset.status = feedStatus;
}

function renderTimeframes(): void {
  timeframeBar.innerHTML = TIMEFRAMES.map(
    (tf) =>
      `<button type="button" data-tf="${tf}" class="${tf === timeframe ? "active" : ""}">${tf}</button>`,
  ).join("");
}

function renderIndicators(): void {
  const items: Array<[keyof IndicatorToggles, string]> = [
    ["sma20", "SMA 20"],
    ["sma50", "SMA 50"],
    ["ema12", "EMA 12"],
    ["ema26", "EMA 26"],
    ["rsi14", "RSI 14"],
    ["macd", "MACD"],
    ["bb", "BB"],
  ];
  indicatorBar.innerHTML = items
    .map(
      ([key, label]) =>
        `<button type="button" data-ind="${key}" class="${indicators[key] ? "active" : ""}">${label}</button>`,
    )
    .join("");
}

function renderDrawingsBar(): void {
  drawingBar.innerHTML = `
    <button type="button" data-draw="hline" class="${drawMode === "hline" ? "active" : ""}">H-Line</button>
    <button type="button" data-draw="trend" class="${drawMode === "trend" ? "active" : ""}">Trend</button>
    <button type="button" data-draw="clear">Clear</button>
  `;
}

function renderWatchlist(): void {
  watchCount.textContent = String(watchlist.length);
  watchlistEl.innerHTML = watchlist
    .map((item) => {
      const ticker = tickers.get(item);
      const change = ticker?.priceChangePercent ?? 0;
      const cls = change >= 0 ? "up" : "down";
      return `
        <div class="watch-row ${item === symbol ? "active" : ""}" data-symbol="${item}">
          <div>
            <div class="sym">${item}</div>
            <div class="px">${ticker ? formatPrice(ticker.lastPrice) : "—"}</div>
          </div>
          <div class="chg ${ticker ? cls : ""}">${ticker ? formatPct(change) : ""}</div>
          <button class="remove" type="button" data-remove="${item}" title="Remove">×</button>
        </div>
      `;
    })
    .join("");
}

function renderQuote(ticker: Ticker24h | null): void {
  const { base, quote } = splitSymbol(symbol);
  document.querySelector("#quote-symbol")!.textContent = quote ? `${base}/${quote}` : symbol;
  const lastEl = document.querySelector("#quote-last")!;
  const changeEl = document.querySelector("#quote-change")!;
  const rangeEl = document.querySelector("#quote-range")!;
  const volEl = document.querySelector("#quote-vol")!;
  if (!ticker) {
    lastEl.textContent = "—";
    changeEl.textContent = "—";
    rangeEl.textContent = "H — · L —";
    volEl.textContent = "Vol —";
    return;
  }
  lastEl.textContent = formatPrice(ticker.lastPrice);
  lastEl.className = `last ${ticker.priceChangePercent >= 0 ? "up" : "down"}`;
  changeEl.textContent = `${formatPct(ticker.priceChangePercent)} 24h`;
  changeEl.className = `meta ${ticker.priceChangePercent >= 0 ? "up" : "down"}`;
  rangeEl.textContent = `H ${formatPrice(ticker.highPrice)} · L ${formatPrice(ticker.lowPrice)}`;
  volEl.textContent = `Vol ${formatVolume(ticker.volume)} ${base}`;
}

function renderSearch(query: string): void {
  const matches = searchSymbols(symbols, query);
  if (!matches.length) {
    searchResults.hidden = true;
    searchResults.innerHTML = "";
    return;
  }
  searchIndex = Math.min(searchIndex, matches.length - 1);
  searchResults.hidden = false;
  searchResults.innerHTML = matches
    .map(
      (item, index) => `
        <button type="button" data-pick="${item.symbol}" class="${index === searchIndex ? "active" : ""}">
          <span>${item.base}/${item.quote}</span>
          <span>${item.symbol}</span>
        </button>
      `,
    )
    .join("");
}

function applyLiveCandle(close: number): void {
  const current = tickers.get(symbol);
  if (!current) return;
  const next = { ...current, lastPrice: close };
  tickers.set(symbol, next);
  renderQuote(next);
  renderWatchlist();
}

async function refreshWatchTickers(): Promise<void> {
  try {
    const rows = await fetchTickers24h(watchlist);
    tickers = new Map(rows.map((row) => [row.symbol, row]));
    renderWatchlist();
    const current = tickers.get(symbol);
    if (current) renderQuote(current);
  } catch {
    // Watchlist quotes are secondary; the chart load reports hard failures.
  }
}

function startStream(): void {
  stream.start(symbol, timeframe, {
    onStatus: (status) => {
      feedStatus = status;
      renderFeedStatus();
    },
    onCandle: (candle) => {
      chartView?.updateCandle(candle);
      applyLiveCandle(candle.close);
    },
  });
}

async function loadChart(fit = true): Promise<void> {
  const seq = ++loadSeq;
  showError(null);
  localStorage.setItem(LAST_SYMBOL_KEY, symbol);
  localStorage.setItem(LAST_TF_KEY, timeframe);
  syncUrl();
  renderWatchlist();
  renderTimeframes();
  chartView?.setDrawings(loadDrawings(symbol));

  try {
    const [candles, ticker] = await Promise.all([
      fetchKlines(symbol, timeframe, 500),
      fetchTicker24h(symbol).catch(() => null),
    ]);
    if (seq !== loadSeq) return;
    if (!candles.length) {
      showError(`No candles returned for ${symbol} on ${timeframe}.`);
      return;
    }
    chartView?.setCandles(candles, fit);
    if (ticker) {
      tickers.set(symbol, ticker);
      renderQuote(ticker);
      renderWatchlist();
    } else {
      renderQuote(null);
    }
    startStream();
  } catch (error) {
    if (seq !== loadSeq) return;
    const message = error instanceof Error ? error.message : "Failed to load chart data.";
    showError(message);
    feedStatus = "polling";
    renderFeedStatus();
  }
}

function selectSymbol(next: string): void {
  symbol = next.toUpperCase();
  searchInput.value = "";
  searchResults.hidden = true;
  void loadChart();
}

chartView = new ChartView(chartEl);
chartView.setToggles(indicators);
chartView.setDrawings(loadDrawings(symbol));
chartView.onDrawingsChange((drawings) => saveDrawings(symbol, drawings));
renderTimeframes();
renderIndicators();
renderDrawingsBar();
renderWatchlist();
renderQuote(null);
renderFeedStatus();
syncUrl();

timeframeBar.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest("button[data-tf]");
  if (!button) return;
  timeframe = button.getAttribute("data-tf") as Timeframe;
  void loadChart();
});

indicatorBar.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest("button[data-ind]");
  if (!button) return;
  const key = button.getAttribute("data-ind") as keyof IndicatorToggles;
  indicators = { ...indicators, [key]: !indicators[key] };
  localStorage.setItem(INDICATORS_KEY, JSON.stringify(indicators));
  chartView?.setToggles(indicators);
  renderIndicators();
});

drawingBar.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest("button[data-draw]");
  if (!button) return;
  const action = button.getAttribute("data-draw");
  if (action === "clear") {
    chartView?.clearDrawings();
    return;
  }
  const next = action as DrawMode;
  drawMode = drawMode === next ? "none" : next;
  chartView?.setDrawMode(drawMode);
  renderDrawingsBar();
});

watchlistEl.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  const remove = target.closest("button[data-remove]");
  if (remove) {
    event.stopPropagation();
    const removed = remove.getAttribute("data-remove")!;
    watchlist = removeFromWatchlist(watchlist, removed);
    renderWatchlist();
    return;
  }
  const row = target.closest<HTMLElement>("[data-symbol]");
  if (row?.dataset.symbol) selectSymbol(row.dataset.symbol);
});

addWatchBtn.addEventListener("click", () => {
  watchlist = addToWatchlist(watchlist, symbol);
  renderWatchlist();
  void refreshWatchTickers();
});

searchInput.addEventListener("focus", () => {
  searchIndex = 0;
  renderSearch(searchInput.value);
});

searchInput.addEventListener("input", () => {
  searchIndex = 0;
  renderSearch(searchInput.value);
});

searchInput.addEventListener("keydown", (event) => {
  const buttons = [...searchResults.querySelectorAll("button")];
  if (event.key === "ArrowDown") {
    event.preventDefault();
    searchIndex = Math.min(searchIndex + 1, Math.max(buttons.length - 1, 0));
    renderSearch(searchInput.value);
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    searchIndex = Math.max(searchIndex - 1, 0);
    renderSearch(searchInput.value);
  } else if (event.key === "Enter") {
    event.preventDefault();
    const pick = buttons[searchIndex]?.getAttribute("data-pick");
    if (pick) selectSymbol(pick);
    else if (searchInput.value.trim()) selectSymbol(searchInput.value.trim().toUpperCase());
  } else if (event.key === "Escape") {
    searchResults.hidden = true;
  }
});

searchResults.addEventListener("mousedown", (event) => {
  const button = (event.target as HTMLElement).closest("button[data-pick]");
  if (!button) return;
  event.preventDefault();
  selectSymbol(button.getAttribute("data-pick")!);
});

document.addEventListener("click", (event) => {
  if (!(event.target as HTMLElement).closest(".search-wrap")) {
    searchResults.hidden = true;
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "/" && document.activeElement !== searchInput) {
    event.preventDefault();
    searchInput.focus();
  }
  if (event.key === "Escape" && drawMode !== "none") {
    drawMode = "none";
    chartView?.setDrawMode("none");
    renderDrawingsBar();
  }
});

window.addEventListener("popstate", () => {
  const query = parseChartQuery(window.location.search);
  if (query.symbol) symbol = query.symbol;
  if (query.timeframe) timeframe = query.timeframe;
  void loadChart();
});

async function boot(): Promise<void> {
  try {
    symbols = await fetchSpotSymbols();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load the symbol list.";
    showError(message);
  }
  await Promise.all([loadChart(), refreshWatchTickers()]);
}

void boot();

window.setInterval(() => {
  if (feedStatus !== "live") void loadChart(false);
  void refreshWatchTickers();
}, 30_000);
