import type { NextRequest } from "next/server";
import { isProviderId, PROVIDERS, testProvider } from "@/lib/providers";
import { getProviderSetting } from "@/lib/settings";

export async function POST(
  _req: NextRequest,
  ctx: RouteContext<"/api/settings/test/[provider]">,
) {
  const { provider } = await ctx.params;
  if (!isProviderId(provider)) {
    return new Response("unknown provider", { status: 400 });
  }
  const row = getProviderSetting(provider);
  const key = row?.apiKey || process.env[PROVIDERS[provider].envKey] || "";
  const result = await testProvider(provider, key);
  return Response.json(result);
}
