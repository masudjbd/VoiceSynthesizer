import type { NextRequest } from "next/server";
import { cancelJob, getJob } from "@/lib/jobs";

export async function GET(
  _req: NextRequest,
  ctx: RouteContext<"/api/jobs/[id]">,
) {
  const { id } = await ctx.params;
  const job = getJob(id);
  if (!job) return new Response("not found", { status: 404 });
  return Response.json(job);
}

export async function DELETE(
  _req: NextRequest,
  ctx: RouteContext<"/api/jobs/[id]">,
) {
  const { id } = await ctx.params;
  const ok = cancelJob(id);
  if (!ok) return new Response("not running", { status: 409 });
  return new Response(null, { status: 204 });
}
