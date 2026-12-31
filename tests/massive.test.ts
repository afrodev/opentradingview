import { describe, expect, it } from "vitest";
import {
  buildContractsUrl,
  buildCustomBarsUrl,
  buildFuturesAggsUrl,
  fetchCustomBars,
  fetchFuturesBars,
  mapFuturesAgg,
  mapMassiveAgg,
  pickFrontContract,
  resolveFrontContract,
} from "../server/massive";

describe("Massive mapping", () => {
  it("maps a stock aggregate with millisecond timestamps", () => {
    expect(
      mapMassiveAgg({ t: 1_704_067_200_000, o: 10, h: 12, l: 9, c: 11, v: 1000 }),
    ).toEqual({
      time: 1_704_067_200,
      open: 10,
      high: 12,
      low: 9,
      close: 11,
      volume: 1000,
    });
  });

  it("maps a futures aggregate with nanosecond window_start", () => {
    expect(
      mapFuturesAgg({
        window_start: 1_738_540_800_000_000_000,
        open: 2850.4,
        high: 2877.1,
        low: 2837.4,
        close: 2874.2,
        volume: 133127,
      }),
    ).toEqual({
      time: 1_738_540_800,
      open: 2850.4,
      high: 2877.1,
      low: 2837.4,
      close: 2874.2,
      volume: 133127,
    });
  });

  it("builds stock, futures, and contracts URLs without putting the key in the query", () => {
    const stock = buildCustomBarsUrl("AAPL", "1h", "2026-10-01", "2026-12-31");
    expect(stock).toContain("/v2/aggs/ticker/AAPL/range/1/hour/2026-10-01/2026-12-31");
    expect(stock).not.toContain("apiKey=");
    const futures = buildFuturesAggsUrl("NQH7", "1d", "2026-10-01", "2026-12-31");
    expect(futures).toContain("/futures/v1/aggs/NQH7");
    expect(futures).toContain("resolution=1session");
    const contracts = buildContractsUrl("NQ", "2026-12-31");
    expect(contracts).toContain("product_code=NQ");
    expect(contracts).toContain("active=true");
  });
});

describe("Massive fetch", () => {
  it("pages custom bars with a mock fetch and Bearer auth", async () => {
    const calls: string[] = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      calls.push(url);
      expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer test-key");
      expect(url).not.toContain("apiKey=");
      if (!url.includes("cursor=")) {
        return new Response(
          JSON.stringify({
            results: [{ t: 1_704_067_200_000, o: 10, h: 12, l: 9, c: 11, v: 5 }],
            next_url: "https://api.massive.com/v2/aggs/ticker/AAPL/range/1/day/2026-01-01/2026-01-03?cursor=page-2",
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          results: [{ t: 1_704_153_600_000, o: 11, h: 13, l: 10, c: 12, v: 6 }],
        }),
        { status: 200 },
      );
    };

    const candles = await fetchCustomBars(
      { alpacaKeyId: "", alpacaSecret: "", massiveKey: "test-key" },
      "AAPL",
      "1d",
      1,
      { now: new Date("2026-12-31T00:00:00.000Z"), fetchImpl },
    );
    expect(calls).toHaveLength(2);
    expect(candles).toHaveLength(2);
    expect(candles[0]?.close).toBe(11);
    expect(candles[1]?.close).toBe(12);
  });

  it("picks the nearest active front contract and does not invent a continuous ticker", async () => {
    expect(
      pickFrontContract(
        [
          { ticker: "NQZ6", active: true, last_trade_date: "2026-12-18", type: "single" },
          { ticker: "NQH7", active: true, last_trade_date: "2027-03-19", type: "single" },
        ],
        "2026-12-31",
      )?.ticker,
    ).toBe("NQH7");

    const fetchImpl: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          results: [
            { ticker: "NQH7", active: true, last_trade_date: "2027-03-19", type: "single" },
            { ticker: "NQM7", active: true, last_trade_date: "2027-06-18", type: "single" },
          ],
        }),
        { status: 200 },
      );
    await expect(
      resolveFrontContract(
        { alpacaKeyId: "", alpacaSecret: "", massiveKey: "test-key" },
        "NQ",
        { now: new Date("2026-12-31T00:00:00.000Z"), fetchImpl },
      ),
    ).resolves.toBe("NQH7");
  });

  it("maps futures bars from a mock fetch", async () => {
    const fetchImpl: typeof fetch = async (input) => {
      expect(String(input)).toContain("/futures/v1/aggs/NQH7");
      return new Response(
        JSON.stringify({
          results: [
            {
              window_start: 1_738_540_800_000_000_000,
              open: 21000,
              high: 21100,
              low: 20900,
              close: 21050,
              volume: 12,
            },
          ],
        }),
        { status: 200 },
      );
    };
    const candles = await fetchFuturesBars(
      { alpacaKeyId: "", alpacaSecret: "", massiveKey: "test-key" },
      "NQH7",
      "1h",
      1,
      { now: new Date("2026-12-31T00:00:00.000Z"), fetchImpl },
    );
    expect(candles).toEqual([
      { time: 1_738_540_800, open: 21000, high: 21100, low: 20900, close: 21050, volume: 12 },
    ]);
  });

  it("refuses Massive requests when the key is missing", async () => {
    await expect(
      fetchCustomBars({ alpacaKeyId: "", alpacaSecret: "", massiveKey: "" }, "AAPL", "1d", 1),
    ).rejects.toThrow(/MASSIVE_API_KEY/);
  });
});
