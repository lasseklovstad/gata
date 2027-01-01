CREATE TABLE `push_status` (
	`user_id` text PRIMARY KEY NOT NULL,
	`lost_at` text,
	`lost_emailed_at` text,
	`turned_off_at` text,
	FOREIGN KEY (`user_id`) REFERENCES `gata_user`(`id`) ON UPDATE no action ON DELETE cascade
);
