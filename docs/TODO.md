# Remaining work

v1 is a usable static crypto chart. The items below are what is left.

## Human tasks

These need the repo owner (accounts, keys, domain, review, merge, publishing).

1. **Review Binance market-data terms** before treating a public deployment as production, especially if the site will carry ads, donations, or paid features. Public display of exchange data can need a separate licence. Contact path noted by Binance staff: `data.licensing@binance.com`.
2. **Enable GitHub Pages** for `afrodev/opentradingview`: Settings → Pages → Source: GitHub Actions. The v1 agent could not do this (`403 Resource not accessible by integration`). After enabling, re-run the **Deploy GitHub Pages** workflow. Expected URL: `https://afrodev.github.io/opentradingview/`.
3. **Custom domain** (optional): buy/configure DNS and set it in GitHub Pages. Not required for v1.
4. **Optional API keys later**: a CoinGecko Demo key, or a stock-data key, if v2 adds those sources. Put secrets in the host’s env (GitHub Actions / Cloudflare Pages), never in the static bundle unless the key is designed to be public.
5. **Review and merge** follow-up pull requests.
6. **Publishing**: announce the repo, set the GitHub description/homepage, and decide whether the live Pages URL is the public demo.
7. **Trademark / naming check** if the project will be promoted widely. The app is named OpenTradingView and must stay clearly unaffiliated with TradingView.

## AI agent tasks

Implementation work a coding agent can do without new accounts.

1. Shareable URLs for symbol and timeframe.
2. Websocket updates (`data-stream.binance.vision`) so the last candle moves without a 30s poll.
3. More indicators (MACD, Bollinger Bands) and per-indicator settings.
4. Drawing tools (trend line, horizontal line) stored locally.
5. Fallback data source when Binance is geo-blocked for a visitor, after a terms review.
6. Stock symbols, once a free source with acceptable terms is chosen.
7. Keyboard shortcuts and a denser watchlist (sparkline, 24h volume).
8. Basic automated tests for indicator math and Binance response mapping.
9. Accessibility pass: focus states, labels, and chart keyboard use.
10. Optional PWA install for the static site.
