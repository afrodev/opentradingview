import "./style.css";
import { ChartView } from "./chart";
import {
  fetchKlines,
  fetchSpotSymbols,
  fetchTicker24h,
  fetchTickers24h,
  searchSymbols,
} from "./data/binance";
import {
  downloadHistory,
  fetchConfig,
  fetchLocalBars,
  fetchPaper,
  fetchStockSymbols,
  importHistory,
  placePaperOrder,
  runBacktest,
  updateHistory,
} from "./data/local";
import { FUTURES_ROOTS, isCryptoSymbol, isFuturesSymbol, isStockSymbol } from "./symbols";
import { KlineStream } from "./data/stream";
import type { PaperAccount } from "./paper";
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
        <span>Localhost charts and backtests</span>
      </div>
      <div class="search-wrap">
        <input id="search" type="search" placeholder="Search crypto, stocks, or NQ" autocomplete="off" />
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
    <section class="dock">
      <div class="dock-card">
        <h2>Local history</h2>
        <p id="store-status">No local bars loaded yet.</p>
        <div class="dock-actions">
          <button type="button" id="download-history">Download history</button>
          <button type="button" id="update-history">Update local bars</button>
          <label class="file-btn">Import CSV/zip<input id="import-file" type="file" accept=".csv,.zip,text/csv,application/zip" /></label>
        </div>
      </div>
      <div class="dock-card">
        <h2>Paper trading</h2>
        <p id="paper-status">Cash —</p>
        <div class="dock-actions">
          <input id="paper-qty" type="number" min="0" step="any" value="0.01" />
          <button type="button" id="paper-buy">Buy</button>
          <button type="button" id="paper-sell">Sell</button>
        </div>
        <div id="paper-blotter" class="blotter"></div>
      </div>
      <div class="dock-card">
        <h2>Backtest</h2>
        <p>SMA 20/50 cross. Signal on close, fill on the next open. Long only.</p>
        <div class="dock-actions">
          <button type="button" id="run-backtest">Run backtest</button>
        </div>
        <p id="backtest-status">Needs local bars.</p>
        <div id="backtest-trades" class="blotter"></div>
      </div>
    </section>
    <footer class="status">
      <span>Localhost only. Crypto from Binance, stocks from Alpaca SIP, futures from Massive. Charts by <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">TradingView Lightweight Charts</a>.</span>
      <span>Stocks and NQ stay empty until Alpaca and Massive keys exist on the server. Not affiliated with TradingView or Binance.</span>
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
const storeStatusEl = document.querySelector<HTMLParagraphElement>("#store-status")!;
const paperStatusEl = document.querySelector<HTMLParagraphElement>("#paper-status")!;
const paperBlotterEl = document.querySelector<HTMLDivElement>("#paper-blotter")!;
const paperQtyEl = document.querySelector<HTMLInputElement>("#paper-qty")!;
const backtestStatusEl = document.querySelector<HTMLParagraphElement>("#backtest-status")!;
const backtestTradesEl = document.querySelector<HTMLDivElement>("#backtest-trades")!;
const importFileEl = document.querySelector<HTMLInputElement>("#import-file")!;

let symbol = initialSymbol();
let timeframe = initialTimeframe();
let indicators = loadIndicators();
let watchlist = loadWatchlist();
let symbols: SymbolInfo[] = [];
let stockSymbols: SymbolInfo[] = [];
let tickers = new Map<string, Ticker24h>();
let chartView: ChartView | null = null;
let loadSeq = 0;
let searchIndex = 0;
let drawMode: DrawMode = "none";
let feedStatus: FeedStatus = "connecting";
let keyFlags = { stocksReady: false, futuresReady: false };
let futuresDownload: Promise<void> | null = null;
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
    <button type="button" data-draw="rect" class="${drawMode === "rect" ? "active" : ""}">Rect</button>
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

function blockedSearchRows(query: string): string {
  const q = query.trim().toUpperCase();
  const wantsFutures = !q || q.includes("NQ") || q.includes("ES") || q.includes("FUT") || isFuturesSymbol(q);
  const wantsStocks = !q || /^[A-Z.]{1,5}$/.test(q);
  const rows: string[] = [];
  if (wantsFutures && !keyFlags.futuresReady) {
    rows.push(
      `<button type="button" disabled class="blocked"><span>NQ and CME futures</span><span>Massive key is missing</span></button>`,
    );
  }
  if (wantsStocks && !keyFlags.stocksReady) {
    rows.push(
      `<button type="button" disabled class="blocked"><span>US stocks</span><span>Alpaca keys are missing</span></button>`,
    );
  }
  return rows.join("");
}

function futuresMatches(query: string): SymbolInfo[] {
  if (!keyFlags.futuresReady) return [];
  const q = query.trim().toUpperCase();
  const roots = !q ? ["NQ", "ES", "MNQ", "MES"] : FUTURES_ROOTS.filter((root) => root.startsWith(q) || root.includes(q));
  return roots.map((symbol) => ({ symbol, base: symbol, quote: "" }));
}

function stockMatches(query: string): SymbolInfo[] {
  if (!keyFlags.stocksReady) return [];
  const q = query.trim().toUpperCase();
  if (!q) return stockSymbols.filter((item) => ["AAPL", "MSFT", "SPY", "QQQ"].includes(item.symbol));
  return stockSymbols
    .filter((item) => item.symbol.startsWith(q) || item.symbol.includes(q))
    .slice(0, 12);
}

function renderSearch(query: string): void {
  const matches = [...searchSymbols(symbols, query), ...stockMatches(query), ...futuresMatches(query)];
  const blocked = blockedSearchRows(query);
  if (!matches.length && !blocked) {
    searchResults.hidden = true;
    searchResults.innerHTML = "";
    return;
  }
  searchIndex = Math.min(searchIndex, Math.max(matches.length - 1, 0));
  searchResults.hidden = false;
  searchResults.innerHTML =
    matches
      .map(
        (item, index) => `
        <button type="button" data-pick="${item.symbol}" class="${index === searchIndex ? "active" : ""}">
          <span>${item.quote ? `${item.base}/${item.quote}` : item.symbol}</span>
          <span>${item.symbol}</span>
        </button>
      `,
      )
      .join("") + blocked;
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
    const cryptoWatch = watchlist.filter((item) => isCryptoSymbol(item));
    const rows = await fetchTickers24h(cryptoWatch);
    tickers = new Map(rows.map((row) => [row.symbol, row]));
    renderWatchlist();
    const current = tickers.get(symbol);
    if (current) renderQuote(current);
  } catch {
    // Watchlist quotes are secondary; the chart load reports hard failures.
  }
}

function quoteFromBars(nextSymbol: string, candles: { close: number; high: number; low: number; volume: number }[]): Ticker24h | null {
  const last = candles[candles.length - 1];
  const first = candles[0];
  if (!last || !first) return null;
  const change = first.close ? ((last.close - first.close) / first.close) * 100 : 0;
  return {
    symbol: nextSymbol,
    lastPrice: last.close,
    priceChangePercent: change,
    highPrice: Math.max(...candles.map((candle) => candle.high)),
    lowPrice: Math.min(...candles.map((candle) => candle.low)),
    volume: candles.reduce((sum, candle) => sum + candle.volume, 0),
    quoteVolume: 0,
  };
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
    const stock = isStockSymbol(symbol);
    const futures = isFuturesSymbol(symbol);
    const localOnly = stock || futures;
    if (localOnly) stream.stop();
    if (futures && !keyFlags.futuresReady) {
      throw new Error("Massive key is missing. Put MASSIVE_API_KEY in local .env.local.");
    }
    let local = await fetchLocalBars(symbol, timeframe).catch(() => []);
    if (stock && !local.length) {
      if (!keyFlags.stocksReady) {
        throw new Error("Alpaca keys are missing. Put them in local .env.local.");
      }
      await downloadHistory(symbol, timeframe, 3);
      local = await fetchLocalBars(symbol, timeframe);
    }
    if (futures && !local.length) {
      storeStatusEl.textContent = `Downloading ${symbol} from Massive. Futures Basic allows 5 requests a minute, so this can take several minutes.`;
      if (!futuresDownload) {
        futuresDownload = downloadHistory(symbol, timeframe, 24).then(() => undefined).finally(() => {
          futuresDownload = null;
        });
      }
      await futuresDownload;
      local = await fetchLocalBars(symbol, timeframe);
    }
    const [candles, ticker] = await Promise.all([
      local.length || localOnly ? Promise.resolve(local) : fetchKlines(symbol, timeframe, 500),
      localOnly ? Promise.resolve(quoteFromBars(symbol, local)) : fetchTicker24h(symbol).catch(() => null),
    ]);
    if (seq !== loadSeq) return;
    if (!candles.length) {
      showError(`No candles returned for ${symbol} on ${timeframe}.`);
      return;
    }
    storeStatusEl.textContent = local.length
      ? `${local.length} local ${timeframe} bars for ${symbol}.`
      : `No local ${timeframe} bars for ${symbol}. Chart is using the live public feed.`;
    chartView?.setCandles(candles, fit);
    if (ticker) {
      tickers.set(symbol, ticker);
      renderQuote(ticker);
      renderWatchlist();
    } else {
      renderQuote(null);
    }
    if (stock) {
      feedStatusEl.textContent = "SIP history, 15m delayed";
      feedStatusEl.dataset.status = "polling";
    } else if (futures) {
      feedStatusEl.textContent = "Massive futures, 8h delayed";
      feedStatusEl.dataset.status = "polling";
    } else {
      startStream();
    }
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
  const query = searchInput.value;
  renderSearch(query);
  if (keyFlags.stocksReady && query.trim()) {
    void fetchStockSymbols(query)
      .then((rows) => {
        stockSymbols = rows;
        if (searchInput.value === query) renderSearch(query);
      })
      .catch(() => {
        // Keep the last stock matches; the chart load reports a hard failure.
      });
  }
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

function renderPaper(account: PaperAccount): void {
  const position = account.positions.find((item) => item.symbol === symbol);
  paperStatusEl.textContent = `Cash ${account.cash.toFixed(2)} · ${
    position ? `${position.qty} ${symbol} @ ${position.avgPrice.toFixed(2)}` : "flat"
  }`;
  paperBlotterEl.innerHTML = account.orders
    .slice(0, 8)
    .map(
      (order) =>
        `<div>${order.side} ${order.qty} ${order.symbol} @ ${order.price.toFixed(2)}</div>`,
    )
    .join("");
}

async function refreshPaper(): Promise<void> {
  try {
    renderPaper(await fetchPaper());
  } catch (error) {
    paperStatusEl.textContent = error instanceof Error ? error.message : "Paper account unavailable.";
  }
}

document.querySelector("#download-history")!.addEventListener("click", () => {
  storeStatusEl.textContent = isFuturesSymbol(symbol)
    ? `Downloading ${symbol} from Massive. Futures Basic allows 5 requests a minute, so this can take several minutes.`
    : `Downloading ${symbol} ${timeframe}…`;
  void downloadHistory(symbol, timeframe, isFuturesSymbol(symbol) ? 24 : 3)
    .then((result) => {
      storeStatusEl.textContent = isStockSymbol(symbol)
        ? `Stored ${result.bars} Alpaca SIP bars for ${symbol}.`
        : isFuturesSymbol(symbol)
          ? `Stored ${result.bars} rolled Massive bars for ${symbol}.`
          : `Stored ${result.bars} bars from ${result.files} Vision files plus the public updater.`;
      return loadChart();
    })
    .catch((error: unknown) => {
      showError(error instanceof Error ? error.message : "Download failed.");
    });
});

document.querySelector("#update-history")!.addEventListener("click", () => {
  void updateHistory(symbol, timeframe)
    .then((result) => {
      storeStatusEl.textContent = `Updated local store to ${result.bars} bars.`;
      return loadChart(false);
    })
    .catch((error: unknown) => {
      showError(error instanceof Error ? error.message : "Update failed.");
    });
});

importFileEl.addEventListener("change", () => {
  const file = importFileEl.files?.[0];
  if (!file) return;
  void importHistory(symbol, timeframe, file)
    .then((result) => {
      storeStatusEl.textContent = `Imported ${result.imported} rows. Store now has ${result.bars} bars.`;
      importFileEl.value = "";
      return loadChart();
    })
    .catch((error: unknown) => {
      showError(error instanceof Error ? error.message : "Import failed.");
    });
});

document.querySelector("#paper-buy")!.addEventListener("click", () => {
  void placePaperOrder(symbol, "buy", Number(paperQtyEl.value))
    .then(renderPaper)
    .catch((error: unknown) => {
      showError(error instanceof Error ? error.message : "Paper buy failed.");
    });
});

document.querySelector("#paper-sell")!.addEventListener("click", () => {
  void placePaperOrder(symbol, "sell", Number(paperQtyEl.value))
    .then(renderPaper)
    .catch((error: unknown) => {
      showError(error instanceof Error ? error.message : "Paper sell failed.");
    });
});

document.querySelector("#run-backtest")!.addEventListener("click", () => {
  backtestStatusEl.textContent = "Running…";
  void runBacktest(symbol, timeframe)
    .then((result) => {
      backtestStatusEl.textContent = `${result.strategy}: ${result.trades.length} trades, equity ${result.endEquity.toFixed(2)} (${result.returnPct.toFixed(2)}%).`;
      backtestTradesEl.innerHTML = result.trades
        .slice(0, 12)
        .map((trade) => `<div>${trade.side} ${trade.qty.toFixed(6)} @ ${trade.price.toFixed(2)}</div>`)
        .join("");
    })
    .catch((error: unknown) => {
      backtestStatusEl.textContent = error instanceof Error ? error.message : "Backtest failed.";
    });
});

async function boot(): Promise<void> {
  try {
    symbols = await fetchSpotSymbols();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load the symbol list.";
    showError(message);
  }
  try {
    keyFlags = await fetchConfig();
  } catch {
    keyFlags = { stocksReady: false, futuresReady: false };
  }
  if (keyFlags.stocksReady) {
    try {
      stockSymbols = await fetchStockSymbols();
    } catch (error) {
      showError(error instanceof Error ? error.message : "Could not load stock symbols.");
    }
  }
  await Promise.all([loadChart(), refreshWatchTickers(), refreshPaper()]);
}

void boot();

window.setInterval(() => {
  if (feedStatus !== "live") void loadChart(false);
  void refreshWatchTickers();
}, 30_000);
