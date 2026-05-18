import { v4 as uuid } from "uuid";
import { db } from "@/lib/db";
import { voices } from "@/lib/db/schema";
import { saveBuffer, inferExtFromName, inferExtFromMime } from "@/lib/storage";
import { preprocessSample } from "@/lib/infer";

export async function POST(req: Request) {
  const fd = await req.formData();
  const name = String(fd.get("name") ?? "").trim();
  const sourceType = String(fd.get("sourceType") ?? "");
  const fallbackDuration = Number(fd.get("durationS") ?? 0) || null;
  const languageHint = (fd.get("languageHint") as string | null) ?? null;
  const sampleTranscript =
    (fd.get("sampleTranscript") as string | null)?.trim() || null;
  const startS = fd.get("startS") ? Number(fd.get("startS")) : null;
  const endS = fd.get("endS") ? Number(fd.get("endS")) : null;
  const sample = fd.get("sample");

  if (!name) return new Response("name required", { status: 400 });
  if (sourceType !== "upload" && sourceType !== "recorded")
    return new Response("invalid sourceType", { status: 400 });
  if (!(sample instanceof Blob))
    return new Response("sample required", { status: 400 });

  const filename =
    sample instanceof File && sample.name ? sample.name : "sample.bin";
  const rawBuf = Buffer.from(await sample.arrayBuffer());

  // Try to clean the audio via the inference service. If that fails (service
  // down, decode error), fall back to saving the raw upload so the user is
  // never blocked.
  let bytesToSave: Buffer = rawBuf;
  let extToSave =
    inferExtFromName(filename) || inferExtFromMime(sample.type) || ".bin";
  let durationS: number | null = fallbackDuration;
  let preprocessed = false;
  let preprocessNote: string | null = null;
  let preprocessJson: string | null = null;

  try {
    const cleaned = await preprocessSample(rawBuf, filename, { startS, endS });
    bytesToSave = cleaned.audio;
    extToSave = ".wav";
    durationS = cleaned.durationS || fallbackDuration;
    preprocessed = true;
    preprocessJson = JSON.stringify({
      sampleRate: cleaned.sampleRate,
      sampleRateIn: cleaned.sampleRateIn,
      durationS: cleaned.durationS,
      durationInS: cleaned.durationInS,
      channelsIn: cleaned.channelsIn,
      trimmedLeadMs: cleaned.trimmedLeadMs,
      trimmedTrailMs: cleaned.trimmedTrailMs,
      peakDbfsBefore: cleaned.peakDbfsBefore,
      peakDbfsAfter: cleaned.peakDbfsAfter,
    });
  } catch (e) {
    preprocessNote = e instanceof Error ? e.message : "preprocess failed";
    console.warn(`voice upload: preprocess fallback (${preprocessNote})`);
  }

  const { key } = await saveBuffer("samples", bytesToSave, extToSave);

  const id = uuid();
  db.insert(voices)
    .values({
      id,
      name,
      sourceType,
      samplePath: key,
      durationS,
      languageHint,
      sampleTranscript,
      preprocessJson,
    })
    .run();

  return Response.json({
    id,
    preprocessed,
    durationS,
    note: preprocessNote,
  });
}

export async function GET() {
  const rows = db.select().from(voices).all();
  return Response.json(rows);
}
