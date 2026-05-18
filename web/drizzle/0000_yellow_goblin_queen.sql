CREATE TABLE `clips` (
	`id` text PRIMARY KEY NOT NULL,
	`voice_id` text NOT NULL,
	`language` text NOT NULL,
	`text` text NOT NULL,
	`audio_path` text NOT NULL,
	`duration_s` real,
	`params_json` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`voice_id`) REFERENCES `voices`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `scripts` (
	`id` text PRIMARY KEY NOT NULL,
	`language` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`est_duration_s` real
);
--> statement-breakpoint
CREATE TABLE `voices` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`owner_id` text,
	`source_type` text NOT NULL,
	`sample_path` text NOT NULL,
	`duration_s` real,
	`language_hint` text,
	`created_at` integer NOT NULL
);
