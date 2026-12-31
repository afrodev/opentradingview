import type { Drawing } from "./types";

const STORAGE_KEY = "opentradingview.drawings.v1";

type DrawingStore = Record<string, Drawing[]>;

function readStore(): DrawingStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as DrawingStore;
  } catch {
    return {};
  }
}

function isDrawing(value: unknown): value is Drawing {
  if (!value || typeof value !== "object") return false;
  const item = value as Drawing;
  if (item.type === "hline") {
    return typeof item.id === "string" && Number.isFinite(item.price);
  }
  if (item.type === "trend" || item.type === "rect") {
    return (
      typeof item.id === "string" &&
      Number.isFinite(item.t1) &&
      Number.isFinite(item.p1) &&
      Number.isFinite(item.t2) &&
      Number.isFinite(item.p2)
    );
  }
  return false;
}

export function loadDrawings(symbol: string): Drawing[] {
  const store = readStore();
  const rows = store[symbol.toUpperCase()];
  if (!Array.isArray(rows)) return [];
  return rows.filter(isDrawing);
}

export function saveDrawings(symbol: string, drawings: Drawing[]): void {
  const store = readStore();
  store[symbol.toUpperCase()] = drawings;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

export function newDrawingId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
