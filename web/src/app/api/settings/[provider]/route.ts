import type { NextRequest } from "next/server";
import { isProviderId } from "@/lib/providers";
import { getProviderSetting, upsertProviderSetting } from "@/lib/settings";

export async function PUT(
  req: NextRequest,
  ctx: RouteContext<"/api/settings/[provider]">,
) {
  const { provider } = await ctx.params;
  if (!isProviderId(provider)) {
    return new Response("unknown provider", { status: 400 });
  }
  const body = (await req.json()) as {
    apiKey?: string | null;
    selectedModel?: string | null;
    enabled?: boolean;
  };
  upsertProviderSetting(provider, {
    apiKey: body.apiKey ?? undefined,
    selectedModel: body.selectedModel ?? undefined,
    enabled: body.enabled,
  });
  return Response.json({ ok: true });
}

export async function GET(
  _req: NextRequest,
  ctx: RouteContext<"/api/settings/[provider]">,
) {
  const { provider } = await ctx.params;
  if (!isProviderId(provider)) {
    return new Response("unknown provider", { status: 400 });
  }
  const row = getProviderSetting(provider);
  return Response.json({
    provider,
    selectedModel: row?.selectedModel ?? null,
    enabled: !!row?.enabled,
    hasKey: !!row?.apiKey,
    models: row?.modelsCacheJson ? JSON.parse(row.modelsCacheJson) : [],
  });
}
