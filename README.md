# OpenTradingView

Open-source, chart-first app for local crypto history, paper trading, and small backtests. Pick a symbol and timeframe, chart candles, and run a backtest on your own machine. History loads automatically.

This project is **public and open source under the MIT license**. See [LICENSE](LICENSE).

It is an independent project. It is not affiliated with, endorsed by, or a clone of TradingView. Charts are drawn with [TradingView Lightweight Charts](https://github.com/tradingview/lightweight-charts) (Apache-2.0). The UI, assets, and trademarks of TradingView are not used.

Hosting is parked. The current target is **localhost only**.

## What it does

- Localhost server plus the chart UI
- Search crypto spot symbols (`BTCUSDT`, `ETHUSDT`, …)
- Search and chart US stocks and ETFs such as `AAPL` after Alpaca keys or `MASSIVE_API_KEY` are present on the server. If both are missing, the stock row stays disabled. The app does not invent stock prices.
- Search and chart `NQ`, `ES`, and a few other CME roots after `MASSIVE_API_KEY` is present. Without the key, NQ stays disabled and says to put `MASSIVE_API_KEY` in `.env.local`.
- Optional Massive forex (`EURUSD`) and index (`I:SPX`) when the Massive key is present
- Candlestick chart with volume
- Timeframes: 1m, 5m, 15m, 1h, 4h, 1d
- Indicators: SMA 20/50, EMA 12/26, RSI 14, MACD, Bollinger Bands
- Live candle updates from Binance public websockets, with 30s REST polling as fallback
- Shareable URLs: `?symbol=ETHUSDT&tf=4h`
- Drawings: horizontal line, trend line, and rectangle, saved locally per symbol
- Watchlist saved in `localStorage`
- Quiet local bar cache on disk under `data/` (gitignored). Chart and backtest load history themselves.
- CSV or zip import for a file you already own
- Paper trading: market buy and sell, cash, position, and an order blotter. No broker and no live orders.
- Backtest: SMA 20/50 crossover. Pick a symbol and timeframe, click **Run backtest**, and the server fetches history if the cache is short. The signal is read on the close and filled on the next open.

## Run locally

Need Node.js 20+ and `unzip`.

```bash
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). The UI talks to the localhost server on `127.0.0.1:8787`.

Crypto needs no API key:

1. Leave the symbol on `BTCUSDT` and the timeframe on `1h`.
2. The chart loads Binance public klines on its own.
3. Click **Run backtest**.

For stocks, put Alpaca keys or `MASSIVE_API_KEY` in local `.env.local` or `.env`, then restart `npm run dev`. Alpaca SIP is used when those keys exist. If only Massive is present, stocks load from Massive consolidated aggregates, not IEX-only volume.

For NQ and other CME roots, put `MASSIVE_API_KEY` in `.env.local` and restart. The app resolves the current front contract (`NQH7` and so on) and charts that contract. Continuous Massive futures are not available yet, so rolls are not stitched into one series.

```bash
npm test
npm run build
npm start
```

`npm start` serves the built UI and the API together at [http://127.0.0.1:8787](http://127.0.0.1:8787).

## Keys

No API key is required for crypto.

Keys stay on the server. Put them in gitignored `.env.local` or `.env`. The server accepts `ALPACA_API_KEY_ID` / `ALPACA_API_SECRET_KEY`, Alpaca's usual `APCA_API_KEY_ID` / `APCA_API_SECRET_KEY`, and `MASSIVE_API_KEY`. The browser never receives key values. Do not commit `.env`, `.env.local`, or market-data files. Do not paste keys into chat.

Signup for Massive: [https://massive.com/dashboard/signup](https://massive.com/dashboard/signup). Copy the key from [https://massive.com/dashboard/keys](https://massive.com/dashboard/keys).

```bash
# ALPACA_API_KEY_ID=
# ALPACA_API_SECRET_KEY=
# APCA_API_KEY_ID=
# APCA_API_SECRET_KEY=
# MASSIVE_API_KEY=
```

## Data sources

Personal local backtesting only. This repo does not bundle market data.

| Source | What we use | Auth | Notes |
| --- | --- | --- | --- |
| Binance public REST on `https://data-api.binance.vision` | Recent `klines`, ticker, `exchangeInfo` | None | Default crypto history for chart and backtest. `https://api.binance.com` returns HTTP 451 from some regions, so the app uses the market-data host. |
| [Binance Vision](https://data.binance.vision/) | Monthly and daily spot kline zips | None | Used only if public klines are still short. Spot files from 2025 onward use microsecond timestamps. |
| Binance websocket on `wss://data-stream.binance.vision` | `<symbol>@kline_<interval>` | None | Live chart updates. Falls back to REST polling. |
| User CSV or zip | OHLC rows you already have | None | Optional import. Stays on disk in `data/`. |
| [Alpaca Basic](https://docs.alpaca.markets/docs/about-market-data-api) | SIP stock and ETF bars | Key and secret, server only | Preferred stock path when Alpaca keys exist. `feed=sip`. Historical `end` is at least 15 minutes old. IEX-only volume is not used. |
| [Massive](https://massive.com/docs/llms.txt) | Stock, futures, forex, and index OHLC bars | `MASSIVE_API_KEY`, server only | Stocks if Alpaca is absent. Futures contracts via `/futures/v1/aggs/{ticker}` after resolving the front contract. Free Basic is 5 requests/minute per unpaid asset class. |

### Sources considered and not used

- **Coinbase, Kraken, Yahoo, Stooq:** out of scope for this project.
- **CoinGecko / GeckoTerminal keyless API:** too tight a shared rate limit for charts, and OHLC has no volume.

Binance public market data is governed by Binance’s terms. Review those terms before any public deployment. See [docs/TODO.md](docs/TODO.md).

## Hosting

Parked. Use localhost. Older static-hosting notes are still in [docs/HOSTING.md](docs/HOSTING.md). Do not publish a public multi-user app that redistributes licensed market data.

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## License

MIT. See [LICENSE](LICENSE).

Lightweight Charts is Apache-2.0 and is a dependency, not vendored UI. Market data remains subject to the upstream provider’s terms.
