import { Audio } from "expo-av";
import { Platform } from "react-native";

/** Cross-platform recording handle. On native we wrap expo-av's Audio.Recording.
 *  On web we use the browser's MediaRecorder directly because expo-av's web
 *  implementation is flaky (returns blob URIs that frequently fail to fetch). */
export type Recorder =
  | { kind: "native"; rec: Audio.Recording; startedAt: number }
  | { kind: "web"; rec: WebRecorder };

const PRESET = Audio.RecordingOptionsPresets.HIGH_QUALITY;

export async function startRecording(): Promise<Recorder> {
  if (Platform.OS === "web") {
    const rec = await WebRecorder.start();
    return { kind: "web", rec };
  }
  const { granted } = await Audio.requestPermissionsAsync();
  if (!granted) throw new Error("microphone permission denied");
  await Audio.setAudioModeAsync({
    allowsRecordingIOS: true,
    playsInSilentModeIOS: true,
  });
  const rec = new Audio.Recording();
  await rec.prepareToRecordAsync(PRESET);
  await rec.startAsync();
  return { kind: "native", rec, startedAt: Date.now() };
}

export async function stopRecording(
  recorder: Recorder,
): Promise<{ uri: string; durationS: number; mime: string; name: string }> {
  if (recorder.kind === "web") {
    return await recorder.rec.stop();
  }
  const { rec, startedAt } = recorder;
  await rec.stopAndUnloadAsync();
  await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
  const uri = rec.getURI();
  if (!uri) throw new Error("recording produced no URI");
  const status = await rec.getStatusAsync();
  const fromStatus =
    (status as { durationMillis?: number }).durationMillis ?? 0;
  const fromClock = Date.now() - startedAt;
  const durationS = (fromStatus || fromClock) / 1000;
  return {
    uri,
    durationS,
    mime: "audio/m4a",
    name: `recording-${Date.now()}.m4a`,
  };
}

class WebRecorder {
  private stream: MediaStream;
  private mediaRecorder: MediaRecorder;
  private chunks: Blob[] = [];
  private mimeType: string;
  private startedAt: number;

  static async start(): Promise<WebRecorder> {
    if (typeof navigator === "undefined" || !navigator.mediaDevices) {
      throw new Error("microphone unavailable in this environment");
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mimeType = pickSupportedMime();
    const mediaRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    return new WebRecorder(stream, mediaRecorder, mimeType);
  }

  private constructor(
    stream: MediaStream,
    mediaRecorder: MediaRecorder,
    mimeType: string,
  ) {
    this.stream = stream;
    this.mediaRecorder = mediaRecorder;
    this.mimeType = mimeType || "audio/webm";
    this.startedAt = Date.now();
    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.chunks.push(e.data);
    };
    this.mediaRecorder.start();
  }

  stop(): Promise<{ uri: string; durationS: number; mime: string; name: string }> {
    return new Promise((resolve, reject) => {
      this.mediaRecorder.onstop = () => {
        try {
          const blob = new Blob(this.chunks, { type: this.mimeType });
          const uri = URL.createObjectURL(blob);
          const ext = extFromMime(this.mimeType);
          const out = {
            uri,
            durationS: (Date.now() - this.startedAt) / 1000,
            mime: this.mimeType,
            name: `recording-${Date.now()}${ext}`,
          };
          this.stream.getTracks().forEach((t) => t.stop());
          resolve(out);
        } catch (e) {
          reject(e instanceof Error ? e : new Error(String(e)));
        }
      };
      this.mediaRecorder.onerror = (e) => {
        this.stream.getTracks().forEach((t) => t.stop());
        reject(new Error("MediaRecorder error: " + (e as ErrorEvent).message));
      };
      this.mediaRecorder.stop();
    });
  }
}

function pickSupportedMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const m of candidates) {
    if (MediaRecorder.isTypeSupported(m)) return m;
  }
  return "";
}

function extFromMime(mime: string): string {
  if (mime.includes("webm")) return ".webm";
  if (mime.includes("mp4")) return ".m4a";
  if (mime.includes("ogg")) return ".ogg";
  if (mime.includes("wav")) return ".wav";
  return ".bin";
}
