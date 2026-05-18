import { getInferUrl } from "./api";

export type ClipRecord = {
  id: string;
  target_language: string;
  source_language: string | null;
  source_text: string;
  spoken_text: string;
  duration_s: number;
  backend: string;
  audio_filename: string;
  created_at: number; // epoch seconds
  voice_id: string | null;
  voice_name: string | null;
  voice_mode: "ivc" | "pvc" | null;
  audio_url: string;
};

async function readErr(r: Response, label: string): Promise<string> {
  try {
    const j = await r.json();
    if (j?.detail) {
      return typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail);
    }
  } catch {}
  return `${label} ${r.status}`;
}

export async function listClips(limit = 200): Promise<ClipRecord[]> {
  const url = await getInferUrl();
  const r = await fetch(`${url}/clips?limit=${limit}`, {
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(await readErr(r, "clips"));
  const j = (await r.json()) as { clips: ClipRecord[] };
  return j.clips;
}

export async function clipAudioUrl(clipId: string): Promise<string> {
  const url = await getInferUrl();
  return `${url}/clips/${clipId}/audio`;
}

export async function deleteClip(clipId: string): Promise<void> {
  const url = await getInferUrl();
  const r = await fetch(`${url}/clips/${clipId}`, { method: "DELETE" });
  if (!r.ok && r.status !== 404)
    throw new Error(await readErr(r, "delete"));
}

export async function deleteAllClips(): Promise<number> {
  const url = await getInferUrl();
  const r = await fetch(`${url}/clips`, { method: "DELETE" });
  if (!r.ok) throw new Error(await readErr(r, "delete-all"));
  const j = (await r.json()) as { removed: number };
  return j.removed;
}
