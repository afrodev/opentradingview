import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export interface ServerSecrets {
  alpacaKeyId: string;
  alpacaSecret: string;
  massiveKey: string;
}

function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

/** Keys stay on the server. The browser never receives their values. */
export function loadSecrets(root = process.cwd()): ServerSecrets {
  let fileValues: Record<string, string> = {};
  try {
    fileValues = parseEnvFile(readFileSync(resolve(root, ".env"), "utf8"));
  } catch {
    // .env is optional until stock and futures keys exist.
  }
  const read = (name: string) => process.env[name] || fileValues[name] || "";
  return {
    alpacaKeyId: read("ALPACA_API_KEY_ID"),
    alpacaSecret: read("ALPACA_API_SECRET_KEY"),
    massiveKey: read("MASSIVE_API_KEY"),
  };
}

export function keyStatus(secrets: ServerSecrets) {
  return {
    stocksReady: Boolean(secrets.alpacaKeyId && secrets.alpacaSecret),
    futuresReady: Boolean(secrets.massiveKey),
  };
}
