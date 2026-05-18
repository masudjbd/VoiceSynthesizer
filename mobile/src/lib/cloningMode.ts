import AsyncStorage from "@react-native-async-storage/async-storage";

export type CloningMode = "ivc" | "pvc";
const KEY = "cloning_mode";
const DEFAULT: CloningMode = "ivc";

let cached: CloningMode | null = null;
const listeners = new Set<(m: CloningMode) => void>();

export async function getMode(): Promise<CloningMode> {
  if (cached) return cached;
  const stored = (await AsyncStorage.getItem(KEY)) as CloningMode | null;
  cached = stored === "pvc" || stored === "ivc" ? stored : DEFAULT;
  return cached;
}

export async function setMode(m: CloningMode): Promise<void> {
  cached = m;
  await AsyncStorage.setItem(KEY, m);
  listeners.forEach((l) => l(m));
}

export function subscribeMode(fn: (m: CloningMode) => void): () => void {
  listeners.add(fn);
  void getMode().then(fn);
  return () => listeners.delete(fn);
}

export const MODE_LABELS: Record<CloningMode, string> = {
  ivc: "Instant Voice Cloning",
  pvc: "Professional Voice Cloning",
};

export const MODE_BLURBS: Record<CloningMode, string> = {
  ivc:
    "Few-shot adaptation. Guesses your voice from 30–60 seconds of audio. Fast — generates in seconds. Quality depends on the sample.",
  pvc:
    "Builds a dedicated voice profile from ~20 minutes of high-quality audio. Higher consistency across languages and emotional range. Trains once, reuse forever.",
};
