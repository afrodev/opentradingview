import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildSipBarsUrl,
  fetchSipBars,
  mapAlpacaBar,
  sipHistoryEnd,
} from "../server/alpaca";
import { keyStatus, loadSecrets } from "../server/env";
import { isCryptoSymbol, isSafeSymbol, isStockSymbol } from "../src/symbols";

describe("symbols", () => {
  it("separates crypto pairs from stock tickers", () => {
    expect(isCryptoSymbol("BTCUSDT")).toBe(true);
    expect(isStockSymbol("AAPL")).toBe(true);
    expect(isStockSymbol("BRK.B")).toBe(true);
    expect(isSafeSymbol("AAPL")).toBe(true);
    expect(isStockSymbol("BTCUSDT")).toBe(false);
  });
});

describe("loadSecrets", () => {
  it("reads Alpaca and APCA names from .env and .env.local without exposing values in status", () => {
    const root = mkdtempSync(join(tmpdir(), "otv-env-"));
    writeFileSync(join(root, ".env"), "APCA_API_KEY_ID=from-env\nAPCA_API_SECRET_KEY=secret-env\n");
    writeFileSync(
      join(root, ".env.local"),
      "ALPACA_API_KEY_ID=from-local\nALPACA_API_SECRET_KEY=secret-local\n",
    );
    const secrets = loadSecrets(root);
    expect(secrets.alpacaKeyId).toBe("from-local");
    expect(secrets.alpacaSecret).toBe("secret-local");
    expect(keyStatus(secrets)).toEqual({ stocksReady: true, futuresReady: false });
    expect(JSON.stringify(keyStatus(secrets))).not.toContain("secret-local");
  });

  it("reports stocks as not ready when keys are absent", () => {
    const root = mkdtempSync(join(tmpdir(), "otv-env-empty-"));
    expect(keyStatus(loadSecrets(root)).stocksReady).toBe(false);
  });
});

describe("SIP history request", () => {
  it("keeps end at least 15 minutes old and always asks for sip", () => {
    const now = new Date("2026-12-31T18:00:00.000Z");
    const end = sipHistoryEnd(now);
    expect(now.getTime() - end.getTime()).toBeGreaterThanOrEqual(15 * 60 * 1000);
    const url = buildSipBarsUrl("AAPL", "1h", new Date("2026-10-01T00:00:00.000Z"), end);
    expect(url).toContain("feed=sip");
    expect(url).not.toContain("feed=iex");
    expect(url).toContain("timeframe=1Hour");
    expect(url).toContain(encodeURIComponent(end.toISOString()).replace(/%3A/g, "%3A"));
    expect(new URL(url).searchParams.get("end")).toBe(end.toISOString());
  });

  it("maps a SIP bar and follows pagination with a mock fetch", async () => {
    const calls: string[] = [];
    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      calls.push(url);
      expect(url).toContain("feed=sip");
      expect(url).not.toContain("iex");
      const end = new URL(url).searchParams.get("end");
      expect(end).toBeTruthy();
      expect(Date.now() - Date.parse(end!)).toBeGreaterThanOrEqual(15 * 60 * 1000 - 1000);
      if (!url.includes("page_token=")) {
        return new Response(
          JSON.stringify({
            bars: [{ t: "2026-12-30T15:00:00Z", o: 10, h: 12, l: 9, c: 11, v: 1000 }],
            next_page_token: "page-2",
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          bars: [{ t: "2026-12-30T16:00:00Z", o: 11, h: 13, l: 10, c: 12, v: 1100 }],
          next_page_token: null,
        }),
        { status: 200 },
      );
    };

    const candles = await fetchSipBars(
      { alpacaKeyId: "key", alpacaSecret: "secret", massiveKey: "" },
      "AAPL",
      "1h",
      1,
      { now: new Date("2026-12-31T18:00:00.000Z"), fetchImpl },
    );
    expect(calls).toHaveLength(2);
    expect(candles).toEqual([
      mapAlpacaBar({ t: "2026-12-30T15:00:00Z", o: 10, h: 12, l: 9, c: 11, v: 1000 }),
      mapAlpacaBar({ t: "2026-12-30T16:00:00Z", o: 11, h: 13, l: 10, c: 12, v: 1100 }),
    ]);
  });

  it("refuses to fetch when keys are missing", async () => {
    await expect(
      fetchSipBars({ alpacaKeyId: "", alpacaSecret: "", massiveKey: "" }, "AAPL", "1d", 1),
    ).rejects.toThrow(/keys are missing/);
  });
});
