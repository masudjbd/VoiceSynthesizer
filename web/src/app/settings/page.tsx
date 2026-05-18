import { SettingsView } from "./settings-view";
import { getAllProviderConfigs, getAllTaskDefaults, getMonthlyUsage } from "@/lib/settings";
import { PROVIDERS } from "@/lib/providers";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const providers = getAllProviderConfigs();
  const defaults = getAllTaskDefaults();
  const usage = getMonthlyUsage(0);
  return (
    <SettingsView
      initialProviders={providers}
      initialDefaults={defaults}
      catalog={PROVIDERS}
      initialUsage={usage}
    />
  );
}
