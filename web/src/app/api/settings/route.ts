import { getAllProviderConfigs, getAllTaskDefaults } from "@/lib/settings";
import { PROVIDERS } from "@/lib/providers";

export async function GET() {
  const providers = getAllProviderConfigs();
  const defaults = getAllTaskDefaults();
  return Response.json({
    providers,
    defaults,
    catalog: PROVIDERS,
  });
}
