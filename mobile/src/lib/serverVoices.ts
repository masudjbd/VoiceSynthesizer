import { getInferUrl } from "./api";
import { appendFile } from "./uploadFile";

export type ServerSample = {
  id: string;
  filename: string;
  duration_s: number;
  created_at: number;
};

export type ServerVoice = {
  id: string;
  name: string;
  mode: "ivc" | "pvc";
  status: "draft" | "training" | "ready" | "failed";
  samples: ServerSample[];
  transcript: string | null;
  language_hint: string | null;
  trained_path: string | null;
  error: string | null;
  created_at: number;
  updated_at: number;
  total_duration_s: number;
  min_required_s: number;
  can_train: boolean;
};

function stringifyDetail(d: unknown): string {
  if (d == null) return "";
  if (typeof d === "string") return d;
  if (Array.isArray(d)) {
    // FastAPI 422: [{ loc: [...], msg: "...", type: "..." }, ...]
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
  const t = await r.text().catch(() => "");
  if (t) {
    try {
      const j = JSON.parse(t) as { detail?: unknown };
      const msg = stringifyDetail(j.detail);
      if (msg) return msg;
      return t;
    } catch {
      return t;
    }
  }
  return `${label} ${r.status}`;
}

export async function listServerVoices(): Promise<ServerVoice[]> {
  const url = await getInferUrl();
  const r = await fetch(`${url}/voices`, { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(await readErr(r, "list"));
  const j = (await r.json()) as { voices: ServerVoice[] };
  return j.voices;
}

export async function getServerVoice(id: string): Promise<ServerVoice> {
  const url = await getInferUrl();
  const r = await fetch(`${url}/voices/${id}`);
  if (!r.ok) throw new Error(await readErr(r, "get"));
  return (await r.json()) as ServerVoice;
}

export async function createServerVoice(input: {
  name: string;
  mode: "ivc" | "pvc";
  transcript?: string | null;
  languageHint?: string | null;
}): Promise<ServerVoice> {
  const url = await getInferUrl();
  const fd = new FormData();
  fd.append("name", input.name);
  fd.append("mode", input.mode);
  if (input.transcript) fd.append("transcript", input.transcript);
  if (input.languageHint) fd.append("language_hint", input.languageHint);
  const r = await fetch(`${url}/voices`, { method: "POST", body: fd });
  if (!r.ok) throw new Error(await readErr(r, "create"));
  return (await r.json()) as ServerVoice;
}

export async function patchServerVoice(
  id: string,
  patch: { name?: string; transcript?: string | null; languageHint?: string | null },
): Promise<ServerVoice> {
  const url = await getInferUrl();
  const fd = new FormData();
  if (patch.name !== undefined) fd.append("name", patch.name);
  if (patch.transcript === null) {
    fd.append("clear_transcript", "true");
  } else if (patch.transcript !== undefined) {
    fd.append("transcript", patch.transcript);
  }
  if (patch.languageHint !== undefined && patch.languageHint !== null) {
    fd.append("language_hint", patch.languageHint);
  }
  const r = await fetch(`${url}/voices/${id}`, { method: "PATCH", body: fd });
  if (!r.ok) throw new Error(await readErr(r, "update"));
  return (await r.json()) as ServerVoice;
}

export async function deleteServerVoice(id: string): Promise<void> {
  const url = await getInferUrl();
  const r = await fetch(`${url}/voices/${id}`, { method: "DELETE" });
  if (!r.ok && r.status !== 404) throw new Error(await readErr(r, "delete"));
}

export async function uploadSample(
  voiceId: string,
  sample: { uri: string; name: string; mime: string },
): Promise<ServerVoice> {
  const url = await getInferUrl();
  const fd = new FormData();
  await appendFile(fd, "sample", {
    uri: sample.uri,
    name: sample.name,
    mime: sample.mime,
  });
  const r = await fetch(`${url}/voices/${voiceId}/samples`, {
    method: "POST",
    body: fd,
  });
  if (!r.ok) throw new Error(await readErr(r, "upload"));
  return (await r.json()) as ServerVoice;
}

export async function deleteSample(
  voiceId: string,
  sampleId: string,
): Promise<ServerVoice> {
  const url = await getInferUrl();
  const r = await fetch(`${url}/voices/${voiceId}/samples/${sampleId}`, {
    method: "DELETE",
  });
  if (!r.ok) throw new Error(await readErr(r, "remove sample"));
  return (await r.json()) as ServerVoice;
}

export async function sampleAudioUrl(
  voiceId: string,
  sampleId: string,
): Promise<string> {
  const url = await getInferUrl();
  return `${url}/voices/${voiceId}/samples/${sampleId}/audio`;
}

export async function trainedAudioUrl(voiceId: string): Promise<string> {
  const url = await getInferUrl();
  return `${url}/voices/${voiceId}/trained/audio`;
}

export async function trainServerVoice(id: string): Promise<ServerVoice> {
  const url = await getInferUrl();
  const r = await fetch(`${url}/voices/${id}/train`, {
    method: "POST",
    signal: AbortSignal.timeout(600_000),
  });
  if (!r.ok) throw new Error(await readErr(r, "train"));
  return (await r.json()) as ServerVoice;
}

export async function synthesizeWithVoice(args: {
  voiceId: string;
  language: string;
  text: string;
  /** Source language. When != target, server auto-translates before synth. */
  sourceLanguage?: string;
  referenceText?: string | null;
  temperature?: number;
  speed?: number;
}): Promise<{
  audioBuf: ArrayBuffer;
  durationS: number;
  sampleRate: number;
  spokenText?: string;
}> {
  const url = await getInferUrl();
  const fd = new FormData();
  fd.append("language", args.language);
  fd.append("text", args.text);
  if (args.sourceLanguage) fd.append("source_language", args.sourceLanguage);
  if (args.referenceText) fd.append("reference_text", args.referenceText);
  if (args.temperature != null) fd.append("temperature", String(args.temperature));
  if (args.speed != null) fd.append("speed", String(args.speed));
  const r = await fetch(`${url}/voices/${args.voiceId}/synthesize`, {
    method: "POST",
    body: fd,
  });
  if (!r.ok) throw new Error(await readErr(r, "synthesize"));
  const buf = await r.arrayBuffer();
  let spoken: string | undefined;
  const raw = r.headers.get("x-translated-text");
  if (raw) {
    try {
      spoken = decodeURIComponent(raw);
    } catch {
      spoken = raw;
    }
  }
  return {
    audioBuf: buf,
    durationS: Number(r.headers.get("x-duration-s") ?? "0"),
    sampleRate: Number(r.headers.get("x-sample-rate") ?? "24000"),
    spokenText: spoken,
  };
}
