import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import type { LanguageCode } from "./languages";

const KEY = "saved_voices";

export type SavedVoice = {
  id: string;
  name: string;
  sampleUri: string;
  sampleName: string;
  sampleMime: string;
  durationS: number;
  languageHint?: LanguageCode | null;
  sampleTranscript?: string | null;
  createdAt: number;
};

async function load(): Promise<SavedVoice[]> {
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as SavedVoice[];
  } catch {
    return [];
  }
}

async function persist(rows: SavedVoice[]): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(rows));
}

export async function listVoices(): Promise<SavedVoice[]> {
  return await load();
}

export async function saveVoice(
  input: Omit<SavedVoice, "id" | "createdAt"> & {
    /** when true, the sample file gets copied to a stable location so it survives cache eviction */
    copyToStable?: boolean;
  },
): Promise<SavedVoice> {
  const id = `v-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  let sampleUri = input.sampleUri;
  if (input.copyToStable) {
    const dir = `${FileSystem.documentDirectory}voices/`;
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
    const dest = `${dir}${id}.wav`;
    try {
      await FileSystem.copyAsync({ from: sampleUri, to: dest });
      sampleUri = dest;
    } catch (e) {
      console.warn("voice copy failed, keeping cache uri", e);
    }
  }
  const v: SavedVoice = {
    id,
    name: input.name.trim(),
    sampleUri,
    sampleName: input.sampleName,
    sampleMime: input.sampleMime,
    durationS: input.durationS,
    languageHint: input.languageHint ?? null,
    sampleTranscript: input.sampleTranscript ?? null,
    createdAt: Date.now(),
  };
  const all = await load();
  all.unshift(v);
  await persist(all);
  return v;
}

export async function deleteVoice(id: string): Promise<void> {
  const all = await load();
  const v = all.find((x) => x.id === id);
  if (v && v.sampleUri.startsWith(FileSystem.documentDirectory ?? "")) {
    await FileSystem.deleteAsync(v.sampleUri, { idempotent: true }).catch(() => {});
  }
  await persist(all.filter((x) => x.id !== id));
}

export async function updateVoice(
  id: string,
  patch: Partial<Pick<SavedVoice, "name" | "sampleTranscript" | "languageHint">>,
): Promise<SavedVoice | null> {
  const all = await load();
  const i = all.findIndex((x) => x.id === id);
  if (i < 0) return null;
  const next: SavedVoice = { ...all[i], ...patch };
  all[i] = next;
  await persist(all);
  return next;
}
