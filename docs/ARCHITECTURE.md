# Architecture

OpenTradingView v1 is a static single-page app. The browser loads HTML/JS/CSS, then fetches public candles itself. There is no application server, database, or API key.

## Overview

```
┌─────────────┐     static files      ┌──────────────────────┐
│ GitHub Pages│ ───────────────────►  │ Browser (Vite SPA)   │
│ or any CDN  │                       │  UI + Lightweight    │
└─────────────┘                       │  Charts + indicators │
                                      └──────────┬───────────┘
                                                 │ HTTPS GET, no key
                                                 ▼
                                      ┌──────────────────────┐
                                      │ data-api.binance.    │
                                      │ vision  /api/v3      │
                                      │ klines, ticker,      │
                                      │ exchangeInfo         │
                                      └──────────────────────┘

Watchlist, last symbol, timeframe, and indicator toggles live in localStorage.
```

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| App | Vite + TypeScript, no UI framework | Small static build, easy GitHub Pages hosting |
| Chart | `lightweight-charts` 5.x (Apache-2.0) | Candles, volume, extra panes, free to use |
| Data | Binance spot market-data REST | Public OHLCV, symbol list, CORS `*`, no key |
| Persistence | `localStorage` | Watchlist without accounts |

## Data flow

1. **Boot.** Load the spot symbol list (`/exchangeInfo`), restore watchlist/symbol/timeframe from `localStorage`, fetch 500 klines and a 24h ticker for the active symbol, and fetch 24h tickers for watchlist rows.
2. **Search.** Filter the cached symbol list in the browser. No extra search API.
3. **Chart.** Map Binance kline arrays to `{ time, open, high, low, close, volume }`. Time is converted from milliseconds to UTC seconds for Lightweight Charts.
4. **Indicators.** SMA, EMA, and RSI are computed in the browser from the close series. Nothing is stored server-side.
5. **Refresh.** Every 30 seconds the app reloads the active chart and watchlist tickers. That stays well under Binance’s public weight budget for a single tab.
6. **Watchlist.** Add/remove writes `opentradingview.watchlist.v1` in `localStorage`.

Main modules:

- `src/data/binance.ts` — HTTP client and response mapping
- `src/indicators.ts` — SMA, EMA, Wilder RSI
- `src/chart.ts` — Lightweight Charts panes (price + volume overlay, RSI pane)
- `src/watchlist.ts` — local persistence
- `src/main.ts` — layout, search, timeframe/indicator controls

## v1 vs later

**In v1**

- Crypto spot symbols from Binance
- Candles, volume, six timeframes
- SMA, EMA, RSI
- Local watchlist
- Static hosting

**Later**

- Stocks and other asset classes, once a free source with acceptable terms is chosen
- Websocket candle updates instead of polling
- More indicators, drawing tools, multi-chart layouts
- Optional backend only if a future data source needs a key or CORS proxy
- Shareable URLs (`?symbol=ETHUSDT&tf=4h`)

## Hosting shape

`npm run build` emits `dist/`. `vite.config.ts` sets `base: "./"` so the same files work at a domain root or on a GitHub Pages project path (`/opentradingview/`).

A tiny backend is unnecessary for v1 because the chosen API is public and CORS-enabled. If a later source blocks browser calls, add a free serverless proxy rather than a paid always-on server.

## Legal / product boundaries

- Do not copy TradingView’s proprietary UI, assets, or trademarks. Factual comparison is fine.
- Market data is displayed live from the provider; this project is not a data vendor.
- Provider terms can forbid redistribution or third-party apps. v1 documents the source and leaves a human review task before treating a public deployment as production.
