import { eq } from "drizzle-orm";
import { z } from "zod";
import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { voices } from "@/lib/db/schema";
import { enqueueSynthesis } from "@/lib/jobs";
import { isLanguage } from "@/lib/languages";

const Body = z.object({
  language: z.string().refine(isLanguage, "unsupported language"),
  text: z.string().min(1).max(4000),
  temperature: z.number().min(0.1).max(2).optional(),
  speed: z.number().min(0.3).max(2).optional(),
  repetitionPenalty: z.number().min(1).max(20).optional(),
});

export async function POST(
  req: NextRequest,
  ctx: RouteContext<"/api/voices/[id]/synthesize">,
) {
  const { id } = await ctx.params;
  const v = db.select().from(voices).where(eq(voices.id, id)).get();
  if (!v) return new Response("voice not found", { status: 404 });

  const parsed = Body.safeParse(await req.json());
  if (!parsed.success)
    return new Response(parsed.error.message, { status: 400 });
  const p = parsed.data;

  if (p.language === "bn") {
    const haveIndicRef = !!(v.indicSamplePath && v.indicSampleTranscript);
    if (!haveIndicRef && !v.sampleTranscript) {
      return new Response(
        "Bengali synthesis needs an Indic-language reference. Upload a 10–15s Bangla/Hindi recording of this voice (with its transcript) in the 'Bangla reference' section of the voice page.",
        { status: 400 },
      );
    }
  }

  const jobId = enqueueSynthesis({
    voiceId: v.id,
    language: p.language as never,
    text: p.text,
    temperature: p.temperature,
    speed: p.speed,
    repetitionPenalty: p.repetitionPenalty,
  });

  return Response.json({ jobId }, { status: 202 });
}
