import { describe, expect, it } from "vitest";
import { applyMarketOrder, emptyAccount } from "../src/paper";

describe("applyMarketOrder", () => {
  it("buys and then sells a paper position", () => {
    const bought = applyMarketOrder(emptyAccount(), {
      symbol: "BTCUSDT",
      side: "buy",
      qty: 0.1,
      price: 50_000,
      time: 1,
    });
    expect(bought.cash).toBe(5_000);
    expect(bought.positions[0]?.qty).toBe(0.1);

    const sold = applyMarketOrder(bought, {
      symbol: "BTCUSDT",
      side: "sell",
      qty: 0.1,
      price: 51_000,
      time: 2,
    });
    expect(sold.cash).toBe(10_100);
    expect(sold.positions).toHaveLength(0);
    expect(sold.orders).toHaveLength(2);
  });

  it("rejects a sell larger than the position", () => {
    expect(() =>
      applyMarketOrder(emptyAccount(), {
        symbol: "BTCUSDT",
        side: "sell",
        qty: 1,
        price: 50_000,
      }),
    ).toThrow(/open position/);
  });
});
