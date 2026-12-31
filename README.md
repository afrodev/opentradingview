# OpenTradingView

Open-source, chart-first crypto charting app. Pick a spot symbol, switch timeframes, overlay indicators, draw on the chart, and keep a local watchlist.

This project is **public and open source under the MIT license**. See [LICENSE](LICENSE).

It is an independent project. It is not affiliated with, endorsed by, or a clone of TradingView. Charts are drawn with [TradingView Lightweight Charts](https://github.com/tradingview/lightweight-charts) (Apache-2.0). The UI, assets, and trademarks of TradingView are not used.

## What it does

- Search or pick a Binance spot symbol (`BTCUSDT`, `ETHUSDT`, …)
- Candlestick chart with volume
- Timeframes: 1m, 5m, 15m, 1h, 4h, 1d
- Indicators: SMA 20/50, EMA 12/26, RSI 14, MACD, Bollinger Bands
- Live candle updates from Binance public websockets, with 30s REST polling as fallback
- Shareable URLs: `?symbol=ETHUSDT&tf=4h`
- Trend lines and horizontal lines, saved locally per symbol
- Watchlist saved in `localStorage`
- Dark, chart-first layout that runs as a static site

Stocks and accounts are later work. See [docs/TODO.md](docs/TODO.md).

## Run locally

Need Node.js 20+.

```bash
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). The chart should load real `BTCUSDT` candles from Binance’s public market-data API. No API key is required.

```bash
npm test
npm run build
npm run preview
```

## Data sources

The browser talks to Binance public market data. There is no backend and no secret.

| Source | What we use | Auth | CORS / proxy | Limits |
| --- | --- | --- | --- | --- |
| [Binance Spot REST](https://developers.binance.com/en/docs/products/spot/faqs/market_data_only) on `https://data-api.binance.vision` | `GET /api/v3/klines`, `/ticker/24hr`, `/exchangeInfo` | None | `Access-Control-Allow-Origin: *`. Call it directly from the page. Do **not** send these requests through a shared CORS proxy; Binance often answers those with 403. | Weight-based, about 6,000 request weight per minute per IP. `klines` max 1000 candles per call (the app asks for 500). Used for the initial load, watchlist quotes, and as a fallback if the websocket drops. |
| Binance websocket on `wss://data-stream.binance.vision` | `<symbol>@kline_<interval>` | None | Browser WebSocket, no CORS proxy | Public stream, no key. Updates about every 2 seconds. Connections can drop; the app reconnects and falls back to REST polling. |

Notes:

- `https://api.binance.com` returns HTTP 451 from some regions, including this project’s US cloud VM. The app uses the documented market-data-only hosts `data-api.binance.vision` and `data-stream.binance.vision` instead.
- Each visitor’s browser calls Binance directly, so Binance rate limits and geographic rules apply to that visitor.
- Empty intervals are omitted by the exchange; Lightweight Charts just plots the candles that exist.
- Binance public market data is governed by Binance’s API / market-data terms. This repo does not redistribute a data feed. Review those terms before a public production launch, especially if the site will be commercial. See [docs/TODO.md](docs/TODO.md).

### Sources considered and not used

- **Coinbase Exchange public API**: CORS works and needs no key, but [Coinbase Market Data Terms](https://www.coinbase.com/legal/market_data) limit use to personal/research purposes and forbid building an app for other end users.
- **Kraken public OHLC**: no key, but Kraken’s terms restrict third-party apps and redistribution without consent. OHLC history is also capped at about 720 candles.
- **CoinGecko / GeckoTerminal keyless API**: terms allow building apps with attribution, but the shared keyless limit is only a few calls per minute, which is too tight for a watchlist plus chart refresh. CoinGecko OHLC also has no volume and coarse auto-granularity.
- **Stocks (Yahoo, Stooq, paid vendors)**: unofficial Yahoo endpoints have CORS and terms problems; usable free stock APIs usually need a key. Left for later.

## Hosting

The app is a static Vite build. The fastest free path is GitHub Pages. Exact steps are in [docs/HOSTING.md](docs/HOSTING.md). The repo owner still needs to enable Pages once; the deploy workflow is already on `main`.

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## License

MIT. See [LICENSE](LICENSE).

Lightweight Charts is Apache-2.0 and is a dependency, not vendored UI. Market data remains subject to the upstream provider’s terms.
