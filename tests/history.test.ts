import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runSmaCrossBacktest } from "../src/backtest";
import { ensureHistory, MIN_BACKTEST_BARS } from "../server/history";
import { BarStore } from "../server/store";

function klineRows(count: number, start = 1_700_000_000_000): unknown[][] {
  return Array.from({ length: count }, (_, index) => {
    const close = 100 + (index % 20);
    return [start + index * 3_600_000, String(close), String(close + 1), String(close - 1), String(close), "10"];
  });
}

describe("ensureHistory", () => {
  it("fetches Binance public klines when the crypto cache is empty, then a backtest can run", async () => {
    const store = new BarStore(mkdtempSync(join(tmpdir(), "otv-hist-")));
    const calls: string[] = [];
    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      calls.push(url);
      expect(url).toContain("data-api.binance.vision");
      expect(url).toContain("BTCUSDT");
      return new Response(JSON.stringify(klineRows(80)), { status: 200 });
    };

    const history = await ensureHistory(
      store,
      { alpacaKeyId: "", alpacaSecret: "", massiveKey: "" },
      "BTCUSDT",
      "1h",
      { minBars: MIN_BACKTEST_BARS, fetchImpl, now: new Date(1_700_000_000_000 + 80 * 3_600_000) },
    );

    expect(history.fetched).toBe(true);
    expect(history.candles.length).toBeGreaterThanOrEqual(MIN_BACKTEST_BARS);
    expect(store.read("BTCUSDT", "1h")).toHaveLength(history.candles.length);
    expect(calls.length).toBeGreaterThan(0);

    const result = runSmaCrossBacktest(history.candles);
    expect(result.bars).toBe(history.candles.length);
    expect(result.equity).toHaveLength(history.candles.length);
  });

  it("does not invent NQ bars when MASSIVE_API_KEY is missing", async () => {
    const store = new BarStore(mkdtempSync(join(tmpdir(), "otv-nq-")));
    await expect(
      ensureHistory(store, { alpacaKeyId: "", alpacaSecret: "", massiveKey: "" }, "NQ", "1h", {
        fetchImpl: async () => {
          throw new Error("NQ must not hit the network without a Massive key");
        },
      }),
    ).rejects.toThrow(/MASSIVE_API_KEY/);
    expect(store.read("NQ", "1h")).toEqual([]);
  });

  it("uses Massive for stocks when only MASSIVE_API_KEY is present", async () => {
    const store = new BarStore(mkdtempSync(join(tmpdir(), "otv-stock-")));
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      expect(url).toContain("api.massive.com");
      expect(url).toContain("/v2/aggs/ticker/AAPL/");
      expect(url).not.toContain("iex");
      expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer test-key");
      const results = Array.from({ length: 80 }, (_, index) => ({
        t: 1_700_000_000_000 + index * 3_600_000,
        o: 10,
        h: 11,
        l: 9,
        c: 10.5,
        v: 1000,
      }));
      return new Response(JSON.stringify({ results }), { status: 200 });
    };

    const history = await ensureHistory(
      store,
      { alpacaKeyId: "", alpacaSecret: "", massiveKey: "test-key" },
      "AAPL",
      "1h",
      { fetchImpl, now: new Date(1_700_000_000_000 + 80 * 3_600_000) },
    );
    expect(history.source).toBe("massive-stocks");
    expect(history.candles.length).toBe(80);
  });
});
