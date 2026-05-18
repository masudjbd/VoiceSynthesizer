CREATE TABLE `provider_settings` (
	`provider` text PRIMARY KEY NOT NULL,
	`api_key` text,
	`selected_model` text,
	`enabled` integer DEFAULT false NOT NULL,
	`models_cache_json` text,
	`models_cached_at` integer,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `task_defaults` (
	`task` text PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`model` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `usage_events` (
	`id` text PRIMARY KEY NOT NULL,
	`ts` integer NOT NULL,
	`provider` text NOT NULL,
	`model` text NOT NULL,
	`task` text NOT NULL,
	`input_units` real,
	`input_tokens` integer,
	`output_tokens` integer,
	`cost_usd` real DEFAULT 0 NOT NULL,
	`status` text NOT NULL,
	`error_message` text
);
