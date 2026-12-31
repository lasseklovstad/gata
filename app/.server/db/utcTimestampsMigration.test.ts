import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterEach, beforeEach, expect, it } from "vitest";

import { migrateDatabase } from "db/migrateDatabase";

let folder: string;
beforeEach(() => {
   folder = mkdtempSync(path.join(tmpdir(), "gata-migrations-"));
});
afterEach(() => rmSync(folder, { recursive: true }));

/** @returns a folder with the migrations up to and including the given one */
const getMigrationsUntil = (lastIndex: number) => {
   const target = path.join(folder, lastIndex.toString());
   cpSync("migrations", target, { recursive: true });
   const journalPath = path.join(target, "meta/_journal.json");
   const journal = JSON.parse(readFileSync(journalPath, "utf8")) as { entries: { idx: number }[] };
   journal.entries = journal.entries.filter(({ idx }) => idx <= lastIndex);
   writeFileSync(journalPath, JSON.stringify(journal));
   return target;
};

const createOldDatabase = () => {
   const db = drizzle({ connection: { source: ":memory:" } });
   migrateDatabase(db, getMigrationsUntil(22));
   db.$client.exec(`
      INSERT INTO gata_user (id, primary_external_user_id, name, picture) VALUES ('kari', 'kari', 'Kari', '');
      INSERT INTO external_user (id, name, email, last_seen) VALUES ('kari', 'Kari', 'kari@example.com', '2023-02-03T04:05:06.123456');
      INSERT INTO gata_report (id, last_modified_by, title, type, created_date, last_modified_date)
         VALUES ('report', 'Kari', 'Vedtekter', 0, '2020-03-01T10:00:00Z', '2026-06-01 12:00:00+02:00');
      INSERT INTO cloudinary_image (cloud_id, cloud_url, width, height, uploaded_at) VALUES ('image', '/image', 1, 1, '2026-06-01 10:00:00');
      INSERT INTO report_files (report_id, file_id) VALUES ('report', 'image');
      INSERT INTO messages (id, user_id, message, date_time) VALUES (1, 'kari', 'Hei', '2026-06-01 10:00:00'), (2, 'kari', 'Svar', '2026-06-01 11:00:00');
      INSERT INTO message_replies (message_id, reply_id) VALUES (1, 2);
      INSERT INTO message_likes (message_id, user_id, type) VALUES (1, 'kari', 'heart');
      INSERT INTO gata_event (id, title, description) VALUES (1, 'Hyttetur', '');
      INSERT INTO event_messages (event_id, message_id) VALUES (1, 1);
      INSERT INTO user_timeline_event (id, user_id, event_type, event_date, created_at, created_by)
         VALUES ('home', 'kari', 'home', '2020-01-01', '2026-01-02 03:04:05', 'kari');
      INSERT INTO responsibility (id, name, description) VALUES ('grill', 'Grill', '');
      INSERT INTO responsibility_year (id, user_id, responsibility_id, year) VALUES ('grill26', 'kari', 'grill', 2026);
      INSERT INTO responsibility_note (id, last_modified_by, last_modified_date, resonsibility_year_id)
         VALUES ('note', 'Kari', '2026-02-02 10:00:00', 'grill26');
      INSERT INTO poll (id, name, type, can_select_multiple, can_add_suggestions, is_anonymous, created_at)
         VALUES (1, 'Ny', 'text', 0, 0, 0, '2026-06-01 10:00:00'), (2, 'Gammel', 'text', 0, 0, 0, NULL);
   `);
   return db;
};

const REFERENCING_TABLES = ["message_replies", "message_likes", "event_messages", "report_files"];

it("adds the time zone to all points in time and keeps the rows that reference them", () => {
   const db = createOldDatabase();
   const read = (query: string) => db.$client.prepare(query).pluck().all();
   const countReferences = () => REFERENCING_TABLES.map((table) => read(`SELECT count(*) FROM ${table}`)[0]);
   expect(countReferences()).toEqual([1, 1, 1, 1]);

   migrateDatabase(db, getMigrationsUntil(23));

   expect(read("SELECT last_seen FROM external_user")).toEqual(["2023-02-03T04:05:06.123Z"]);
   expect(read("SELECT created_date FROM gata_report")).toEqual(["2020-03-01T10:00:00.000Z"]);
   expect(read("SELECT last_modified_date FROM gata_report")).toEqual(["2026-06-01T10:00:00.000Z"]);
   expect(read("SELECT date_time FROM messages ORDER BY id")).toEqual([
      "2026-06-01T10:00:00.000Z",
      "2026-06-01T11:00:00.000Z",
   ]);
   expect(read("SELECT created_at FROM user_timeline_event")).toEqual(["2026-01-02T03:04:05.000Z"]);
   expect(read("SELECT event_date FROM user_timeline_event")).toEqual(["2020-01-01"]);
   expect(read("SELECT last_modified_date FROM responsibility_note")).toEqual(["2026-02-02T10:00:00.000Z"]);
   expect(read("SELECT created_at FROM poll ORDER BY id")).toEqual(["2026-06-01T10:00:00.000Z", null]);
   expect(read("SELECT uploaded_at FROM cloudinary_image")).toEqual(["2026-06-01T10:00:00.000Z"]);

   expect(countReferences()).toEqual([1, 1, 1, 1]);
   expect(db.$client.pragma("foreign_key_check")).toEqual([]);
   expect(db.$client.pragma("foreign_keys", { simple: true })).toBe(1);

   // The triggers that delete a post and its replies
   db.$client.exec("DELETE FROM event_messages");
   expect(read("SELECT id FROM messages")).toEqual([]);
});

it("changes nothing when run with foreign keys on, since that would delete likes and replies", () => {
   const db = createOldDatabase();
   expect(() => migrate(db, { migrationsFolder: getMigrationsUntil(23) })).toThrow();
   expect(db.$client.prepare("SELECT date_time FROM messages WHERE id = 1").pluck().get()).toBe("2026-06-01 10:00:00");
   for (const table of REFERENCING_TABLES) {
      expect(db.$client.prepare(`SELECT count(*) FROM ${table}`).pluck().get()).toBe(1);
   }
});
