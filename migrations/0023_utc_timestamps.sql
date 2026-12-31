-- Stores all points in time as ISO 8601 in UTC, like 2026-06-01T10:00:00.000Z.
-- Dropping a table with foreign keys on also deletes the rows that reference it, like all likes and replies to messages.
-- This stops the migration if they are on. They can't be turned off here, see db/migrateDatabase.ts.
CREATE TABLE `__foreign_keys_must_be_off` (`foreign_keys` integer CHECK (`foreign_keys` = 0));--> statement-breakpoint
INSERT INTO `__foreign_keys_must_be_off` SELECT `foreign_keys` FROM pragma_foreign_keys;--> statement-breakpoint
DROP TABLE `__foreign_keys_must_be_off`;--> statement-breakpoint
CREATE TABLE `__new_gata_report` (
	`id` text PRIMARY KEY NOT NULL,
	`content` text,
	`created_date` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`last_modified_by` text NOT NULL,
	`last_modified_date` text NOT NULL,
	`title` text NOT NULL,
	`type` integer NOT NULL,
	`created_by` text,
	`is_deleted` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `gata_user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `__new_gata_report`("id", "content", "created_date", "description", "last_modified_by", "last_modified_date", "title", "type", "created_by", "is_deleted") SELECT "id", "content", strftime('%Y-%m-%dT%H:%M:%fZ', "created_date"), "description", "last_modified_by", strftime('%Y-%m-%dT%H:%M:%fZ', "last_modified_date"), "title", "type", "created_by", "is_deleted" FROM `gata_report`;--> statement-breakpoint
DROP TABLE `gata_report`;--> statement-breakpoint
ALTER TABLE `__new_gata_report` RENAME TO `gata_report`;--> statement-breakpoint
-- These triggers use messages, so it can't be replaced while they exist. They are made again below, unchanged from 0006.
DROP TRIGGER `delete_orphan_event_message`;--> statement-breakpoint
DROP TRIGGER `delete_orphan_message_replies`;--> statement-breakpoint
CREATE TABLE `__new_messages` (
	`id` integer PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`message` text NOT NULL,
	`date_time` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `gata_user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_messages`("id", "user_id", "message", "date_time") SELECT "id", "user_id", "message", strftime('%Y-%m-%dT%H:%M:%fZ', "date_time") FROM `messages`;--> statement-breakpoint
DROP TABLE `messages`;--> statement-breakpoint
ALTER TABLE `__new_messages` RENAME TO `messages`;--> statement-breakpoint
CREATE TRIGGER delete_orphan_event_message
AFTER DELETE ON event_messages
FOR EACH ROW
BEGIN
    DELETE FROM messages
    WHERE id = OLD.message_id;
END;
--> statement-breakpoint
CREATE TRIGGER delete_orphan_message_replies
AFTER DELETE ON message_replies
FOR EACH ROW
BEGIN
    DELETE FROM messages
    WHERE id = OLD.reply_id;
END;--> statement-breakpoint
CREATE TABLE `__new_responsibility_note` (
	`id` text PRIMARY KEY NOT NULL,
	`last_modified_by` text NOT NULL,
	`last_modified_date` text NOT NULL,
	`text` text DEFAULT '' NOT NULL,
	`resonsibility_year_id` text NOT NULL,
	FOREIGN KEY (`resonsibility_year_id`) REFERENCES `responsibility_year`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_responsibility_note`("id", "last_modified_by", "last_modified_date", "text", "resonsibility_year_id") SELECT "id", "last_modified_by", strftime('%Y-%m-%dT%H:%M:%fZ', "last_modified_date"), "text", "resonsibility_year_id" FROM `responsibility_note`;--> statement-breakpoint
DROP TABLE `responsibility_note`;--> statement-breakpoint
ALTER TABLE `__new_responsibility_note` RENAME TO `responsibility_note`;--> statement-breakpoint
CREATE UNIQUE INDEX `responsibility_note_resonsibility_year_id_unique` ON `responsibility_note` (`resonsibility_year_id`);--> statement-breakpoint
CREATE TABLE `__new_user_timeline_event` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`event_type` text NOT NULL,
	`event_date` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`place` text,
	`longitude` numeric,
	`latitude` numeric,
	`is_verified` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`created_by` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `gata_user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `gata_user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_user_timeline_event`("id", "user_id", "event_type", "event_date", "description", "place", "longitude", "latitude", "is_verified", "created_at", "created_by") SELECT "id", "user_id", "event_type", "event_date", "description", "place", "longitude", "latitude", "is_verified", strftime('%Y-%m-%dT%H:%M:%fZ', "created_at"), "created_by" FROM `user_timeline_event`;--> statement-breakpoint
DROP TABLE `user_timeline_event`;--> statement-breakpoint
ALTER TABLE `__new_user_timeline_event` RENAME TO `user_timeline_event`;--> statement-breakpoint
UPDATE `external_user` SET `last_seen` = strftime('%Y-%m-%dT%H:%M:%fZ', "last_seen");--> statement-breakpoint
UPDATE `poll` SET `created_at` = strftime('%Y-%m-%dT%H:%M:%fZ', "created_at");--> statement-breakpoint
UPDATE `cloudinary_image` SET `uploaded_at` = strftime('%Y-%m-%dT%H:%M:%fZ', "uploaded_at");
