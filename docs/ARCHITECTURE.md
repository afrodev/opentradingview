# Architecture

OpenTradingView is a static single-page app. The browser loads HTML/JS/CSS, then fetches public candles itself. There is no application server, database, or API key.

## Overview

```
┌─────────────┐     static files      ┌──────────────────────┐
│ GitHub Pages│ ───────────────────►  │ Browser (Vite SPA)   │
│ or any CDN  │                       │  UI + Lightweight    │
└─────────────┘                       │  Charts + indicators │
                                      └──────────┬───────────┘
                         HTTPS GET, no key       │        WSS, no key
                                                 ▼
                                      ┌──────────────────────┐
                                      │ data-api.binance.    │
                                      │ vision  /api/v3      │
                                      │ klines, ticker,      │
                                      │ exchangeInfo         │
                                      └──────────────────────┘
                                      ┌──────────────────────┐
                                      │ data-stream.binance. │
                                      │ vision  kline stream │
                                      └──────────────────────┘

Watchlist, last symbol, timeframe, indicator toggles, and per-symbol drawings live in localStorage.
The current symbol and timeframe are also written to `?symbol=&tf=` so a chart can be shared.
```

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| App | Vite + TypeScript, no UI framework | Small static build, easy GitHub Pages hosting |
| Chart | `lightweight-charts` 5.x (Apache-2.0) | Candles, volume, extra panes, free to use |
| Data | Binance spot REST + public websocket | Public OHLCV, symbol list, live klines, no key |
| Persistence | `localStorage` + URL query | Watchlist and drawings without accounts; shareable links |
| Tests | Vitest | Indicator math and Binance kline mapping |

## Data flow

1. **Boot.** Read `?symbol=` and `?tf=` if present, otherwise restore from `localStorage`. Load the spot symbol list (`/exchangeInfo`), fetch 500 klines and a 24h ticker for the active symbol, and fetch 24h tickers for watchlist rows.
2. **Search.** Filter the cached symbol list in the browser. No extra search API.
3. **Chart.** Map Binance kline arrays to `{ time, open, high, low, close, volume }`. Time is converted from milliseconds to UTC seconds for Lightweight Charts.
4. **Live updates.** After the REST snapshot, subscribe to `wss://data-stream.binance.vision/ws/<symbol>@kline_<interval>`. Each tick updates the current candle. If the socket fails, the UI shows **Polling** and REST reloads the chart every 30 seconds.
5. **Indicators.** SMA, EMA, RSI, MACD, and Bollinger Bands are computed in the browser from the close series.
6. **Drawings.** Horizontal lines are Lightweight Charts price lines. Trend lines are a canvas primitive. Both are stored per symbol in `localStorage`.
7. **Watchlist.** Add/remove writes `opentradingview.watchlist.v1` in `localStorage`. Watchlist quotes still refresh over REST about every 30 seconds.

Main modules:

- `src/data/binance.ts` — REST client and kline mapping
- `src/data/stream.ts` — public kline websocket with reconnect
- `src/indicators.ts` — SMA, EMA, Wilder RSI, MACD, Bollinger Bands
- `src/chart.ts` — Lightweight Charts panes, live candle updates, drawings
- `src/drawings.ts` — per-symbol drawing persistence
- `src/url.ts` — shareable query params
- `src/watchlist.ts` — local watchlist
- `src/main.ts` — layout, search, timeframe/indicator/drawing controls

## Shipped vs later

**Shipped**

- Crypto spot symbols from Binance
- Candles, volume, six timeframes
- SMA, EMA, RSI, MACD, Bollinger Bands
- Live websocket candles with REST fallback
- Shareable symbol/timeframe URLs
- Trend line and horizontal line drawings
- Local watchlist
- Static hosting

**Later**

- Stocks and other asset classes, once a free source with acceptable terms is chosen
- Fallback data source when Binance is geo-blocked, after a terms review
- Per-indicator settings, more drawing tools, multi-chart layouts
- Optional backend only if a future data source needs a key or CORS proxy

## Hosting shape

`npm run build` emits `dist/`. `vite.config.ts` sets `base: "./"` so the same files work at a domain root or on a GitHub Pages project path (`/opentradingview/`). Query params work on either path.

A tiny backend is unnecessary because the chosen APIs are public and usable from the browser. If a later source blocks browser calls, add a free serverless proxy rather than a paid always-on server.

## Legal / product boundaries

- Do not copy TradingView’s proprietary UI, assets, or trademarks. Factual comparison is fine.
- Market data is displayed live from the provider; this project is not a data vendor.
- Provider terms can forbid redistribution or third-party apps. The repo documents the source and leaves a human review task before treating a public deployment as production.
