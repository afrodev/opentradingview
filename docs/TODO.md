# Remaining work

The localhost chart, bar store, paper blotter, and small backtester are in place. The items below are what is left.

## Human tasks

These need the repo owner (accounts, keys, review, merge).

1. **Review Binance market-data and Vision terms** before treating any public deployment as production. This slice uses Vision and public klines for personal local backtesting only. Contact path noted by Binance staff: `data.licensing@binance.com`.
2. **Create an Alpaca account and Basic keys later**, when stock history is ready to wire. Use Alpaca Basic, SIP history, and end requests at least 15 minutes old. Put `ALPACA_API_KEY_ID` and `ALPACA_API_SECRET_KEY` in a local gitignored `.env`. Do not paste keys into chat, issues, or the repo.
3. **Create a Massive account and Futures Basic key later**, when NQ and CME history is ready to wire. Plan for 2 years of history, with contract rolls in the app. Put `MASSIVE_API_KEY` in the same local `.env`. Do not paste the key into chat, issues, or the repo.
4. **Review and merge** follow-up pull requests.
5. **Trademark / naming check** if the project will be promoted widely. The app is named OpenTradingView and must stay clearly unaffiliated with TradingView.
6. **Hosting stays parked.** GitHub Pages is not required for this localhost slice. Enabling Pages can wait.

## AI agent tasks

Implementation work a coding agent can do without new accounts, or after the human has placed keys in `.env` without sharing them.

1. Wire Alpaca Basic stock history on the server after the keys exist in `.env`. SIP history, end at least 15 minutes old. Do not fake stock bars before that.
2. Wire Massive Futures Basic for NQ and other CME contracts after the key exists in `.env`. Keep 2 years locally and roll contracts in the app. Do not fake NQ bars before that.
3. Add fees and slippage to the backtester.
4. Per-indicator settings (periods, Bollinger width, MACD lengths).
5. Delete a single drawing, and add a ray if it stays small.
6. Keyboard shortcuts and a denser watchlist.
7. Accessibility pass: focus states, labels, and chart keyboard use.

Do not add Yahoo, Stooq, Coinbase, or Kraken as data sources.
