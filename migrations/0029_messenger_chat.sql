CREATE TABLE `chat_images` (
	`message_id` integer NOT NULL,
	`cloud_id` text NOT NULL,
	`position` integer NOT NULL,
	PRIMARY KEY(`message_id`, `cloud_id`),
	FOREIGN KEY (`message_id`) REFERENCES `chat_messages`(`message_id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`cloud_id`) REFERENCES `cloudinary_image`(`cloud_id`) ON UPDATE cascade ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `chat_messages` (
	`message_id` integer PRIMARY KEY NOT NULL,
	`reply_to_id` integer,
	FOREIGN KEY (`message_id`) REFERENCES `messages`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`reply_to_id`) REFERENCES `chat_messages`(`message_id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
ALTER TABLE `gata_user` ADD `chat_unsubscribed` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `gata_user` ADD `chat_last_read_message_id` integer;