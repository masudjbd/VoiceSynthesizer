import { readFile } from "node:fs/promises";
import { Agent, fetch as undiciFetch, FormData as UndiciFormData } from "undici";
import { pathFor } from "./storage";
import type { LanguageCode } from "./languages";

const INFER_URL = process.env.INFER_URL ?? "http://127.0.0.1:7860";

// Bangla / Indic synthesis on CPU can take several minutes for longer text.
// Node's default fetch (undici) caps headersTimeout/bodyTimeout at 5 min,
// which silently kills in-progress jobs. Use undici's own Agent + fetch so
// the dispatcher is recognized (Node's bundled undici is a separate copy
// from the userland one and won't accept our Agent as a dispatcher).
const INFER_TIMEOUT_MS =
  Number(process.env.INFER_TIMEOUT_MS) || 30 * 60 * 1000;
const inferDispatcher = new Agent({
  headersTimeout: INFER_TIMEOUT_MS,
  bodyTimeout: INFER_TIMEOUT_MS,
  keepAliveTimeout: INFER_TIMEOUT_MS,
});

export type SynthesizeParams = {
  voiceSampleKey: string;
  language: LanguageCode;
  text: string;
  referenceText?: string | null;
  temperature?: number;
  speed?: number;
  repetitionPenalty?: number;
  signal?: AbortSignal;
};

export type SynthesizeResult = {
  audio: Buffer;
  durationS: number;
  sampleRate: number;
};

export type PreprocessResult = {
  audio: Buffer;
  sampleRate: number;
  durationS: number;
  durationInS: number;
  channelsIn: number;
  sampleRateIn: number;
  trimmedLeadMs: number;
  trimmedTrailMs: number;
  peakDbfsBefore: number;
  peakDbfsAfter: number;
};

export async function preprocessSample(
  buf: Buffer,
  filename: string,
  opts?: { startS?: number | null; endS?: number | null },
): Promise<PreprocessResult> {
  const form = new FormData();
  form.append(
    "sample",
    new Blob([new Uint8Array(buf)], { type: "audio/wav" }),
    filename,
  );
  if (opts?.startS != null) form.append("start_s", String(opts.startS));
  if (opts?.endS != null) form.append("end_s", String(opts.endS));
  const r = await fetch(`${INFER_URL}/preprocess`, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(60_000),
  });
  if (!r.ok) {
    const text = await r.text().catch(() => "");
    throw new Error(`preprocess ${r.status}: ${text}`);
  }
  const audio = Buffer.from(await r.arrayBuffer());
  const h = (k: string, fallback = "0") => r.headers.get(k) ?? fallback;
  return {
    audio,
    sampleRate: Number(h("x-sample-rate", "24000")),
    durationS: Number(h("x-duration-s")),
    durationInS: Number(h("x-duration-in-s")),
    channelsIn: Number(h("x-channels-in", "1")),
    sampleRateIn: Number(h("x-sample-rate-in")),
    trimmedLeadMs: Number(h("x-trimmed-lead-ms")),
    trimmedTrailMs: Number(h("x-trimmed-trail-ms")),
    peakDbfsBefore: Number(h("x-peak-dbfs-before", "-120")),
    peakDbfsAfter: Number(h("x-peak-dbfs-after", "-120")),
  };
}

export async function pingInfer(): Promise<{ ok: boolean; detail?: string }> {
  try {
    const r = await fetch(`${INFER_URL}/health`, {
      signal: AbortSignal.timeout(2000),
    });
    if (!r.ok) return { ok: false, detail: `${r.status}` };
    const j = (await r.json()) as { status?: string };
    return { ok: j.status === "ok" };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : "unknown" };
  }
}

export async function synthesize(p: SynthesizeParams): Promise<SynthesizeResult> {
  const sample = await readFile(pathFor(p.voiceSampleKey));
  const form = new UndiciFormData();
  form.append("language", p.language);
  form.append("text", p.text);
  if (p.referenceText) form.append("reference_text", p.referenceText);
  if (p.temperature !== undefined) form.append("temperature", String(p.temperature));
  if (p.speed !== undefined) form.append("speed", String(p.speed));
  if (p.repetitionPenalty !== undefined)
    form.append("repetition_penalty", String(p.repetitionPenalty));
  form.append(
    "sample",
    new Blob([new Uint8Array(sample)], { type: "audio/wav" }),
    "sample.wav",
  );

  const r = await undiciFetch(`${INFER_URL}/synthesize`, {
    method: "POST",
    body: form,
    signal: p.signal,
    dispatcher: inferDispatcher,
  });
  if (!r.ok) {
    const text = await r.text().catch(() => "");
    throw new Error(`infer service ${r.status}: ${text}`);
  }
  const buf = Buffer.from(await r.arrayBuffer());
  const durationS = Number(r.headers.get("x-duration-s") ?? "0");
  const sampleRate = Number(r.headers.get("x-sample-rate") ?? "24000");
  return { audio: buf, durationS, sampleRate };
}
