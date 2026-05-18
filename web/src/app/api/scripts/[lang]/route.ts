import { eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { scripts } from "@/lib/db/schema";
import { isLanguage } from "@/lib/languages";

export async function GET(
  _req: NextRequest,
  ctx: RouteContext<"/api/scripts/[lang]">,
) {
  const { lang } = await ctx.params;
  if (!isLanguage(lang)) return new Response("bad lang", { status: 400 });
  const s = db.select().from(scripts).where(eq(scripts.language, lang)).get();
  if (!s) return Response.json({ title: null, body: null });
  return Response.json({ title: s.title, body: s.body });
}
