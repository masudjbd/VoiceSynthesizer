import AsyncStorage from "@react-native-async-storage/async-storage";
import type { LanguageCode } from "./languages";
import { appendFile } from "./uploadFile";
import { saveBytes } from "./saveBytes";

const DEFAULT_INFER_URL =
  process.env.EXPO_PUBLIC_INFER_URL ?? "http://localhost:7860";
const KEY = "infer_url";

let cached: string | null = null;

export async function getInferUrl(): Promise<string> {
  if (cached) return cached;
  const stored = await AsyncStorage.getItem(KEY);
  const next = stored?.trim() || DEFAULT_INFER_URL;
  cached = next;
  return next;
}

export async function setInferUrl(url: string): Promise<void> {
  const next = url.trim() || DEFAULT_INFER_URL;
  cached = next;
  await AsyncStorage.setItem(KEY, next);
}

export type HealthStatus = {
  ok: boolean;
  backend?: string;
  device?: string;
  loaded?: boolean;
  warming?: boolean;
  warmError?: string | null;
  indicLoaded?: boolean;
  indicWarming?: boolean;
  detail?: string;
};

export type TranscribeResult = {
  text: string;
  language: string;
  languageProbability: number;
  duration: number;
};

export async function transcribeAudio(
  uri: string,
  name: string,
  mime: string,
  hintLanguage?: string,
): Promise<TranscribeResult> {
  const url = await getInferUrl();
  const fd = new FormData();
  await appendFile(fd, "audio", { uri, name, mime });
  if (hintLanguage) fd.append("hint_language", hintLanguage);
  const r = await fetch(`${url}/transcribe`, {
    method: "POST",
    body: fd,
    signal: AbortSignal.timeout(120_000),
  });
  if (!r.ok) throw new Error(await readErr(r, "transcribe"));
  const j = (await r.json()) as {
    text: string;
    language: string;
    language_probability: number;
    duration: number;
  };
  return {
    text: j.text,
    language: j.language,
    languageProbability: j.language_probability,
    duration: j.duration,
  };
}

export async function translateText(
  text: string,
  src: string,
  tgt: string,
): Promise<string> {
  if (!text.trim() || src === tgt) return text;
  const url = await getInferUrl();
  const fd = new FormData();
  fd.append("text", text);
  fd.append("src", src);
  fd.append("tgt", tgt);
  const r = await fetch(`${url}/translate`, {
    method: "POST",
    body: fd,
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(await readErr(r, "translate"));
  const j = (await r.json()) as { out: string };
  return j.out;
}

export async function pingInfer(): Promise<HealthStatus> {
  try {
    const url = await getInferUrl();
    const r = await fetch(`${url}/health`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!r.ok) return { ok: false, detail: String(r.status) };
    const j = (await r.json()) as {
      backend?: string;
      device?: string;
      loaded?: boolean;
      warming?: boolean;
      warm_error?: string | null;
      indic_loaded?: boolean;
      indic_warming?: boolean;
    };
    return {
      ok: true,
      backend: j.backend,
      device: j.device,
      loaded: j.loaded,
      warming: j.warming,
      warmError: j.warm_error ?? null,
      indicLoaded: j.indic_loaded,
      indicWarming: j.indic_warming,
    };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : "fail" };
  }
}

export type SynthArgs = {
  sampleUri: string;
  sampleMime: string;
  sampleName: string;
  language: LanguageCode;
  text: string;
  /** Language the text was authored in. When != language, server auto-translates. */
  sourceLanguage?: LanguageCode;
  referenceText?: string | null;
  temperature?: number;
  speed?: number;
  signal?: AbortSignal;
};

export type SynthResult = {
  audioUri: string; // local file uri
  durationS: number;
  sampleRate: number;
  backend: string;
  /** Text actually fed to the synth (post-translation). */
  spokenText?: string;
};

export async function synthesize(args: SynthArgs): Promise<SynthResult> {
  const url = await getInferUrl();
  const form = new FormData();
  form.append("language", args.language);
  form.append("text", args.text);
  if (args.sourceLanguage) form.append("source_language", args.sourceLanguage);
  if (args.referenceText) form.append("reference_text", args.referenceText);
  if (args.temperature != null)
    form.append("temperature", String(args.temperature));
  if (args.speed != null) form.append("speed", String(args.speed));
  await appendFile(form, "sample", {
    uri: args.sampleUri,
    name: args.sampleName,
    mime: args.sampleMime,
  });

  const r = await fetch(`${url}/synthesize`, {
    method: "POST",
    body: form,
    signal: args.signal,
  });
  if (!r.ok) throw new Error(await readErr(r, "synthesize"));

  const buf = await r.arrayBuffer();
  const saved = await saveBytes(buf, "audio/wav", `clip-${Date.now()}-${args.language}.wav`);

  return {
    audioUri: saved.uri,
    durationS: Number(r.headers.get("x-duration-s") ?? "0"),
    sampleRate: Number(r.headers.get("x-sample-rate") ?? "24000"),
    backend: r.headers.get("x-backend") ?? "?",
    spokenText: decodeHeader(r.headers.get("x-translated-text")),
  };
}

function decodeHeader(v: string | null): string | undefined {
  if (!v) return undefined;
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

export type PreprocessResult = {
  audioUri: string;
  sampleRate: number;
  durationS: number;
  durationInS: number;
  trimmedLeadMs: number;
  trimmedTrailMs: number;
};

export async function preprocessSample(
  sampleUri: string,
  sampleName: string,
  sampleMime: string,
): Promise<PreprocessResult> {
  const url = await getInferUrl();
  const form = new FormData();
  await appendFile(form, "sample", {
    uri: sampleUri,
    name: sampleName,
    mime: sampleMime,
  });

  const r = await fetch(`${url}/preprocess`, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(60_000),
  });
  if (!r.ok) throw new Error(await readErr(r, "preprocess"));
  const buf = await r.arrayBuffer();
  const saved = await saveBytes(buf, "audio/wav", `sample-clean-${Date.now()}.wav`);
  return {
    audioUri: saved.uri,
    sampleRate: Number(r.headers.get("x-sample-rate") ?? "24000"),
    durationS: Number(r.headers.get("x-duration-s") ?? "0"),
    durationInS: Number(r.headers.get("x-duration-in-s") ?? "0"),
    trimmedLeadMs: Number(r.headers.get("x-trimmed-lead-ms") ?? "0"),
    trimmedTrailMs: Number(r.headers.get("x-trimmed-trail-ms") ?? "0"),
  };
}

function stringifyDetail(d: unknown): string {
  if (d == null) return "";
  if (typeof d === "string") return d;
  if (Array.isArray(d)) {
    return d
      .map((it) => {
        if (it && typeof it === "object" && "msg" in it) {
          const i = it as { loc?: unknown[]; msg?: string };
          const loc = Array.isArray(i.loc) ? i.loc.slice(1).join(".") : "";
          return loc ? `${loc}: ${i.msg ?? ""}` : (i.msg ?? "");
        }
        try {
          return JSON.stringify(it);
        } catch {
          return String(it);
        }
      })
      .filter(Boolean)
      .join("; ");
  }
  try {
    return JSON.stringify(d);
  } catch {
    return String(d);
  }
}

async function readErr(r: Response, label: string): Promise<string> {
  const text = await r.text().catch(() => "");
  if (text) {
    try {
      const j = JSON.parse(text) as { detail?: unknown };
      const msg = stringifyDetail(j.detail);
      if (msg) return msg;
      return text;
    } catch {
      return text;
    }
  }
  return `${label} ${r.status} ${r.statusText}`.trim();
}

