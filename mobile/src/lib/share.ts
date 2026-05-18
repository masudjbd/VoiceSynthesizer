import { Platform, Share } from "react-native";
import * as Sharing from "expo-sharing";

export async function shareFile(
  uri: string,
  opts?: { mimeType?: string; dialogTitle?: string; uti?: string },
): Promise<void> {
  if (Platform.OS === "web") {
    // Web Share API for files where supported; fallback to download.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const nav = navigator as any;
    if (nav?.share) {
      try {
        const blob = await fetch(uri).then((r) => r.blob());
        const file = new File([blob], "voicesynth.mp4", {
          type: opts?.mimeType ?? "video/mp4",
        });
        if (nav.canShare && nav.canShare({ files: [file] })) {
          await nav.share({ files: [file], title: opts?.dialogTitle });
          return;
        }
      } catch {}
    }
    // Fallback: open in a new tab so the user can save manually.
    const a = document.createElement("a");
    a.href = uri;
    a.download = "voicesynth.mp4";
    document.body.appendChild(a);
    a.click();
    a.remove();
    return;
  }

  const available = await Sharing.isAvailableAsync();
  if (!available) {
    // Last resort: native share with the URL string (works less well for files).
    await Share.share({ url: uri, message: "voicesynth.mp4" });
    return;
  }
  await Sharing.shareAsync(uri, {
    mimeType: opts?.mimeType ?? "video/mp4",
    dialogTitle: opts?.dialogTitle,
    UTI: opts?.uti ?? "public.mpeg-4",
  });
}
