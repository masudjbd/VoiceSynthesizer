import { eq, and, gte, lte, desc } from "drizzle-orm";
import { db } from "./db";
import {
  providerSettings,
  taskDefaults,
  usageEvents,
  type ProviderSetting,
  type TaskDefault,
  type UsageEvent,
} from "./db/schema";
import {
  PROVIDERS,
  PROVIDER_IDS,
  type ProviderId,
  type Task,
} from "./providers";

export type ProviderConfig = {
  provider: ProviderId;
  hasKey: boolean;
  apiKey?: string;
  selectedModel: string | null;
  enabled: boolean;
  models: { id: string }[];
  modelsCachedAt: number | null;
  envFallback: boolean;
};

export function getProviderSetting(p: ProviderId): ProviderSetting | undefined {
  return db
    .select()
    .from(providerSettings)
    .where(eq(providerSettings.provider, p))
    .get();
}

export function getAllProviderConfigs(opts?: { revealKey?: boolean }): ProviderConfig[] {
  const rows = db.select().from(providerSettings).all();
  const byId = new Map(rows.map((r) => [r.provider, r]));
  return PROVIDER_IDS.map((id) => {
    const row = byId.get(id);
    const meta = PROVIDERS[id];
    const envKey = process.env[meta.envKey] ?? "";
    const hasDbKey = !!row?.apiKey;
    return {
      provider: id,
      hasKey: hasDbKey || !!envKey,
      apiKey: opts?.revealKey ? row?.apiKey ?? undefined : undefined,
      selectedModel: row?.selectedModel ?? null,
      enabled: !!row?.enabled,
      models: row?.modelsCacheJson
        ? (JSON.parse(row.modelsCacheJson) as { id: string }[])
        : [],
      modelsCachedAt: row?.modelsCachedAt
        ? new Date(row.modelsCachedAt).getTime()
        : null,
      envFallback: !hasDbKey && !!envKey,
    };
  });
}

export function upsertProviderSetting(
  p: ProviderId,
  patch: Partial<{
    apiKey: string | null;
    selectedModel: string | null;
    enabled: boolean;
    modelsCacheJson: string | null;
    modelsCachedAt: Date | null;
  }>,
) {
  const existing = getProviderSetting(p);
  if (existing) {
    db.update(providerSettings)
      .set({
        ...patch,
        updatedAt: new Date(),
      })
      .where(eq(providerSettings.provider, p))
      .run();
  } else {
    db.insert(providerSettings)
      .values({
        provider: p,
        apiKey: patch.apiKey ?? null,
        selectedModel: patch.selectedModel ?? null,
        enabled: patch.enabled ?? false,
        modelsCacheJson: patch.modelsCacheJson ?? null,
        modelsCachedAt: patch.modelsCachedAt ?? null,
      })
      .run();
  }
}

export function getTaskDefault(task: Task): TaskDefault | undefined {
  return db.select().from(taskDefaults).where(eq(taskDefaults.task, task)).get();
}

export function getAllTaskDefaults(): Record<Task, TaskDefault | null> {
  const rows = db.select().from(taskDefaults).all();
  const byTask = new Map(rows.map((r) => [r.task, r]));
  return {
    transcribe: byTask.get("transcribe") ?? null,
    translate: byTask.get("translate") ?? null,
  };
}

export function setTaskDefault(task: Task, provider: ProviderId, model: string) {
  const existing = getTaskDefault(task);
  if (existing) {
    db.update(taskDefaults)
      .set({ provider, model, updatedAt: new Date() })
      .where(eq(taskDefaults.task, task))
      .run();
  } else {
    db.insert(taskDefaults).values({ task, provider, model }).run();
  }
}

export function logUsage(e: {
  provider: ProviderId;
  model: string;
  task: Task;
  inputUnits?: number;
  inputTokens?: number;
  outputTokens?: number;
  costUsd: number;
  status: "ok" | "error";
  errorMessage?: string;
}) {
  db.insert(usageEvents)
    .values({
      id: crypto.randomUUID(),
      ts: new Date(),
      provider: e.provider,
      model: e.model,
      task: e.task,
      inputUnits: e.inputUnits ?? null,
      inputTokens: e.inputTokens ?? null,
      outputTokens: e.outputTokens ?? null,
      costUsd: e.costUsd,
      status: e.status,
      errorMessage: e.errorMessage ?? null,
    })
    .run();
}

export type MonthlyUsage = {
  month: string; // YYYY-MM
  totalCost: number;
  byProvider: Record<string, { cost: number; calls: number }>;
  byTask: Record<string, { cost: number; calls: number }>;
  recent: UsageEvent[];
};

export function getMonthlyUsage(monthOffset: number = 0): MonthlyUsage {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
  const end = new Date(now.getFullYear(), now.getMonth() + monthOffset + 1, 1);
  const events = db
    .select()
    .from(usageEvents)
    .where(and(gte(usageEvents.ts, start), lte(usageEvents.ts, end)))
    .orderBy(desc(usageEvents.ts))
    .all();
  const byProvider: Record<string, { cost: number; calls: number }> = {};
  const byTask: Record<string, { cost: number; calls: number }> = {};
  let totalCost = 0;
  for (const e of events) {
    totalCost += e.costUsd;
    byProvider[e.provider] ??= { cost: 0, calls: 0 };
    byProvider[e.provider].cost += e.costUsd;
    byProvider[e.provider].calls += 1;
    byTask[e.task] ??= { cost: 0, calls: 0 };
    byTask[e.task].cost += e.costUsd;
    byTask[e.task].calls += 1;
  }
  const yyyy = start.getFullYear();
  const mm = (start.getMonth() + 1).toString().padStart(2, "0");
  return {
    month: `${yyyy}-${mm}`,
    totalCost,
    byProvider,
    byTask,
    recent: events.slice(0, 20),
  };
}
