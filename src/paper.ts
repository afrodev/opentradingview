export interface PaperOrder {
  id: string;
  time: number;
  symbol: string;
  side: "buy" | "sell";
  qty: number;
  price: number;
  status: "filled";
}

export interface PaperPosition {
  symbol: string;
  qty: number;
  avgPrice: number;
}

export interface PaperAccount {
  cash: number;
  positions: PaperPosition[];
  orders: PaperOrder[];
}

export const STARTING_CASH = 10_000;

export function emptyAccount(): PaperAccount {
  return { cash: STARTING_CASH, positions: [], orders: [] };
}

export function applyMarketOrder(
  account: PaperAccount,
  order: { symbol: string; side: "buy" | "sell"; qty: number; price: number; time?: number },
): PaperAccount {
  const symbol = order.symbol.toUpperCase();
  const qty = order.qty;
  const price = order.price;
  if (!Number.isFinite(qty) || qty <= 0) throw new Error("Quantity must be greater than 0.");
  if (!Number.isFinite(price) || price <= 0) throw new Error("No fill price is available.");

  const positions = account.positions.map((item) => ({ ...item }));
  const existing = positions.find((item) => item.symbol === symbol);
  const notional = qty * price;

  if (order.side === "buy") {
    if (notional > account.cash + 1e-9) throw new Error("Not enough paper cash for that buy.");
    if (existing) {
      const nextQty = existing.qty + qty;
      existing.avgPrice = (existing.avgPrice * existing.qty + notional) / nextQty;
      existing.qty = nextQty;
    } else {
      positions.push({ symbol, qty, avgPrice: price });
    }
    return {
      cash: account.cash - notional,
      positions,
      orders: [filled(order, symbol, price), ...account.orders],
    };
  }

  if (!existing || existing.qty + 1e-12 < qty) {
    throw new Error("Paper account cannot sell more than the open position.");
  }
  existing.qty -= qty;
  const nextPositions = positions.filter((item) => item.qty > 1e-12);
  return {
    cash: account.cash + notional,
    positions: nextPositions,
    orders: [filled(order, symbol, price), ...account.orders],
  };
}

function filled(
  order: { side: "buy" | "sell"; qty: number; time?: number },
  symbol: string,
  price: number,
): PaperOrder {
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    time: order.time ?? Math.floor(Date.now() / 1000),
    symbol,
    side: order.side,
    qty: order.qty,
    price,
    status: "filled",
  };
}
