import type { NextRequest } from "next/server";
import { isProviderId, isTask } from "@/lib/providers";
import { setTaskDefault } from "@/lib/settings";

export async function PUT(
  req: NextRequest,
  ctx: RouteContext<"/api/settings/default/[task]">,
) {
  const { task } = await ctx.params;
  if (!isTask(task)) {
    return new Response("unknown task", { status: 400 });
  }
  const body = (await req.json()) as { provider?: string; model?: string };
  if (!body.provider || !isProviderId(body.provider)) {
    return new Response("provider required", { status: 400 });
  }
  if (!body.model) {
    return new Response("model required", { status: 400 });
  }
  setTaskDefault(task, body.provider, body.model);
  return Response.json({ ok: true });
}
