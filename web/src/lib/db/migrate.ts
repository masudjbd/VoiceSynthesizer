import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";

const dbFile = process.env.DATABASE_FILE ?? join(process.cwd(), "data", "voicesynth.db");
if (!existsSync(dirname(dbFile))) mkdirSync(dirname(dbFile), { recursive: true });

const sqlite = new Database(dbFile);
const db = drizzle(sqlite);

migrate(db, { migrationsFolder: join(process.cwd(), "drizzle") });
console.log(`migrated ${dbFile}`);
sqlite.close();
