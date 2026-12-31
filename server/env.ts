import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export interface ServerSecrets {
  alpacaKeyId: string;
  alpacaSecret: string;
  massiveKey: string;
}

export function parseEnvFile(text: string): Record<string, string> {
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

function readEnvFile(path: string): Record<string, string> {
  try {
    return parseEnvFile(readFileSync(path, "utf8"));
  } catch {
    return {};
  }
}

/** Keys stay on the server. The browser never receives their values. */
export function loadSecrets(root = process.cwd()): ServerSecrets {
  const fileValues = {
    ...readEnvFile(resolve(root, ".env")),
    ...readEnvFile(resolve(root, ".env.local")),
  };
  const read = (...names: string[]) => {
    for (const name of names) {
      const value = process.env[name] || fileValues[name] || "";
      if (value) return value;
    }
    return "";
  };
  return {
    alpacaKeyId: read("ALPACA_API_KEY_ID", "APCA_API_KEY_ID"),
    alpacaSecret: read("ALPACA_API_SECRET_KEY", "APCA_API_SECRET_KEY"),
    massiveKey: read("MASSIVE_API_KEY"),
  };
}

export function keyStatus(secrets: ServerSecrets) {
  const alpacaReady = Boolean(secrets.alpacaKeyId && secrets.alpacaSecret);
  const massiveReady = Boolean(secrets.massiveKey);
  return {
    stocksReady: alpacaReady || massiveReady,
    futuresReady: massiveReady,
    alpacaReady,
    massiveReady,
    stockSource: alpacaReady ? "alpaca-sip" : massiveReady ? "massive-stocks" : null,
  };
}
