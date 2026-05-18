import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  preprocessSample,
  transcribeAudio,
  translateText,
  type PreprocessResult,
} from "../lib/api";
import { LANGUAGES, type LanguageCode } from "../lib/languages";
import type { RawCapture } from "./CaptureScreen";

export type ProcessedSample = {
  uri: string;
  name: string;
  mime: string;
  durationS: number;
  cleaned: boolean;
  meta: PreprocessResult | null;
  /** Whisper transcription of the captured audio. */
  transcript?: string;
  /** Detected language of the captured audio (BCP-47, e.g. "en"). */
  detectedLanguage?: string;
  detectedLanguageProbability?: number;
  /** Pre-translated versions of `transcript` keyed by target language.
   *  Populated during ProcessingScreen so picking a language card is
   *  instant in ComposeScreen. */
  translations?: Partial<Record<LanguageCode, string>>;
};

type Props = {
  capture: RawCapture;
  onDone: (s: ProcessedSample) => void;
  onCancel: () => void;
};

type StepState = "pending" | "running" | "done" | "skipped";

const BASE_STEPS: Array<{ key: string; label: string }> = [
  { key: "upload", label: "Sending to inference service" },
  { key: "decode", label: "Decoding audio" },
  { key: "resample", label: "Resampling to 24 kHz mono" },
  { key: "trim", label: "Trimming silence" },
  { key: "normalize", label: "Normalizing loudness" },
  { key: "save", label: "Caching cleaned sample" },
  { key: "transcribe", label: "Transcribing speech (Whisper)" },
];

function translateStepKey(code: LanguageCode): string {
  return `translate:${code}`;
}

const STEPS: Array<{ key: string; label: string }> = [
  ...BASE_STEPS,
  ...LANGUAGES.map((l) => ({
    key: translateStepKey(l.code),
    label: `Translating to ${l.flag} ${l.label}`,
  })),
];

export function ProcessingScreen({ capture, onDone, onCancel }: Props) {
  const [statuses, setStatuses] = useState<Record<string, StepState>>(() =>
    Object.fromEntries(STEPS.map((s) => [s.key, "pending"])) as Record<
      string,
      StepState
    >,
  );
  const [meta, setMeta] = useState<PreprocessResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const ranOnce = useRef(false);

  function setStep(k: string, v: StepState) {
    setStatuses((s) => ({ ...s, [k]: v }));
  }

  useEffect(() => {
    if (ranOnce.current) return;
    ranOnce.current = true;
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function run() {
    setErr(null);
    setStep("upload", "running");

    // Animate the in-flight steps slightly so the user gets feedback even if
    // /preprocess returns in <100ms (stub mode does).
    const animTimers: ReturnType<typeof setTimeout>[] = [];
    const startAnim = () => {
      animTimers.push(setTimeout(() => setStep("decode", "running"), 200));
      animTimers.push(setTimeout(() => setStep("resample", "running"), 500));
      animTimers.push(setTimeout(() => setStep("trim", "running"), 800));
      animTimers.push(setTimeout(() => setStep("normalize", "running"), 1100));
    };
    startAnim();

    let result: PreprocessResult | null = null;
    try {
      result = await preprocessSample(
        capture.uri,
        capture.name,
        capture.mime,
      );
      animTimers.forEach(clearTimeout);
      setMeta(result);
      setStep("upload", "done");
      setStep("decode", "done");
      setStep("resample", "done");
      setStep(
        "trim",
        result.trimmedLeadMs + result.trimmedTrailMs > 0 ? "done" : "skipped",
      );
      setStep("normalize", "done");
      setStep("save", "done");
    } catch (e) {
      animTimers.forEach(clearTimeout);
      const msg = e instanceof Error ? e.message : "preprocess failed";
      setErr(msg);
    }

    // Transcribe (use cleaned sample if we have it, else raw capture).
    setStep("transcribe", "running");
    const sttSource = result
      ? { uri: result.audioUri, name: "sample.wav", mime: "audio/wav" }
      : { uri: capture.uri, name: capture.name, mime: capture.mime };
    let transcript: string | undefined;
    let detectedLang: string | undefined;
    let detectedLangProb: number | undefined;
    try {
      const stt = await transcribeAudio(
        sttSource.uri,
        sttSource.name,
        sttSource.mime,
      );
      transcript = stt.text;
      detectedLang = stt.language;
      detectedLangProb = stt.languageProbability;
      setStep("transcribe", "done");
    } catch (e) {
      console.warn("transcribe failed:", e);
      setStep("transcribe", "skipped");
    }

    // Pre-translate the transcript into every other supported language in
    // parallel. The user can edit the source text in ComposeScreen, which
    // invalidates these — LanguageReel re-fetches in that case.
    const translations: Partial<Record<LanguageCode, string>> = {};
    if (transcript && transcript.trim()) {
      const sourceCode = (detectedLang ?? "en").toLowerCase().slice(0, 2) as LanguageCode;
      await Promise.all(
        LANGUAGES.map(async (l) => {
          const stepKey = translateStepKey(l.code);
          if (l.code === sourceCode) {
            // Skip translation to the source language — it's the transcript.
            translations[l.code] = transcript;
            setStep(stepKey, "skipped");
            return;
          }
          setStep(stepKey, "running");
          try {
            const out = await translateText(transcript!, sourceCode, l.code);
            translations[l.code] = out;
            setStep(stepKey, "done");
          } catch (e) {
            console.warn(`pre-translate ${l.code} failed:`, e);
            setStep(stepKey, "skipped");
          }
        }),
      );
    } else {
      // Nothing to translate. Mark every language step skipped so the row
      // doesn't sit on "pending" forever.
      LANGUAGES.forEach((l) => setStep(translateStepKey(l.code), "skipped"));
    }

    setTimeout(() => {
      onDone({
        uri: result?.audioUri ?? capture.uri,
        name: result ? "sample.wav" : capture.name,
        mime: result ? "audio/wav" : capture.mime,
        durationS: result?.durationS ?? capture.durationS,
        cleaned: !!result,
        meta: result,
        transcript,
        detectedLanguage: detectedLang,
        detectedLanguageProbability: detectedLangProb,
        translations,
      });
    }, 350);
  }

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.title}>Cleaning your sample</Text>
        <Text style={styles.sub}>
          Cleaner audio means a more natural-sounding clone.
        </Text>
      </View>

      <View style={styles.steps}>
        {STEPS.map((s) => (
          <StepRow key={s.key} label={s.label} state={statuses[s.key]} />
        ))}
      </View>

      {meta && (
        <View style={styles.statsCard}>
          <Stat label="duration" before={`${meta.durationInS.toFixed(1)}s`} after={`${meta.durationS.toFixed(1)}s`} />
          <Stat label="silence trimmed" before="-" after={`${meta.trimmedLeadMs + meta.trimmedTrailMs} ms`} />
          <Stat label="sample rate" before="—" after={`${meta.sampleRate / 1000} kHz mono`} />
        </View>
      )}

      {err && (
        <View style={styles.errCard}>
          <Text style={styles.errTitle}>Couldn&apos;t clean — using raw</Text>
          <Text style={styles.errBody}>{err}</Text>
        </View>
      )}

      <Pressable onPress={onCancel} style={styles.cancel}>
        <Text style={styles.cancelText}>← Back</Text>
      </Pressable>
    </View>
  );
}

function StepRow({ label, state }: { label: string; state: StepState }) {
  return (
    <View style={styles.row}>
      <View
        style={[
          styles.bullet,
          state === "done"
            ? styles.bulletDone
            : state === "running"
              ? styles.bulletRun
              : state === "skipped"
                ? styles.bulletSkipped
                : styles.bulletPending,
        ]}
      >
        {state === "done" && <Text style={styles.bulletText}>✓</Text>}
        {state === "skipped" && <Text style={styles.bulletText}>–</Text>}
        {state === "running" && <ActivityIndicator size="small" color="white" />}
      </View>
      <Text
        style={[
          styles.rowText,
          state === "pending" && { color: "#6b7280" },
          state === "skipped" && { color: "#6b7280" },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

function Stat({
  label,
  before,
  after,
}: {
  label: string;
  before: string;
  after: string;
}) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>
        <Text style={{ color: "#9ca3af" }}>{before}</Text>
        <Text style={{ color: "#9ca3af" }}> → </Text>
        <Text style={{ color: "#10b981", fontWeight: "700" }}>{after}</Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: 22, gap: 22 },
  header: { marginTop: 12 },
  title: { color: "#f3f4f6", fontSize: 26, fontWeight: "800" },
  sub: { color: "#9ca3af", fontSize: 13, marginTop: 6 },
  steps: { gap: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  bullet: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  bulletPending: { backgroundColor: "#1f2937" },
  bulletRun: { backgroundColor: "#10b981" },
  bulletDone: { backgroundColor: "#10b981" },
  bulletSkipped: { backgroundColor: "#374151" },
  bulletText: { color: "white", fontSize: 14, fontWeight: "700" },
  rowText: { color: "#f3f4f6", fontSize: 15 },
  statsCard: {
    backgroundColor: "#1f2937",
    borderRadius: 14,
    padding: 16,
    gap: 10,
  },
  stat: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
  },
  statLabel: {
    color: "#9ca3af",
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  statValue: { fontSize: 14, fontVariant: ["tabular-nums"] },
  errCard: {
    backgroundColor: "rgba(239,68,68,0.12)",
    borderColor: "#7f1d1d",
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
  },
  errTitle: { color: "#fca5a5", fontWeight: "700", marginBottom: 4 },
  errBody: { color: "#fecaca", fontSize: 12 },
  cancel: { marginTop: "auto", alignItems: "flex-start", padding: 6 },
  cancelText: { color: "#9ca3af" },
});
