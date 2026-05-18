import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import * as schema from "./schema";

const dbFile = process.env.DATABASE_FILE ?? join(process.cwd(), "data", "voicesynth.db");

if (!existsSync(dirname(dbFile))) {
  mkdirSync(dirname(dbFile), { recursive: true });
}

const sqlite = new Database(dbFile);
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");

export const db = drizzle(sqlite, { schema });
export { schema };
