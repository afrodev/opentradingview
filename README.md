# OpenTradingView

Open-source, chart-first app for local crypto history, paper trading, and small backtests. Pick a spot symbol, chart candles, download bars to disk, and replay a simple strategy on your own machine.

This project is **public and open source under the MIT license**. See [LICENSE](LICENSE).

It is an independent project. It is not affiliated with, endorsed by, or a clone of TradingView. Charts are drawn with [TradingView Lightweight Charts](https://github.com/tradingview/lightweight-charts) (Apache-2.0). The UI, assets, and trademarks of TradingView are not used.

Hosting is parked. The current target is **localhost only**.

## What it does

- Localhost server plus the chart UI
- Search crypto spot symbols (`BTCUSDT`, `ETHUSDT`, …)
- Search and chart US stocks and ETFs such as `AAPL` after Alpaca keys are present on the server. If the keys are missing, the stock row stays disabled and says the keys are missing. The app does not invent stock prices.
- Search and chart NQ and other listed CME futures after `MASSIVE_API_KEY` is present on the server. If the key is missing, the futures row stays disabled and says the key is missing. The app does not invent futures prices.
- Candlestick chart with volume
- Timeframes: 1m, 5m, 15m, 1h, 4h, 1d
- Indicators: SMA 20/50, EMA 12/26, RSI 14, MACD, Bollinger Bands
- Live candle updates from Binance public websockets, with 30s REST polling as fallback
- Shareable URLs: `?symbol=ETHUSDT&tf=4h`
- Drawings: horizontal line, trend line, and rectangle, saved locally per symbol
- Watchlist saved in `localStorage`
- Local bar store on disk under `data/` (gitignored)
- Binance Vision download for crypto spot history, plus a public kline updater
- CSV or zip import for a file you already own
- Paper trading: market buy and sell, cash, position, and an order blotter. No broker and no live orders.
- Backtest: SMA 20/50 crossover on local bars. The signal is read on the close and filled on the next open.

## Run locally

Need Node.js 20+ and `unzip`.

```bash
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). The UI talks to the localhost server on `127.0.0.1:8787`.

To chart stored history:

1. Leave the symbol on `BTCUSDT` and the timeframe on `1h`.
2. Click **Download history**.
3. The chart reloads from the local bar store.

Then you can place a paper buy and sell, and click **Run backtest**.

For stocks, the server reads Alpaca keys from local `.env.local` or `.env`. After the keys are in place, restart `npm run dev`, search `AAPL`, and download or open the chart. Stock history is SIP, and each historical request ends at least 15 minutes ago. Paper fills and the backtester use those local stock bars.

For NQ, put `MASSIVE_API_KEY` in local `.env.local`, restart `npm run dev`, search `NQ`, and download or open the chart. Futures Basic history is delayed 8 hours and reaches back about 2 years. The first download can take several minutes because the free tier allows 5 requests a minute. Paper fills and the backtester use the local rolled futures bars.

```bash
npm test
npm run build
npm start
```

`npm start` serves the built UI and the API together at [http://127.0.0.1:8787](http://127.0.0.1:8787).

## Keys

No API key is required for crypto.

Stock and futures keys stay on the server. Put them in gitignored `.env.local` or `.env`. The server accepts `ALPACA_API_KEY_ID` / `ALPACA_API_SECRET_KEY`, Alpaca's usual `APCA_API_KEY_ID` / `APCA_API_SECRET_KEY`, and `MASSIVE_API_KEY`. The browser never receives key values. Do not commit `.env`, `.env.local`, or market-data files. Do not paste keys into chat.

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
| [Binance Vision](https://data.binance.vision/) | Monthly and daily spot kline zips | None | Downloaded by the localhost server into `data/`. Spot files from 2025 onward use microsecond timestamps. |
| Binance public REST on `https://data-api.binance.vision` | Recent `klines`, ticker, `exchangeInfo` | None | Used to update the local store and to fill paper orders. `https://api.binance.com` returns HTTP 451 from some regions, so the app uses the market-data host. |
| Binance websocket on `wss://data-stream.binance.vision` | `<symbol>@kline_<interval>` | None | Live chart updates. Falls back to REST polling. |
| User CSV or zip | OHLC rows you already have | None | Import stays on disk in `data/`. |
| [Alpaca Basic](https://docs.alpaca.markets/docs/about-market-data-api) | SIP stock and ETF bars | Key and secret, server only | `feed=sip`. Historical `end` is at least 15 minutes old. IEX-only volume is not used. Bars are stored in `data/`. |
| [Massive Futures Basic](https://massive.com/docs/rest/futures/aggregates) | CME contract bars for NQ, MNQ, ES, MES, YM, MYM, RTY, M2K, CL, MCL, GC, MGC, SI, HG, ZN, ZB, ZF, 6E, and 6J | Key, server only | About 2 years of delayed history. 5 requests a minute. No continuous ticker, so the app rolls contracts itself. `CL` here is crude oil futures. Bars are stored in `data/`. |

### Continuous futures roll

Massive has no continuous contract such as `NQ` or `NQ1!`. A request for those tickers returns no bars. The server lists single contracts, downloads each contract that can be the front month, and stores one rolled series under the product root.

Roll rule: the front contract is the nearest expiry whose last trade date is more than 8 calendar days after the session date. Massive notes that NQ volume often moves about 4 days before last trade, and that a volume comparison is the more precise switch. The free rate limit makes a per-session volume check expensive, so this app uses the fixed 8-day rule.

Joined contracts trade at different prices, so the stored series is back-adjusted: at each roll, earlier OHLC values are shifted by the close gap between the outgoing and incoming contracts. Raw contract jumps are not left in the chart. Paper fills use the last local rolled close.

Do not use Yahoo, Stooq, Coinbase, or Kraken as sources.

### Sources considered and not used

- **Coinbase, Kraken, Yahoo, Stooq:** out of scope for this project.
- **CoinGecko / GeckoTerminal keyless API:** too tight a shared rate limit for charts, and OHLC has no volume.

Binance public market data is governed by Binance’s terms. Review those terms before any public deployment. See [docs/TODO.md](docs/TODO.md).

## Hosting

Parked. Use localhost. Older static-hosting notes are still in [docs/HOSTING.md](docs/HOSTING.md).

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## License

MIT. See [LICENSE](LICENSE).

Lightweight Charts is Apache-2.0 and is a dependency, not vendored UI. Market data remains subject to the upstream provider’s terms.
