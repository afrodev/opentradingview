import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";
import { runSmaCrossBacktest } from "../src/backtest";
import { parseKlineCsv } from "../src/klines";
import { applyMarketOrder, emptyAccount } from "../src/paper";
import { isCryptoSymbol, isFuturesSymbol, isSafeSymbol, isStockSymbol } from "../src/symbols";
import { TIMEFRAMES, type SymbolInfo, type Timeframe } from "../src/types";
import { fetchSipBars, fetchStockAssets, requireAlpacaKeys, searchStockAssets } from "./alpaca";
import { keyStatus, loadSecrets } from "./env";
import { MassiveClient, requireMassiveKey } from "./massive";
import { PaperStore } from "./paper-store";
import { BarStore } from "./store";
import {
  downloadVisionHistory,
  fetchLastPrice,
  fetchRecentKlines,
  unzipFirstCsv,
} from "./vision";

const ROOT = process.cwd();
const DATA_DIR = resolve(ROOT, "data");
const DIST_DIR = resolve(ROOT, "dist");
const HOST = "127.0.0.1";
const PORT = Number(process.env.PORT || 8787);
const serveStatic = process.argv.includes("--static");

const secrets = loadSecrets(ROOT);
const bars = new BarStore(DATA_DIR);
const paper = new PaperStore(DATA_DIR);
const massive = new MassiveClient(secrets.massiveKey);
let stockAssets: SymbolInfo[] | null = null;

function requireFuturesKey(): void {
  requireMassiveKey(secrets.massiveKey);
}

async function downloadFutures(symbol: string, timeframe: Timeframe) {
  requireFuturesKey();
  const downloaded = await massive.downloadContinuous(symbol, timeframe);
  const candles = bars.write(symbol, timeframe, downloaded.candles);
  return { candles, contracts: downloaded.contracts };
}

async function stockSymbolList(): Promise<SymbolInfo[]> {
  requireAlpacaKeys(secrets);
  if (!stockAssets) stockAssets = await fetchStockAssets(secrets);
  return stockAssets;
}

function lastLocalClose(symbol: string): number | null {
  for (const timeframe of ["1h", "1d", "15m", "5m", "1m", "4h"] as Timeframe[]) {
    const candles = bars.read(symbol, timeframe);
    const close = candles[candles.length - 1]?.close;
    if (close && close > 0) return close;
  }
  return null;
}

function send(res: ServerResponse, status: number, body: unknown, type = "application/json"): void {
  const payload = type === "application/json" ? JSON.stringify(body) : String(body);
  res.writeHead(status, {
    "content-type": `${type}; charset=utf-8`,
    "cache-control": "no-store",
  });
  res.end(payload);
}

function readBody(req: IncomingMessage, limit = 32 * 1024 * 1024): Promise<Buffer> {
  return new Promise((resolveBody, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("Upload is too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolveBody(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function parseTimeframe(value: string | null): Timeframe {
  if (value && TIMEFRAMES.includes(value as Timeframe)) return value as Timeframe;
  throw new Error("Timeframe must be one of 1m, 5m, 15m, 1h, 4h, 1d.");
}

function parseSymbol(value: string | null): string {
  const symbol = (value || "").trim().toUpperCase();
  if (!isSafeSymbol(symbol)) {
    throw new Error("Symbol must be a crypto pair such as BTCUSDT, a stock ticker such as AAPL, or a futures root such as NQ.");
  }
  return symbol;
}

async function handleApi(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  if (req.method === "GET" && url.pathname === "/api/health") {
    send(res, 200, { ok: true, ...keyStatus(secrets) });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/config") {
    send(res, 200, {
      localhostOnly: true,
      ...keyStatus(secrets),
      stocks: keyStatus(secrets).stocksReady
        ? "Alpaca Basic SIP history is available. Requests end at least 15 minutes ago."
        : "Alpaca keys are missing. Put them in local .env.local.",
      futures: keyStatus(secrets).futuresReady
        ? "Massive Futures Basic is available. History is delayed 8 hours, reaches back 2 years, and NQ is a rolled continuous series."
        : "Massive key is missing. Put MASSIVE_API_KEY in local .env.local.",
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/symbols") {
    if (!keyStatus(secrets).stocksReady) {
      send(res, 200, { stocksReady: false, symbols: [], error: "Alpaca keys are missing." });
      return;
    }
    const symbols = searchStockAssets(await stockSymbolList(), url.searchParams.get("q") || "");
    send(res, 200, { stocksReady: true, symbols });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/store") {
    send(res, 200, { series: bars.list() });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/bars") {
    const symbol = parseSymbol(url.searchParams.get("symbol"));
    const timeframe = parseTimeframe(url.searchParams.get("tf"));
    if (isFuturesSymbol(symbol)) requireFuturesKey();
    const candles = bars.read(symbol, timeframe);
    send(res, 200, { symbol, timeframe, candles });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/download") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}") as {
      symbol?: string;
      timeframe?: string;
      months?: number;
    };
    const symbol = parseSymbol(body.symbol ?? null);
    const timeframe = parseTimeframe(body.timeframe ?? null);
    const months = Math.min(Math.max(Number(body.months) || 3, 1), 24);
    if (isStockSymbol(symbol)) {
      const incoming = await fetchSipBars(secrets, symbol, timeframe, months);
      if (!incoming.length) throw new Error(`Alpaca returned no SIP bars for ${symbol}.`);
      const candles = bars.merge(symbol, timeframe, incoming);
      send(res, 200, {
        symbol,
        timeframe,
        source: "alpaca-sip",
        files: 0,
        bars: candles.length,
        from: candles[0]?.time ?? null,
        to: candles[candles.length - 1]?.time ?? null,
      });
      return;
    }
    if (isFuturesSymbol(symbol)) {
      const downloaded = await downloadFutures(symbol, timeframe);
      send(res, 200, {
        symbol,
        timeframe,
        source: "massive-continuous",
        files: downloaded.contracts.length,
        bars: downloaded.candles.length,
        from: downloaded.candles[0]?.time ?? null,
        to: downloaded.candles[downloaded.candles.length - 1]?.time ?? null,
      });
      return;
    }
    if (!isCryptoSymbol(symbol)) throw new Error("Unsupported symbol.");
    const downloaded = await downloadVisionHistory(symbol, timeframe, months);
    const recent = await fetchRecentKlines(symbol, timeframe);
    const candles = bars.merge(symbol, timeframe, [...downloaded.candles, ...recent]);
    send(res, 200, {
      symbol,
      timeframe,
      source: "binance",
      files: downloaded.files,
      bars: candles.length,
      from: candles[0]?.time ?? null,
      to: candles[candles.length - 1]?.time ?? null,
    });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/update") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}") as {
      symbol?: string;
      timeframe?: string;
    };
    const symbol = parseSymbol(body.symbol ?? null);
    const timeframe = parseTimeframe(body.timeframe ?? null);
    if (isStockSymbol(symbol)) {
      const incoming = await fetchSipBars(secrets, symbol, timeframe, 1);
      const candles = bars.merge(symbol, timeframe, incoming);
      send(res, 200, { symbol, timeframe, source: "alpaca-sip", bars: candles.length });
      return;
    }
    if (isFuturesSymbol(symbol)) {
      const downloaded = await downloadFutures(symbol, timeframe);
      send(res, 200, {
        symbol,
        timeframe,
        source: "massive-continuous",
        bars: downloaded.candles.length,
      });
      return;
    }
    if (!isCryptoSymbol(symbol)) throw new Error("Unsupported symbol.");
    const recent = await fetchRecentKlines(symbol, timeframe);
    const candles = bars.merge(symbol, timeframe, recent);
    send(res, 200, { symbol, timeframe, bars: candles.length });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/import") {
    const symbol = parseSymbol(url.searchParams.get("symbol"));
    const timeframe = parseTimeframe(url.searchParams.get("tf"));
    if (isFuturesSymbol(symbol)) requireFuturesKey();
    const filename = (url.searchParams.get("name") || "upload.csv").toLowerCase();
    const bytes = await readBody(req);
    const text = filename.endsWith(".zip") ? unzipFirstCsv(bytes) : bytes.toString("utf8");
    const incoming = parseKlineCsv(text);
    if (!incoming.length) throw new Error("No OHLC rows found in that file.");
    const candles = bars.merge(symbol, timeframe, incoming);
    send(res, 200, { symbol, timeframe, imported: incoming.length, bars: candles.length });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/paper") {
    send(res, 200, paper.read());
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/paper/reset") {
    send(res, 200, paper.write(emptyAccount()));
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/paper/order") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}") as {
      symbol?: string;
      side?: string;
      qty?: number;
    };
    const symbol = parseSymbol(body.symbol ?? null);
    if (body.side !== "buy" && body.side !== "sell") throw new Error("Side must be buy or sell.");
    let price: number;
    if (isStockSymbol(symbol) || isFuturesSymbol(symbol)) {
      if (isFuturesSymbol(symbol)) requireFuturesKey();
      const local = lastLocalClose(symbol);
      if (!local) {
        throw new Error(
          isFuturesSymbol(symbol)
            ? `No local futures bars for ${symbol}. Download history first.`
            : `No local SIP bars for ${symbol}. Download history first.`,
        );
      }
      price = local;
    } else {
      try {
        price = await fetchLastPrice(symbol);
      } catch {
        const local = lastLocalClose(symbol);
        if (!local) throw new Error(`No fill price for ${symbol}. Download history or check the network.`);
        price = local;
      }
    }
    const next = applyMarketOrder(paper.read(), {
      symbol,
      side: body.side,
      qty: Number(body.qty),
      price,
    });
    send(res, 200, paper.write(next));
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/backtest") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}") as {
      symbol?: string;
      timeframe?: string;
    };
    const symbol = parseSymbol(body.symbol ?? null);
    const timeframe = parseTimeframe(body.timeframe ?? null);
    if (isFuturesSymbol(symbol)) requireFuturesKey();
    const candles = bars.read(symbol, timeframe);
    if (candles.length < 60) {
      throw new Error("Download or import at least 60 local bars before running a backtest.");
    }
    send(res, 200, { symbol, timeframe, ...runSmaCrossBacktest(candles) });
    return;
  }

  send(res, 404, { error: "Unknown API route." });
}

const MIME: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".json": "application/json",
};

function serveFile(res: ServerResponse, file: string): void {
  const type = MIME[extname(file)] || "application/octet-stream";
  res.writeHead(200, { "content-type": type });
  res.end(readFileSync(file));
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${HOST}:${PORT}`);
    if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url);
      return;
    }
    if (!serveStatic) {
      send(res, 404, { error: "UI is served by Vite in development." });
      return;
    }
    const requested = normalize(url.pathname === "/" ? "/index.html" : url.pathname);
    const file = join(DIST_DIR, requested);
    if (!file.startsWith(DIST_DIR) || !existsSync(file) || !statSync(file).isFile()) {
      serveFile(res, join(DIST_DIR, "index.html"));
      return;
    }
    serveFile(res, file);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Server error.";
    send(res, 400, { error: message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`OpenTradingView server on http://${HOST}:${PORT}`);
});
