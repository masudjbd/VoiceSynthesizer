import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";

export const voices = sqliteTable("voices", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  ownerId: text("owner_id"),
  sourceType: text("source_type", { enum: ["upload", "recorded"] }).notNull(),
  samplePath: text("sample_path").notNull(),
  sampleTranscript: text("sample_transcript"),
  durationS: real("duration_s"),
  languageHint: text("language_hint"),
  preprocessJson: text("preprocess_json"),
  // Optional secondary reference recorded in an Indic language. IndicF5
  // (used for Bangla + other Indic targets) only produces intelligible
  // output when the reference is in an Indic language — an English
  // reference yields garbled phonemes. When present, this overrides
  // samplePath/sampleTranscript for Indic-language synthesis.
  indicSamplePath: text("indic_sample_path"),
  indicSampleTranscript: text("indic_sample_transcript"),
  indicSampleDurationS: real("indic_sample_duration_s"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const jobs = sqliteTable("jobs", {
  id: text("id").primaryKey(),
  voiceId: text("voice_id")
    .notNull()
    .references(() => voices.id, { onDelete: "cascade" }),
  status: text("status", {
    enum: ["queued", "running", "done", "failed", "cancelled"],
  }).notNull(),
  language: text("language").notNull(),
  text: text("text").notNull(),
  paramsJson: text("params_json"),
  clipId: text("clip_id"),
  error: text("error"),
  startedAt: integer("started_at", { mode: "timestamp_ms" }),
  finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const clips = sqliteTable("clips", {
  id: text("id").primaryKey(),
  voiceId: text("voice_id")
    .notNull()
    .references(() => voices.id, { onDelete: "cascade" }),
  language: text("language").notNull(),
  text: text("text").notNull(),
  audioPath: text("audio_path").notNull(),
  durationS: real("duration_s"),
  paramsJson: text("params_json"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const scripts = sqliteTable("scripts", {
  id: text("id").primaryKey(),
  language: text("language").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  estDurationS: real("est_duration_s"),
});

export const providerSettings = sqliteTable("provider_settings", {
  provider: text("provider").primaryKey(),
  apiKey: text("api_key"),
  selectedModel: text("selected_model"),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(false),
  modelsCacheJson: text("models_cache_json"),
  modelsCachedAt: integer("models_cached_at", { mode: "timestamp_ms" }),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const taskDefaults = sqliteTable("task_defaults", {
  task: text("task").primaryKey(),
  provider: text("provider").notNull(),
  model: text("model").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const usageEvents = sqliteTable("usage_events", {
  id: text("id").primaryKey(),
  ts: integer("ts", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  provider: text("provider").notNull(),
  model: text("model").notNull(),
  task: text("task").notNull(),
  inputUnits: real("input_units"),
  inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"),
  costUsd: real("cost_usd").notNull().default(0),
  status: text("status", { enum: ["ok", "error"] }).notNull(),
  errorMessage: text("error_message"),
});

export type Voice = typeof voices.$inferSelect;
export type NewVoice = typeof voices.$inferInsert;
export type Clip = typeof clips.$inferSelect;
export type NewClip = typeof clips.$inferInsert;
export type Script = typeof scripts.$inferSelect;
export type Job = typeof jobs.$inferSelect;
export type NewJob = typeof jobs.$inferInsert;
export type ProviderSetting = typeof providerSettings.$inferSelect;
export type TaskDefault = typeof taskDefaults.$inferSelect;
export type UsageEvent = typeof usageEvents.$inferSelect;
export type NewUsageEvent = typeof usageEvents.$inferInsert;
