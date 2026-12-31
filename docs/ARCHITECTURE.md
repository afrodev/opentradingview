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
| Secrets | gitignored `.env` and `.env.local`, server only | Alpaca keys never enter the bundle |
| Stocks | Alpaca Basic SIP bars | Full-market history, with `end` at least 15 minutes old |
| Persistence | `data/` on disk, plus `localStorage` for UI prefs | Bars and paper account stay on the machine |
| Tests | Vitest | Indicators, kline mapping, CSV parse, paper fills, backtest |

## Data flow

1. **Boot.** The UI loads crypto symbols from Binance, asks the server for local bars, and falls back to the public kline feed if the store is empty.
2. **Download.** Crypto `POST /api/download` fetches Vision files, then public klines. Stock downloads call Alpaca `GET /v2/stocks/{symbol}/bars` with `feed=sip` and an `end` at least 15 minutes old. Both merge into `data/bars/<SYMBOL>/<tf>.json`.
3. **Import.** `POST /api/import` accepts a user-owned CSV or zip and merges the same OHLC shape.
4. **Chart.** Local bars win when they exist. Live websocket ticks still update the current candle.
5. **Paper trading.** Crypto market orders fill at the public last price. Stock paper orders fill at the last local SIP bar close. Cash, position, and orders live in `data/paper.json`. This is not a broker.
6. **Backtest.** `POST /api/backtest` runs an SMA 20/50 crossover on the local bars only. The cross is detected on the close. The fill is the next bar’s open. Equity is marked at each close.
7. **Search.** Crypto symbols come from Binance `exchangeInfo`. With Alpaca keys, stock search uses the server asset list. Without keys, the stock row stays disabled and says the keys are missing. NQ stays disabled until a Massive key exists. The server reports only whether keys are present, never the values.
8. **Drawings.** Horizontal lines are price lines. Trend lines and rectangles are a canvas primitive. Both stay in `localStorage`.

Main modules:

- `server/index.ts` — localhost API and optional static UI
- `server/vision.ts` — Vision download and public kline update
- `server/store.ts` — disk bar store
- `server/env.ts` — server-only `.env` and `.env.local` reader
- `server/alpaca.ts` — SIP bar requests, 15-minute end clamp, asset search
- `src/klines.ts` — CSV parse, timestamp units, merge
- `src/paper.ts` — paper account rules
- `src/backtest.ts` — SMA crossover backtest
- `src/chart.ts` — Lightweight Charts panes and drawings
- `src/main.ts` — chart UI, download, paper blotter, backtest panel

## Data plan, not built yet

- NQ and CME futures: Massive Futures Basic, 2 years, roll contracts in the app.
- Do not use Yahoo, Stooq, Coinbase, or Kraken.

Alpaca keys belong in `.env.local` or `.env` and are read only by the server. Massive keys, later, use the same files.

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
- Disabled NQ row until a Massive key exists
- Horizontal line, trend line, rectangle

**Later**

- Massive futures history and contract rolls after keys exist
- More strategies, fees, and slippage
- Per-indicator settings and more drawing tools

## Hosting shape

Hosting is parked. The app is meant to run on localhost. A static GitHub Pages build cannot download Vision files or keep a disk bar store, so it is not the current target.

## Legal / product boundaries

- Do not copy TradingView’s proprietary UI, assets, or trademarks. Factual comparison is fine.
- Downloaded bars are for personal local backtesting. Do not commit them or republish them.
- Do not commit API keys.
- Provider terms can forbid redistribution. The repo documents the source and leaves a human review task.
