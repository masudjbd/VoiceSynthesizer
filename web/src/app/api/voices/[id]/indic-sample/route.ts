import { eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { voices } from "@/lib/db/schema";
import {
  saveBuffer,
  removeKey,
  inferExtFromName,
  inferExtFromMime,
} from "@/lib/storage";
import { preprocessSample } from "@/lib/infer";

// POST: upload (or replace) the voice's Indic-language reference. IndicF5
// only produces intelligible Bangla / Hindi / etc. output when the speaker
// reference is itself in an Indic language. Users record ~10-15s of their
// own voice speaking Bangla and provide the matching transcript.
export async function POST(
  req: NextRequest,
  ctx: RouteContext<"/api/voices/[id]">,
) {
  const { id } = await ctx.params;
  const v = db.select().from(voices).where(eq(voices.id, id)).get();
  if (!v) return new Response("not found", { status: 404 });

  const fd = await req.formData();
  const transcript = (fd.get("transcript") as string | null)?.trim() || null;
  const sample = fd.get("sample");
  if (!transcript)
    return new Response("transcript required", { status: 400 });
  if (!(sample instanceof Blob))
    return new Response("sample required", { status: 400 });

  const filename =
    sample instanceof File && sample.name ? sample.name : "indic.bin";
  const rawBuf = Buffer.from(await sample.arrayBuffer());

  // Same preprocess flow as the main sample upload — trim silence, convert
  // to mono 24kHz wav. Fall back to raw bytes if the infer service is down.
  let bytesToSave: Buffer = rawBuf;
  let extToSave =
    inferExtFromName(filename) || inferExtFromMime(sample.type) || ".bin";
  let durationS: number | null = null;

  try {
    const cleaned = await preprocessSample(rawBuf, filename, {});
    bytesToSave = cleaned.audio;
    extToSave = ".wav";
    durationS = cleaned.durationS || null;
  } catch (e) {
    console.warn(
      `indic-sample upload: preprocess fallback (${
        e instanceof Error ? e.message : "unknown"
      })`,
    );
  }

  const { key } = await saveBuffer("samples", bytesToSave, extToSave);

  // Remove the previous indic sample, if any.
  if (v.indicSamplePath) await removeKey(v.indicSamplePath);

  db.update(voices)
    .set({
      indicSamplePath: key,
      indicSampleTranscript: transcript,
      indicSampleDurationS: durationS,
    })
    .where(eq(voices.id, id))
    .run();

  return Response.json({ ok: true, key, durationS });
}

// DELETE: clear the Indic reference; falls back to the default voice
// sample (which will only work for bn if its transcript is in an Indic
// language, otherwise synth will reject with a 400).
export async function DELETE(
  _req: NextRequest,
  ctx: RouteContext<"/api/voices/[id]">,
) {
  const { id } = await ctx.params;
  const v = db.select().from(voices).where(eq(voices.id, id)).get();
  if (!v) return new Response("not found", { status: 404 });
  if (v.indicSamplePath) await removeKey(v.indicSamplePath);
  db.update(voices)
    .set({
      indicSamplePath: null,
      indicSampleTranscript: null,
      indicSampleDurationS: null,
    })
    .where(eq(voices.id, id))
    .run();
  return new Response(null, { status: 204 });
}
