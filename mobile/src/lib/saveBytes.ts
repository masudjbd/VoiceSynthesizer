import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";

/** Persist arbitrary bytes returned by the inference service to a URI that
 *  <audio>/<video>/expo-av can play. Web uses an in-memory blob: URL because
 *  expo-file-system can't write files in the browser. Native uses the cache
 *  directory. The returned URI is suitable for `Audio.Sound.createAsync` and
 *  for `useVideoPlayer`.
 *
 *  The optional `release` function lets the caller revoke the blob URL on web
 *  to free memory; on native it's a no-op.
 */
export type SavedBytes = {
  uri: string;
  release(): void;
};

export async function saveBytes(
  buf: ArrayBuffer,
  mime: string,
  filename: string,
): Promise<SavedBytes> {
  if (Platform.OS === "web") {
    const blob = new Blob([buf], { type: mime });
    const uri = URL.createObjectURL(blob);
    return {
      uri,
      release: () => {
        try {
          URL.revokeObjectURL(uri);
        } catch {}
      },
    };
  }
  const dest = `${FileSystem.cacheDirectory}${filename}`;
  const base64 = arrayBufferToBase64(buf);
  await FileSystem.writeAsStringAsync(dest, base64, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return { uri: dest, release: () => {} };
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(
      null,
      Array.from(bytes.subarray(i, i + chunk)),
    );
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const g = globalThis as any;
  if (typeof g.btoa === "function") return g.btoa(binary);
  return Buffer.from(binary, "binary").toString("base64");
}
