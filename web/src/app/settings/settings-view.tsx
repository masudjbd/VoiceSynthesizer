"use client";

import { useState } from "react";
import type {
  ProviderId,
  ProviderMeta,
  Task,
} from "@/lib/providers";
import type { ProviderConfig, MonthlyUsage } from "@/lib/settings";
import type { TaskDefault } from "@/lib/db/schema";

type Props = {
  initialProviders: ProviderConfig[];
  initialDefaults: Record<Task, TaskDefault | null>;
  catalog: Record<ProviderId, ProviderMeta>;
  initialUsage: MonthlyUsage;
};

export function SettingsView({
  initialProviders,
  initialDefaults,
  catalog,
  initialUsage,
}: Props) {
  const [providers, setProviders] = useState(initialProviders);
  const [defaults, setDefaults] = useState(initialDefaults);
  const [usage, setUsage] = useState(initialUsage);
  const [active, setActive] = useState<ProviderId>(initialProviders[0].provider);

  const current = providers.find((p) => p.provider === active)!;
  const meta = catalog[active];

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          API keys, model selection, defaults, and monthly cost.
        </p>
      </header>

      <div className="grid gap-6 md:grid-cols-[220px_1fr]">
        <aside className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-2">
          <div className="px-3 py-2 text-xs uppercase tracking-wider text-[var(--muted)]">
            Providers
          </div>
          {providers.map((p) => {
            const m = catalog[p.provider];
            const isActive = p.provider === active;
            return (
              <button
                key={p.provider}
                onClick={() => setActive(p.provider)}
                className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm ${
                  isActive ? "bg-[var(--accent)] text-[var(--accent-fg)]" : "hover:bg-black/5 dark:hover:bg-white/5"
                }`}
              >
                <span>{m.label}</span>
                <span
                  className={`h-2 w-2 rounded-full ${
                    p.hasKey ? "bg-emerald-500" : "bg-zinc-400"
                  }`}
                  title={p.hasKey ? "key present" : "no key"}
                />
              </button>
            );
          })}
        </aside>

        <main className="space-y-6">
          <ProviderPane
            provider={current}
            meta={meta}
            defaults={defaults}
            onProviderUpdate={(next) => {
              setProviders((arr) =>
                arr.map((p) => (p.provider === next.provider ? next : p)),
              );
            }}
            onDefaultsUpdate={(next) => setDefaults(next)}
          />
        </main>
      </div>

      <div className="mt-8">
        <UsagePanel
          usage={usage}
          onRefresh={async () => {
            const r = await fetch("/api/settings/usage", { cache: "no-store" });
            if (r.ok) setUsage(await r.json());
          }}
        />
      </div>
    </div>
  );
}

function ProviderPane({
  provider,
  meta,
  defaults,
  onProviderUpdate,
  onDefaultsUpdate,
}: {
  provider: ProviderConfig;
  meta: ProviderMeta;
  defaults: Record<Task, TaskDefault | null>;
  onProviderUpdate: (p: ProviderConfig) => void;
  onDefaultsUpdate: (d: Record<Task, TaskDefault | null>) => void;
}) {
  const [apiKey, setApiKey] = useState("");
  const [revealKey, setRevealKey] = useState(false);
  const [selectedModel, setSelectedModel] = useState(provider.selectedModel ?? "");
  const [enabled, setEnabled] = useState(provider.enabled);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [busy, setBusy] = useState<"" | "save" | "test" | "refresh" | "default">("");
  const [testResult, setTestResult] = useState<{ ok: boolean; detail?: string } | null>(null);

  // Reset state when active provider changes.
  if (provider.provider !== _lastProvider) {
    _lastProvider = provider.provider;
  }

  const allModels = mergeModels(meta, provider.models);

  async function save() {
    setBusy("save");
    try {
      const body: Record<string, unknown> = {
        selectedModel: selectedModel || null,
        enabled,
      };
      if (apiKey) body.apiKey = apiKey;
      const r = await fetch(`/api/settings/${provider.provider}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (r.ok) {
        setSavedAt(Date.now());
        setApiKey("");
        onProviderUpdate({
          ...provider,
          selectedModel: selectedModel || null,
          enabled,
          hasKey: provider.hasKey || !!body.apiKey,
        });
      }
    } finally {
      setBusy("");
    }
  }

  async function test() {
    setBusy("test");
    setTestResult(null);
    try {
      const r = await fetch(`/api/settings/test/${provider.provider}`, {
        method: "POST",
      });
      setTestResult(await r.json());
    } catch (e) {
      setTestResult({ ok: false, detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy("");
    }
  }

  async function refresh() {
    setBusy("refresh");
    try {
      const r = await fetch(`/api/settings/refresh/${provider.provider}`, {
        method: "POST",
      });
      const j = (await r.json()) as { ok: boolean; models?: { id: string }[]; detail?: string };
      if (j.ok && j.models) {
        onProviderUpdate({
          ...provider,
          models: j.models,
          modelsCachedAt: Date.now(),
        });
      } else {
        setTestResult({ ok: false, detail: j.detail ?? "refresh failed" });
      }
    } finally {
      setBusy("");
    }
  }

  async function setAsDefault(task: Task) {
    if (!selectedModel) return;
    setBusy("default");
    try {
      const r = await fetch(`/api/settings/default/${task}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: provider.provider, model: selectedModel }),
      });
      if (r.ok) {
        onDefaultsUpdate({
          ...defaults,
          [task]: {
            task,
            provider: provider.provider,
            model: selectedModel,
            updatedAt: new Date(),
          },
        });
      }
    } finally {
      setBusy("");
    }
  }

  const sttModels = allModels.filter((m) => m.kind === "stt");
  const chatModels = allModels.filter((m) => m.kind === "chat");

  return (
    <div className="space-y-5 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-6">
      <div className="flex items-baseline justify-between">
        <div>
          <h2 className="text-lg font-semibold">{meta.label}</h2>
          <p className="text-xs text-[var(--muted)]">
            Capabilities: {meta.capabilities.join(", ")}
            {provider.envFallback && " · using env fallback"}
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          <span>Enabled</span>
        </label>
      </div>

      <div>
        <div className="mb-1 text-xs uppercase tracking-wider text-[var(--muted)]">
          API Key
        </div>
        <div className="flex gap-2">
          <input
            type={revealKey ? "text" : "password"}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={
              provider.hasKey
                ? "•••••••••••• (saved — type to replace)"
                : `Paste ${meta.envKey} value`
            }
            className="flex-1 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm font-mono"
            autoComplete="off"
            spellCheck={false}
          />
          <button
            type="button"
            onClick={() => setRevealKey((v) => !v)}
            className="rounded-md border border-[var(--border)] px-3 py-2 text-sm"
          >
            {revealKey ? "Hide" : "Show"}
          </button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <div className="mb-1 text-xs uppercase tracking-wider text-[var(--muted)]">
            Selected Model
          </div>
          <select
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          >
            <option value="">(none)</option>
            {sttModels.length > 0 && (
              <optgroup label="Speech-to-text">
                {sttModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id}
                  </option>
                ))}
              </optgroup>
            )}
            {chatModels.length > 0 && (
              <optgroup label="Chat / Translation">
                {chatModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id}
                  </option>
                ))}
              </optgroup>
            )}
            {allModels.filter((m) => m.kind === "unknown").length > 0 && (
              <optgroup label="Other (from API)">
                {allModels
                  .filter((m) => m.kind === "unknown")
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.id}
                    </option>
                  ))}
              </optgroup>
            )}
          </select>
          <div className="mt-1 text-xs text-[var(--muted)]">
            {provider.modelsCachedAt
              ? `${allModels.length} models · cached ${timeAgo(provider.modelsCachedAt)}`
              : "models not yet refreshed"}
          </div>
        </div>

        <div>
          <div className="mb-1 text-xs uppercase tracking-wider text-[var(--muted)]">
            Set as default for
          </div>
          <div className="flex flex-wrap gap-2">
            {meta.capabilities.includes("transcribe") && (
              <button
                type="button"
                onClick={() => setAsDefault("transcribe")}
                disabled={!selectedModel || busy === "default"}
                className="rounded-md border border-[var(--border)] px-3 py-1.5 text-sm"
              >
                {defaults.transcribe?.provider === provider.provider &&
                defaults.transcribe?.model === selectedModel
                  ? "✓ default for transcribe"
                  : "Set as transcribe default"}
              </button>
            )}
            {meta.capabilities.includes("translate") && (
              <button
                type="button"
                onClick={() => setAsDefault("translate")}
                disabled={!selectedModel || busy === "default"}
                className="rounded-md border border-[var(--border)] px-3 py-1.5 text-sm"
              >
                {defaults.translate?.provider === provider.provider &&
                defaults.translate?.model === selectedModel
                  ? "✓ default for translate"
                  : "Set as translate default"}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={save}
          disabled={busy !== ""}
          className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)]"
        >
          {busy === "save" ? "Saving…" : "Save"}
        </button>
        <button
          type="button"
          onClick={test}
          disabled={busy !== ""}
          className="rounded-md border border-[var(--border)] px-4 py-2 text-sm"
        >
          {busy === "test" ? "Testing…" : "Test connection"}
        </button>
        <button
          type="button"
          onClick={refresh}
          disabled={busy !== ""}
          className="rounded-md border border-[var(--border)] px-4 py-2 text-sm"
        >
          {busy === "refresh" ? "Refreshing…" : "Refresh models"}
        </button>
        {savedAt && (
          <span className="text-xs text-emerald-600">
            saved {timeAgo(savedAt)}
          </span>
        )}
        {testResult && (
          <span
            className={`text-xs ${testResult.ok ? "text-emerald-600" : "text-red-600"}`}
          >
            {testResult.ok ? "✓ " : "✗ "}
            {testResult.detail}
          </span>
        )}
      </div>
    </div>
  );
}

function UsagePanel({
  usage,
  onRefresh,
}: {
  usage: MonthlyUsage;
  onRefresh: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-6">
      <div className="flex items-baseline justify-between">
        <div>
          <h2 className="text-lg font-semibold">Usage · {usage.month}</h2>
          <p className="text-xs text-[var(--muted)]">
            Estimated cost from logged API calls. Pricing tables are
            approximate; verify against provider invoices.
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            setBusy(true);
            await onRefresh();
            setBusy(false);
          }}
          className="rounded-md border border-[var(--border)] px-3 py-1.5 text-sm"
        >
          {busy ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <div className="rounded-md border border-[var(--border)] p-3">
          <div className="text-xs uppercase tracking-wider text-[var(--muted)]">
            This month
          </div>
          <div className="mt-1 text-2xl font-semibold">
            ${usage.totalCost.toFixed(4)}
          </div>
        </div>
        <div className="rounded-md border border-[var(--border)] p-3">
          <div className="mb-1 text-xs uppercase tracking-wider text-[var(--muted)]">
            By provider
          </div>
          {Object.keys(usage.byProvider).length === 0 ? (
            <div className="text-sm text-[var(--muted)]">no calls yet</div>
          ) : (
            <ul className="space-y-1 text-sm">
              {Object.entries(usage.byProvider).map(([p, v]) => (
                <li key={p} className="flex justify-between">
                  <span>{p}</span>
                  <span className="font-mono tabular-nums">
                    ${v.cost.toFixed(4)} · {v.calls}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="rounded-md border border-[var(--border)] p-3">
          <div className="mb-1 text-xs uppercase tracking-wider text-[var(--muted)]">
            By task
          </div>
          {Object.keys(usage.byTask).length === 0 ? (
            <div className="text-sm text-[var(--muted)]">no calls yet</div>
          ) : (
            <ul className="space-y-1 text-sm">
              {Object.entries(usage.byTask).map(([t, v]) => (
                <li key={t} className="flex justify-between">
                  <span>{t}</span>
                  <span className="font-mono tabular-nums">
                    ${v.cost.toFixed(4)} · {v.calls}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {usage.recent.length > 0 && (
        <div className="mt-4">
          <div className="mb-2 text-xs uppercase tracking-wider text-[var(--muted)]">
            Recent calls
          </div>
          <div className="overflow-hidden rounded-md border border-[var(--border)]">
            <table className="w-full text-xs">
              <thead className="bg-black/5 dark:bg-white/5">
                <tr>
                  <th className="px-2 py-1 text-left">When</th>
                  <th className="px-2 py-1 text-left">Provider</th>
                  <th className="px-2 py-1 text-left">Model</th>
                  <th className="px-2 py-1 text-left">Task</th>
                  <th className="px-2 py-1 text-right">Cost</th>
                  <th className="px-2 py-1 text-left">Status</th>
                </tr>
              </thead>
              <tbody>
                {usage.recent.map((e) => (
                  <tr key={e.id} className="border-t border-[var(--border)]">
                    <td className="px-2 py-1 font-mono">
                      {new Date(e.ts).toLocaleString()}
                    </td>
                    <td className="px-2 py-1">{e.provider}</td>
                    <td className="px-2 py-1 font-mono">{e.model}</td>
                    <td className="px-2 py-1">{e.task}</td>
                    <td className="px-2 py-1 text-right font-mono tabular-nums">
                      ${e.costUsd.toFixed(4)}
                    </td>
                    <td className="px-2 py-1">
                      <span
                        className={
                          e.status === "ok" ? "text-emerald-600" : "text-red-600"
                        }
                      >
                        {e.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

let _lastProvider: ProviderId = "openai";

function mergeModels(
  meta: ProviderMeta,
  fromApi: { id: string }[],
): { id: string; kind: "stt" | "chat" | "unknown" }[] {
  const seen = new Set<string>();
  const out: { id: string; kind: "stt" | "chat" | "unknown" }[] = [];
  for (const id of Object.keys(meta.models)) {
    out.push({ id, kind: meta.models[id].kind });
    seen.add(id);
  }
  for (const m of fromApi) {
    if (seen.has(m.id)) continue;
    out.push({ id: m.id, kind: "unknown" });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

function timeAgo(ts: number): string {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
