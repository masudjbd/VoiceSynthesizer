CREATE TABLE `jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`voice_id` text NOT NULL,
	`status` text NOT NULL,
	`language` text NOT NULL,
	`text` text NOT NULL,
	`params_json` text,
	`clip_id` text,
	`error` text,
	`started_at` integer,
	`finished_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`voice_id`) REFERENCES `voices`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `voices` ADD `sample_transcript` text;