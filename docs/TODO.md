# Remaining work

The localhost chart, quiet bar cache, paper blotter, in-app backtester, Alpaca SIP stock path, and Massive history path are in place. The items below are what is left.

## Human tasks

These need the repo owner (accounts, keys, review, merge).

1. **Review Binance market-data and Vision terms** before treating any public deployment as production. Crypto history is for personal local backtesting only. Contact path noted by Binance staff: `data.licensing@binance.com`.
2. **Create Alpaca Basic keys** if you want SIP stock history, and put them in a local gitignored `.env.local`. Either `ALPACA_API_KEY_ID` / `ALPACA_API_SECRET_KEY` or `APCA_API_KEY_ID` / `APCA_API_SECRET_KEY` works. Do not paste keys into chat, issues, or the repo.
3. **Create a Massive account** at [https://massive.com/dashboard/signup](https://massive.com/dashboard/signup) and copy the key from [https://massive.com/dashboard/keys](https://massive.com/dashboard/keys). Put `MASSIVE_API_KEY` in local `.env.local`. The same key covers stocks, futures, forex, and indices on each product's Basic tier. Do not paste the key into chat, issues, or the repo.
4. **Review Massive, Alpaca, and CME terms** before any use beyond personal localhost backtesting. Individual Massive plans are personal. A multi-user host needs a business license.
5. **Review and merge** follow-up pull requests.
6. **Trademark / naming check** if the project will be promoted widely. The app is named OpenTradingView and must stay clearly unaffiliated with TradingView.
7. **Hosting stays parked.** GitHub Pages is not required for this localhost slice. Enabling Pages can wait.

## AI agent tasks

Implementation work a coding agent can do without new accounts, or after the human has placed keys in `.env.local` without sharing them.

1. Stitch or roll futures into a continuous series only after Massive ships continuous contracts, or with an explicit documented roll. Do not invent a continuous series from missing data.
2. Add fees and slippage to the backtester.
3. Per-indicator settings (periods, Bollinger width, MACD lengths).
4. Delete a single drawing, and add a ray if it stays small.
5. Keyboard shortcuts and a denser watchlist.
6. Accessibility pass: focus states, labels, and chart keyboard use.

Do not add Yahoo, Stooq, Coinbase, or Kraken as data sources. Do not backtest stocks on IEX-only volume. Do not fake NQ bars when `MASSIVE_API_KEY` is missing.
