import { eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { clips } from "@/lib/db/schema";
import { removeKey } from "@/lib/storage";

export async function DELETE(
  _req: NextRequest,
  ctx: RouteContext<"/api/clips/[id]">,
) {
  const { id } = await ctx.params;
  const c = db.select().from(clips).where(eq(clips.id, id)).get();
  if (!c) return new Response("not found", { status: 404 });
  await removeKey(c.audioPath);
  db.delete(clips).where(eq(clips.id, id)).run();
  return new Response(null, { status: 204 });
}
