import type { NextRequest } from "next/server";
import { isProviderId, PROVIDERS, listModelsRaw } from "@/lib/providers";
import { getProviderSetting, upsertProviderSetting } from "@/lib/settings";

export async function POST(
  _req: NextRequest,
  ctx: RouteContext<"/api/settings/refresh/[provider]">,
) {
  const { provider } = await ctx.params;
  if (!isProviderId(provider)) {
    return new Response("unknown provider", { status: 400 });
  }
  const row = getProviderSetting(provider);
  const key = row?.apiKey || process.env[PROVIDERS[provider].envKey] || "";
  if (!key) {
    return Response.json({ ok: false, detail: "no api key set" }, { status: 400 });
  }
  try {
    const models = await listModelsRaw(provider, key);
    upsertProviderSetting(provider, {
      modelsCacheJson: JSON.stringify(models),
      modelsCachedAt: new Date(),
    });
    return Response.json({ ok: true, models });
  } catch (e) {
    return Response.json(
      {
        ok: false,
        detail: e instanceof Error ? e.message : String(e),
      },
      { status: 502 },
    );
  }
}
