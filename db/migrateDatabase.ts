import type { Database } from "better-sqlite3";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";

type DatabaseWithClient = BetterSQLite3Database<Record<string, unknown>> & { $client: Database };

/**
 * Many schema changes in SQLite need the table to be dropped and made again. With foreign keys on, that also deletes
 * every row that references it with "on delete cascade". The migrations run in a transaction, where SQLite ignores
 * "PRAGMA foreign_keys", so it must be turned off here.
 */
export const migrateDatabase = (db: DatabaseWithClient, migrationsFolder: string) => {
   db.$client.pragma("foreign_keys = OFF");
   migrate(db, { migrationsFolder });
   db.$client.pragma("foreign_keys = ON");
};
