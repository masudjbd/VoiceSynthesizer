import { eq } from "drizzle-orm";
import { z } from "zod";
import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { voices, clips } from "@/lib/db/schema";
import { removeKey } from "@/lib/storage";

const PatchBody = z.object({
  name: z.string().min(1).max(200).optional(),
  sampleTranscript: z.string().max(10_000).nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  ctx: RouteContext<"/api/voices/[id]">,
) {
  const { id } = await ctx.params;
  const v = db.select().from(voices).where(eq(voices.id, id)).get();
  if (!v) return new Response("not found", { status: 404 });

  const parsed = PatchBody.safeParse(await req.json());
  if (!parsed.success)
    return new Response(parsed.error.message, { status: 400 });

  const updates: Partial<typeof v> = {};
  if (parsed.data.name !== undefined) updates.name = parsed.data.name.trim();
  if (parsed.data.sampleTranscript !== undefined) {
    const t = parsed.data.sampleTranscript;
    updates.sampleTranscript = t === null ? null : t.trim() || null;
  }

  if (Object.keys(updates).length === 0)
    return new Response("no fields to update", { status: 400 });

  db.update(voices).set(updates).where(eq(voices.id, id)).run();
  return Response.json({ id });
}

export async function DELETE(
  _req: NextRequest,
  ctx: RouteContext<"/api/voices/[id]">,
) {
  const { id } = await ctx.params;
  const v = db.select().from(voices).where(eq(voices.id, id)).get();
  if (!v) return new Response("not found", { status: 404 });

  const cs = db.select().from(clips).where(eq(clips.voiceId, id)).all();
  await Promise.all([
    removeKey(v.samplePath),
    ...(v.indicSamplePath ? [removeKey(v.indicSamplePath)] : []),
    ...cs.map((c) => removeKey(c.audioPath)),
  ]);

  db.delete(voices).where(eq(voices.id, id)).run();
  return new Response(null, { status: 204 });
}
