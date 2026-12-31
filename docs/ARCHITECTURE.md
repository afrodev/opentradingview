# Architecture

OpenTradingView runs as a localhost app. The browser loads the Vite UI, and a small Node server owns history fetches, the bar cache, paper trading, and backtests. There is still no paid service required for crypto, and no key in the frontend.

## Overview

```
┌──────────────────────┐     /api      ┌─────────────────────────┐
│ Browser (Vite SPA)   │ ────────────► │ Localhost server        │
│  chart, drawings,    │               │  127.0.0.1:8787         │
│  paper blotter,      │               │  reads .env/.env.local  │
│  backtest results    │               └───────────┬─────────────┘
└──────────┬───────────┘                           │
           │ live candles                          │ public klines, SIP, Massive
           ▼                                       ▼
┌──────────────────────┐               ┌─────────────────────────┐
│ data-stream.binance. │               │ data-api.binance.vision │
│ vision               │               │ data.alpaca.markets     │
└──────────────────────┘               │ api.massive.com         │
                                       └───────────┬─────────────┘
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
| Server | Node `http` + `tsx` | History ensure, disk cache, paper fills, backtests |
| Crypto history | Binance public klines, Vision if still short | Keyless crypto history for personal local backtests |
| Secrets | gitignored `.env` and `.env.local`, server only | Alpaca and Massive keys never enter the bundle |
| Stocks | Alpaca Basic SIP bars, or Massive aggregates | Consolidated history. IEX-only volume is not used |
| Futures | Massive contract bars | Front contract resolved from `/futures/v1/contracts` |
| Persistence | `data/` on disk, plus `localStorage` for UI prefs | Bars and paper account stay on the machine |
| Tests | Vitest | Indicators, kline mapping, Massive mapping, history ensure, paper fills, backtest |

## Data flow

1. **Boot.** The UI loads crypto symbols from Binance and asks the server for bars. The server fills a short cache before returning candles.
2. **History ensure.** `GET /api/bars` and `POST /api/backtest` call the same loader. Crypto uses Binance public klines, then Vision if needed. Stocks use Alpaca SIP when those keys exist, otherwise Massive. Futures, `EURUSD`, and `I:SPX` use Massive. Bars merge into `data/bars/<SYMBOL>/<tf>.json`.
3. **Import.** `POST /api/import` accepts a user-owned CSV or zip and merges the same OHLC shape. Import is optional.
4. **Chart.** Chart and backtest read the same cached bars. Live websocket ticks still update the current crypto candle.
5. **Paper trading.** Crypto market orders fill at the public last price. Other symbols fill at the last cached close after history is ensured. Cash, position, and orders live in `data/paper.json`. This is not a broker.
6. **Backtest.** `POST /api/backtest` ensures at least 60 bars, then runs an SMA 20/50 crossover. The cross is detected on the close. The fill is the next bar’s open. Equity is marked at each close.
7. **Search.** Crypto symbols come from Binance `exchangeInfo`. Stocks appear when Alpaca or Massive keys exist. NQ and other CME roots appear when `MASSIVE_API_KEY` exists. Without that key, NQ stays disabled and says to put the key in `.env.local`. The server reports only whether keys are present, never the values.
8. **Futures rolls.** Massive continuous contracts are not available yet. `NQ` resolves to the nearest active contract and charts that contract only. When the front month changes, the cache is replaced rather than stitched.
9. **Drawings.** Horizontal lines are price lines. Trend lines and rectangles are a canvas primitive. Both stay in `localStorage`.

Main modules:

- `server/index.ts` — localhost API and optional static UI
- `server/history.ts` — auto-fetch history for chart and backtest
- `server/vision.ts` — public kline update and Vision fallback
- `server/store.ts` — disk bar cache
- `server/env.ts` — server-only `.env` and `.env.local` reader
- `server/alpaca.ts` — SIP bar requests, 15-minute end clamp, asset search
- `server/massive.ts` — Massive REST wrapper, bar mapping, front-contract lookup
- `src/klines.ts` — CSV parse, timestamp units, merge
- `src/paper.ts` — paper account rules
- `src/backtest.ts` — SMA crossover backtest
- `src/chart.ts` — Lightweight Charts panes and drawings
- `src/main.ts` — chart UI, paper blotter, backtest panel

## Data plan

- Crypto chart and backtest work with no key.
- Stocks work with Alpaca SIP, or with Massive if only `MASSIVE_API_KEY` is present.
- NQ and other CME roots need `MASSIVE_API_KEY`. Basic futures history is 2 years and 8-hour delayed.
- Do not use Yahoo, Stooq, Coinbase, or Kraken.

Alpaca and Massive keys belong in `.env.local` or `.env` and are read only by the server.

## Shipped vs later

**Shipped**

- Localhost server and chart UI
- Automatic history load for chart and backtest
- Quiet gitignored bar cache
- CSV/zip import
- Paper market orders and blotter
- Small SMA backtest with trades and equity
- Crypto search, chart, and backtest with no API key
- Alpaca SIP stock history when Alpaca keys are present
- Massive stocks when only the Massive key is present
- Massive futures front-contract chart and backtest when the key is present
- Disabled NQ row until a Massive key exists
- Horizontal line, trend line, rectangle

**Later**

- Stitched continuous futures after Massive ships that series, or an explicit roll model
- More strategies, fees, and slippage
- Per-indicator settings and more drawing tools

## Hosting shape

Hosting is parked. The app is meant to run on localhost. A static GitHub Pages build cannot keep a disk bar cache or hold server-only keys, so it is not the current target. Do not host licensed Massive, Alpaca, or Binance history for other people.

## Legal / product boundaries

- Do not copy TradingView’s proprietary UI, assets, or trademarks. Factual comparison is fine.
- Cached bars are for personal local backtesting. Do not commit them or republish them.
- Do not commit API keys.
- Provider terms can forbid redistribution. The repo documents the source and leaves a human review task.
