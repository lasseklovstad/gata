CREATE TABLE `login_code` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`code_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `password_credential` (
	`email` text PRIMARY KEY NOT NULL,
	`password_hash` text NOT NULL
);
