// Provider catalog — capabilities, default models, pricing, list-models URL.
// Pricing as of Jan 2026; verify before relying on cost numbers.

export type ProviderId = "openai" | "anthropic" | "gemini" | "groq";
export type Task = "transcribe" | "translate";

export type ModelKind = "stt" | "chat";

export type ModelInfo = {
  id: string;
  label?: string;
  kind: ModelKind;
  /** USD per audio-second for STT, USD per input token for chat. */
  pricePerInputUnit: number;
  /** USD per output token for chat (0 for STT). */
  pricePerOutputToken: number;
};

export type ProviderMeta = {
  id: ProviderId;
  label: string;
  capabilities: Task[];
  /** Where the API key comes from in the env (fallback if no setting saved). */
  envKey: string;
  models: Record<string, ModelInfo>;
  defaultSttModel?: string;
  defaultChatModel?: string;
};

// Helpers to convert friendly units to per-unit dollars.
const perMinute = (usd: number) => usd / 60;
const perHour = (usd: number) => usd / 3600;
const perMillionTokens = (usd: number) => usd / 1_000_000;

export const PROVIDERS: Record<ProviderId, ProviderMeta> = {
  openai: {
    id: "openai",
    label: "OpenAI",
    capabilities: ["transcribe", "translate"],
    envKey: "OPENAI_API_KEY",
    defaultSttModel: "whisper-1",
    defaultChatModel: "gpt-4o-mini",
    models: {
      "whisper-1": {
        id: "whisper-1",
        kind: "stt",
        pricePerInputUnit: perMinute(0.006),
        pricePerOutputToken: 0,
      },
      "gpt-4o-transcribe": {
        id: "gpt-4o-transcribe",
        kind: "stt",
        pricePerInputUnit: perMinute(0.006),
        pricePerOutputToken: 0,
      },
      "gpt-4o-mini-transcribe": {
        id: "gpt-4o-mini-transcribe",
        kind: "stt",
        pricePerInputUnit: perMinute(0.003),
        pricePerOutputToken: 0,
      },
      "gpt-4o-mini": {
        id: "gpt-4o-mini",
        kind: "chat",
        pricePerInputUnit: perMillionTokens(0.15),
        pricePerOutputToken: perMillionTokens(0.6),
      },
      "gpt-4o": {
        id: "gpt-4o",
        kind: "chat",
        pricePerInputUnit: perMillionTokens(2.5),
        pricePerOutputToken: perMillionTokens(10),
      },
    },
  },
  anthropic: {
    id: "anthropic",
    label: "Anthropic",
    capabilities: ["translate"],
    envKey: "ANTHROPIC_API_KEY",
    defaultChatModel: "claude-haiku-4-5",
    models: {
      "claude-haiku-4-5": {
        id: "claude-haiku-4-5",
        kind: "chat",
        pricePerInputUnit: perMillionTokens(1),
        pricePerOutputToken: perMillionTokens(5),
      },
      "claude-sonnet-4-6": {
        id: "claude-sonnet-4-6",
        kind: "chat",
        pricePerInputUnit: perMillionTokens(3),
        pricePerOutputToken: perMillionTokens(15),
      },
      "claude-opus-4-7": {
        id: "claude-opus-4-7",
        kind: "chat",
        pricePerInputUnit: perMillionTokens(15),
        pricePerOutputToken: perMillionTokens(75),
      },
    },
  },
  gemini: {
    id: "gemini",
    label: "Google Gemini",
    capabilities: ["transcribe", "translate"],
    envKey: "GEMINI_API_KEY",
    defaultSttModel: "gemini-2.5-flash",
    defaultChatModel: "gemini-2.5-flash",
    models: {
      "gemini-2.5-flash": {
        id: "gemini-2.5-flash",
        kind: "chat",
        pricePerInputUnit: perMillionTokens(0.3),
        pricePerOutputToken: perMillionTokens(2.5),
      },
      "gemini-2.5-flash-lite": {
        id: "gemini-2.5-flash-lite",
        kind: "chat",
        pricePerInputUnit: perMillionTokens(0.1),
        pricePerOutputToken: perMillionTokens(0.4),
      },
      "gemini-2.5-pro": {
        id: "gemini-2.5-pro",
        kind: "chat",
        pricePerInputUnit: perMillionTokens(1.25),
        pricePerOutputToken: perMillionTokens(5),
      },
    },
  },
  groq: {
    id: "groq",
    label: "Groq",
    capabilities: ["transcribe", "translate"],
    envKey: "GROQ_API_KEY",
    defaultSttModel: "whisper-large-v3-turbo",
    defaultChatModel: "llama-3.3-70b-versatile",
    models: {
      "whisper-large-v3": {
        id: "whisper-large-v3",
        kind: "stt",
        pricePerInputUnit: perHour(0.111),
        pricePerOutputToken: 0,
      },
      "whisper-large-v3-turbo": {
        id: "whisper-large-v3-turbo",
        kind: "stt",
        pricePerInputUnit: perHour(0.04),
        pricePerOutputToken: 0,
      },
      "distil-whisper-large-v3-en": {
        id: "distil-whisper-large-v3-en",
        kind: "stt",
        pricePerInputUnit: perHour(0.02),
        pricePerOutputToken: 0,
      },
      "llama-3.3-70b-versatile": {
        id: "llama-3.3-70b-versatile",
        kind: "chat",
        pricePerInputUnit: perMillionTokens(0.59),
        pricePerOutputToken: perMillionTokens(0.79),
      },
      "llama-3.1-8b-instant": {
        id: "llama-3.1-8b-instant",
        kind: "chat",
        pricePerInputUnit: perMillionTokens(0.05),
        pricePerOutputToken: perMillionTokens(0.08),
      },
    },
  },
};

export const PROVIDER_IDS: ProviderId[] = ["openai", "anthropic", "gemini", "groq"];

export function isProviderId(s: string): s is ProviderId {
  return (PROVIDER_IDS as string[]).includes(s);
}

export function isTask(s: string): s is Task {
  return s === "transcribe" || s === "translate";
}

// --- Provider HTTP calls (test + list models) ---

export type TestResult =
  | { ok: true; detail?: string }
  | { ok: false; detail: string };

export async function testProvider(
  provider: ProviderId,
  apiKey: string,
): Promise<TestResult> {
  if (!apiKey) return { ok: false, detail: "no api key set" };
  try {
    const list = await listModelsRaw(provider, apiKey);
    return { ok: true, detail: `connected · ${list.length} models visible` };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}

export async function listModelsRaw(
  provider: ProviderId,
  apiKey: string,
): Promise<{ id: string }[]> {
  const ctrl = AbortSignal.timeout(15_000);
  if (provider === "openai") {
    const r = await fetch("https://api.openai.com/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: ctrl,
    });
    if (!r.ok) throw new Error(`openai ${r.status}: ${await r.text()}`);
    const j = (await r.json()) as { data: { id: string }[] };
    return j.data.map((m) => ({ id: m.id }));
  }
  if (provider === "anthropic") {
    const r = await fetch("https://api.anthropic.com/v1/models", {
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      signal: ctrl,
    });
    if (!r.ok) throw new Error(`anthropic ${r.status}: ${await r.text()}`);
    const j = (await r.json()) as { data: { id: string }[] };
    return j.data.map((m) => ({ id: m.id }));
  }
  if (provider === "gemini") {
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
      { signal: ctrl },
    );
    if (!r.ok) throw new Error(`gemini ${r.status}: ${await r.text()}`);
    const j = (await r.json()) as { models: { name: string }[] };
    return (j.models ?? []).map((m) => ({
      id: m.name.replace(/^models\//, ""),
    }));
  }
  if (provider === "groq") {
    const r = await fetch("https://api.groq.com/openai/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: ctrl,
    });
    if (!r.ok) throw new Error(`groq ${r.status}: ${await r.text()}`);
    const j = (await r.json()) as { data: { id: string }[] };
    return j.data.map((m) => ({ id: m.id }));
  }
  throw new Error(`unknown provider: ${provider}`);
}

/** Pricing lookup; returns 0 if model isn't in the catalog. */
export function priceFor(provider: ProviderId, model: string): {
  perInputUnit: number;
  perOutputToken: number;
  kind: ModelKind | "unknown";
} {
  const m = PROVIDERS[provider]?.models[model];
  if (!m) return { perInputUnit: 0, perOutputToken: 0, kind: "unknown" };
  return {
    perInputUnit: m.pricePerInputUnit,
    perOutputToken: m.pricePerOutputToken,
    kind: m.kind,
  };
}
