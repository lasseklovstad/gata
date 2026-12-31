import { drizzle } from "drizzle-orm/better-sqlite3";

import { getDateInNorway } from "~/utils/date.utils";

import { migrateDatabase } from "./migrateDatabase";
import * as schema from "./schema";

if (!process.env.APP_DATABASE_URL) {
   // SQLite would use a temporary database, so everything seems to work until the data is gone
   throw new Error("APP_DATABASE_URL is not set");
}

export const db = drizzle({ connection: { source: process.env.APP_DATABASE_URL }, schema });

migrateDatabase(db, "migrations");

// SQLite doesn't know about time zones other than UTC and the one the server runs in
db.$client.function("date_in_norway", { deterministic: true }, (timestamp) =>
   typeof timestamp === "string" ? getDateInNorway(new Date(timestamp)) : null
);
