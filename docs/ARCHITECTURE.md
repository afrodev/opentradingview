# Architecture

OpenTradingView now runs as a localhost app. The browser loads the Vite UI, and a small Node server owns downloads, the bar store, paper trading, and backtests. There is still no paid service and no key in the frontend.

## Overview

```
┌──────────────────────┐     /api      ┌─────────────────────────┐
│ Browser (Vite SPA)   │ ────────────► │ Localhost server        │
│  chart, drawings,    │               │  127.0.0.1:8787         │
│  paper blotter,      │               │  reads .env/.env.local  │
│  backtest results    │               └───────────┬─────────────┘
└──────────┬───────────┘                           │
           │ live candles                          │ Vision zips, public klines
           ▼                                       ▼
┌──────────────────────┐               ┌─────────────────────────┐
│ data-stream.binance. │               │ data.binance.vision     │
│ vision               │               │ data-api.binance.vision │
└──────────────────────┘               └───────────┬─────────────┘
                                                   ▼
                                       ┌─────────────────────────┐
                                       │ data/  gitignored       │
                                       │  bars/<SYMBOL>/<tf>.json│
                                       │  paper.json             │
                                       └─────────────────────────┘
```

`npm run dev` starts the server and Vite. Vite proxies `/api` to the server. `npm start` serves `dist/` and the API from the same localhost process.

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| UI | Vite + TypeScript, no UI framework | Same chart app as before |
| Chart | `lightweight-charts` 5.x (Apache-2.0) | Candles, volume, panes, drawings |
| Server | Node `http` + `tsx` | Local downloads, disk store, paper fills, backtests |
| History | Binance Vision spot zips + public kline updater | Keyless crypto history for personal local backtests |
| Secrets | gitignored `.env` and `.env.local`, server only | Alpaca and Massive keys never enter the bundle |
| Stocks | Alpaca Basic SIP bars | Full-market history, with `end` at least 15 minutes old |
| Futures | Massive Futures Basic contract bars | 2 years, 8-hour delay, 5 requests a minute, rolled in the app |
| Persistence | `data/` on disk, plus `localStorage` for UI prefs | Bars and paper account stay on the machine |
| Tests | Vitest | Indicators, kline mapping, CSV parse, paper fills, backtest |

## Data flow

1. **Boot.** The UI loads crypto symbols from Binance, asks the server for local bars, and falls back to the public kline feed if the store is empty.
2. **Download.** Crypto `POST /api/download` fetches Vision files, then public klines. Stock downloads call Alpaca `GET /v2/stocks/{symbol}/bars` with `feed=sip` and an `end` at least 15 minutes old. Futures downloads list Massive contracts, fetch `/futures/v1/aggs/{contract}`, and write a rolled continuous series. Crypto and stocks merge into `data/bars/<SYMBOL>/<tf>.json`. A futures download replaces that series, because a later roll changes the back-adjustment.
3. **Import.** `POST /api/import` accepts a user-owned CSV or zip and merges the same OHLC shape.
4. **Chart.** Local bars win when they exist. Live websocket ticks still update the current candle.
5. **Paper trading.** Crypto market orders fill at the public last price. Stock and futures paper orders fill at the last local bar close. Cash, position, and orders live in `data/paper.json`. This is not a broker.
6. **Backtest.** `POST /api/backtest` runs an SMA 20/50 crossover on the local bars only. The cross is detected on the close. The fill is the next bar’s open. Equity is marked at each close.
7. **Search.** Crypto symbols come from Binance `exchangeInfo`. With Alpaca keys, stock search uses the server asset list. Without keys, the stock row stays disabled and says the keys are missing. With a Massive key, NQ and the other listed futures roots are searchable. Without that key, the futures row stays disabled and says the key is missing. The server reports only whether keys are present, never the values.
8. **Drawings.** Horizontal lines are price lines. Trend lines and rectangles are a canvas primitive. Both stay in `localStorage`.

Main modules:

- `server/index.ts` — localhost API and optional static UI
- `server/vision.ts` — Vision download and public kline update
- `server/store.ts` — disk bar store
- `server/env.ts` — server-only `.env` and `.env.local` reader
- `server/alpaca.ts` — SIP bar requests, 15-minute end clamp, asset search
- `server/massive.ts` — Massive contract listing, paced bar requests, continuous roll
- `src/klines.ts` — CSV parse, timestamp units, merge
- `src/paper.ts` — paper account rules
- `src/backtest.ts` — SMA crossover backtest
- `src/chart.ts` — Lightweight Charts panes and drawings
- `src/main.ts` — chart UI, download, paper blotter, backtest panel

## Futures roll

Massive has no continuous NQ series. The app builds one:

1. List single contracts with `GET /futures/v1/contracts?product_code=NQ&date=YYYY-MM-DD&active=true`. Dates before 2025-03-12 have a null `type`, so combo tickers are dropped by shape instead of `type=single`.
2. Keep contracts that can be the front month in the delayed 2-year window.
3. Download each of those contract tickers. Do not request bars for `NQ` or `NQ1!`.
4. For each session, use the nearest contract whose last trade date is more than 8 calendar days later. If that contract has no bar, use the next later contract that does.
5. Back-adjust earlier prices by the close gap at each roll.
6. Requests stay at least 12.1 seconds apart, under the Basic limit of 5 a minute. The history window ends 8 hours ago.

Alpaca and Massive keys belong in `.env.local` or `.env` and are read only by the server.

## Shipped vs later

**Shipped**

- Localhost server and chart UI
- Local gitignored bar store
- Binance Vision download, public kline update, CSV/zip import
- Paper market orders and blotter
- Small SMA backtest with trades and equity
- Crypto search
- Alpaca SIP stock history, search, charting, paper fills, and backtests when keys are present
- Disabled stock row when Alpaca keys are missing
- Disabled NQ row when the Massive key is missing
- Massive futures history, continuous roll, charting, paper fills, and backtests when the key is present
- Horizontal line, trend line, rectangle

**Later**

- More strategies, fees, and slippage
- Per-indicator settings and more drawing tools

## Hosting shape

Hosting is parked. The app is meant to run on localhost. A static GitHub Pages build cannot download Vision files or keep a disk bar store, so it is not the current target.

## Legal / product boundaries

- Do not copy TradingView’s proprietary UI, assets, or trademarks. Factual comparison is fine.
- Downloaded bars are for personal local backtesting. Do not commit them or republish them.
- Do not commit API keys.
- Provider terms can forbid redistribution. The repo documents the source and leaves a human review task.
