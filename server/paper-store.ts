import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { emptyAccount, type PaperAccount } from "../src/paper";

export class PaperStore {
  private readonly file: string;

  constructor(root: string) {
    this.file = join(root, "paper.json");
    mkdirSync(dirname(this.file), { recursive: true });
  }

  read(): PaperAccount {
    if (!existsSync(this.file)) return emptyAccount();
    try {
      const parsed = JSON.parse(readFileSync(this.file, "utf8")) as PaperAccount;
      if (!parsed || !Array.isArray(parsed.positions) || !Array.isArray(parsed.orders)) {
        return emptyAccount();
      }
      return parsed;
    } catch {
      return emptyAccount();
    }
  }

  write(account: PaperAccount): PaperAccount {
    writeFileSync(this.file, JSON.stringify(account, null, 2));
    return account;
  }
}
