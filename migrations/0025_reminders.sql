CREATE TABLE `reminder` (
	`id` integer PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`type` text NOT NULL,
	`event_id` integer NOT NULL,
	`poll_id` integer,
	`sent_date` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `gata_user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`event_id`) REFERENCES `gata_event`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`poll_id`) REFERENCES `poll`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `reminder_user_event_idx` ON `reminder` (`user_id`,`event_id`);--> statement-breakpoint
CREATE TABLE `reminder_run` (
	`date` text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
ALTER TABLE `gata_event` ADD `date_announced_at` text;