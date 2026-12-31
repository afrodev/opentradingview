import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { keyStatus, loadSecrets } from "../server/env";
import {
  buildAggsUrl,
  buildContinuousSeries,
  futuresWindow,
  mapMassiveBar,
  MassiveClient,
  requireMassiveKey,
  toNanoseconds,
} from "../server/massive";
import { isFuturesSymbol, isSafeSymbol, isStockSymbol } from "../src/symbols";
import type { SessionCandle } from "../server/massive";

function bar(date: string, close: number, time = `${date}T00:00:00Z`): SessionCandle {
  return {
    time: Math.floor(Date.parse(time) / 1000),
    open: close,
    high: close,
    low: close,
    close,
    volume: 10,
    sessionDate: date,
  };
}

describe("futures symbols", () => {
  it("treats NQ as futures, not as a stock", () => {
    expect(isFuturesSymbol("NQ")).toBe(true);
    expect(isStockSymbol("NQ")).toBe(false);
    expect(isSafeSymbol("NQ")).toBe(true);
    expect(isStockSymbol("AAPL")).toBe(true);
    expect(isFuturesSymbol("CL")).toBe(true);
  });
});

describe("Massive key loading", () => {
  it("reads MASSIVE_API_KEY from .env.local and reports only whether it exists", () => {
    const root = mkdtempSync(join(tmpdir(), "otv-massive-env-"));
    writeFileSync(join(root, ".env"), "MASSIVE_API_KEY=from-env\n");
    writeFileSync(join(root, ".env.local"), "MASSIVE_API_KEY=from-local\n");
    const secrets = loadSecrets(root);
    expect(secrets.massiveKey).toBe("from-local");
    expect(keyStatus(secrets)).toEqual({ stocksReady: false, futuresReady: true });
    expect(JSON.stringify(keyStatus(secrets))).not.toContain("from-local");
  });

  it("reports futures as not ready when the key is absent", () => {
    const root = mkdtempSync(join(tmpdir(), "otv-massive-empty-"));
    expect(keyStatus(loadSecrets(root)).futuresReady).toBe(false);
  });
});

describe("futures window", () => {
  it("ends 8 hours ago and starts about 2 years earlier", () => {
    const now = new Date("2026-12-31T18:00:00Z");
    const { start, end } = futuresWindow(now);
    expect(now.getTime() - end.getTime()).toBe(8 * 60 * 60 * 1000);
    expect(end.getTime() - start.getTime()).toBe(2 * 365 * 24 * 60 * 60 * 1000);
  });
});

describe("Massive request URLs", () => {
  it("asks for a contract ticker and keeps the key out of the unsigned URL", () => {
    const start = new Date("2025-01-01T00:00:00Z");
    const end = new Date("2026-12-31T10:00:00Z");
    const url = buildAggsUrl("NQH7", "1h", start, end);
    expect(url).toContain("/futures/v1/aggs/NQH7");
    expect(url).toContain("resolution=1hour");
    expect(url).toContain(`window_start.lt=${toNanoseconds(end)}`);
    expect(url).not.toContain("/aggs/NQ?");
    expect(url).not.toContain("apiKey");
  });
});

describe("continuous roll", () => {
  it("rolls 8 days before last trade and back-adjusts the earlier close", () => {
    const contracts = [
      { ticker: "NQU6", lastTradeDate: "2026-09-18" },
      { ticker: "NQZ6", lastTradeDate: "2026-12-18" },
    ];
    const series = buildContinuousSeries(
      contracts,
      new Map([
        ["NQU6", [bar("2026-09-09", 100), bar("2026-09-10", 101)]],
        ["NQZ6", [bar("2026-09-10", 111), bar("2026-09-11", 112)]],
      ]),
    );
    expect(series.map((candle) => candle.close)).toEqual([111, 111, 112]);
  });

  it("keeps every intraday bar from the front contract", () => {
    const series = buildContinuousSeries(
      [{ ticker: "NQZ6", lastTradeDate: "2026-12-18" }],
      new Map([
        [
          "NQZ6",
          [bar("2026-09-11", 110, "2026-09-10T22:00:00Z"), bar("2026-09-11", 111, "2026-09-10T23:00:00Z")],
        ],
      ]),
    );
    expect(series).toHaveLength(2);
    expect(series.map((candle) => candle.close)).toEqual([110, 111]);
  });
});

describe("Massive client", () => {
  it("refuses to download when the key is missing", async () => {
    expect(() => requireMassiveKey("")).toThrow(/key is missing/);
    const client = new MassiveClient("");
    await expect(client.downloadContinuous("NQ", "1d")).rejects.toThrow(/key is missing/);
  });

  it("waits between requests so Futures Basic stays under 5 calls a minute", async () => {
    const sleeps: number[] = [];
    let now = 0;
    const fetchImpl: typeof fetch = async () =>
      new Response(JSON.stringify({ results: [] }), { status: 200 });
    const client = new MassiveClient(
      "test-key",
      fetchImpl,
      async (ms) => {
        sleeps.push(ms);
        now += ms;
      },
      () => now,
    );
    await client.listContracts("NQ", new Date("2026-09-01T00:00:00Z"), new Date("2026-09-02T00:00:00Z"));
    expect(sleeps.length).toBeGreaterThan(0);
    expect(sleeps.every((ms) => ms >= 12_000)).toBe(true);
  });

  it("builds a continuous series from mocked contract and bar responses", async () => {
    const calls: string[] = [];
    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      calls.push(url.replace(/apiKey=[^&]+/, "apiKey=redacted"));
      expect(url).toContain("apiKey=test-key");
      expect(url).not.toContain("/aggs/NQ?");
      if (url.includes("/futures/v1/contracts")) {
        return new Response(
          JSON.stringify({
            results: [
              { ticker: "NQU6", last_trade_date: "2026-09-18" },
              { ticker: "NQZ6", last_trade_date: "2026-12-18" },
              { ticker: "NQU6-NQZ6", last_trade_date: "2026-09-18" },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes("/aggs/NQU6")) {
        return new Response(
          JSON.stringify({
            results: [
              {
                open: 100,
                high: 100,
                low: 100,
                close: 100,
                volume: 5,
                session_end_date: "2026-09-09",
                window_start: Date.parse("2026-09-08T00:00:00Z") * 1_000_000,
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          results: [
            {
              open: 110,
              high: 110,
              low: 110,
              close: 110,
              volume: 8,
              session_end_date: "2026-09-11",
              window_start: Date.parse("2026-09-10T00:00:00Z") * 1_000_000,
            },
            {
              open: 111,
              high: 111,
              low: 111,
              close: 111,
              volume: 9,
              window_start: Date.parse("2026-09-10T01:00:00Z") * 1_000_000,
            },
          ],
        }),
        { status: 200 },
      );
    };

    const client = new MassiveClient("test-key", fetchImpl, async () => undefined, () => 0);
    const result = await client.downloadContinuous("NQ", "1h", new Date("2026-09-20T18:00:00Z"));
    expect(result.contracts).toEqual(["NQU6", "NQZ6"]);
    expect(result.candles.map((candle) => candle.close)).toEqual([110, 110, 111]);
    expect(calls.some((url) => url.includes("/contracts"))).toBe(true);
    expect(calls.some((url) => url.includes("/aggs/NQU6"))).toBe(true);
    expect(
      mapMassiveBar({
        open: 1,
        high: 1,
        low: 1,
        close: 1,
        volume: 1,
        window_start: 1_700_000_000_000_000_000,
      }).time,
    ).toBe(1_700_000_000);
  });
});
