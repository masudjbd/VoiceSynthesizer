import { errMsg } from "../lib/errMsg";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as Haptics from "expo-haptics";
import { startRecording, stopRecording, type Recorder } from "../lib/recorder";
import { preprocessSample } from "../lib/api";
import { SCRIPTS } from "../lib/scripts";
import { LANGUAGE_BY_CODE, type LanguageCode } from "../lib/languages";

export type Sample = {
  uri: string;
  name: string;
  mime: string;
  durationS: number;
  cleaned: boolean;
  /** captured when the user records along to a preset script */
  transcript?: string | null;
  /** language the transcript is in */
  transcriptLanguage?: LanguageCode | null;
};

type Props = {
  scriptLanguage: LanguageCode;
  onSampleReady: (s: Sample) => void;
  busy: boolean;
};

export function CaptureRow({ scriptLanguage, onSampleReady, busy }: Props) {
  const [recording, setRecording] = useState<Recorder | null>(null);
  const [phase, setPhase] = useState<"idle" | "recording" | "processing">(
    "idle",
  );
  const [progress, setProgress] = useState<string>("");
  const [useScript, setUseScript] = useState(false);
  const script = SCRIPTS[scriptLanguage];
  const meta = LANGUAGE_BY_CODE[scriptLanguage];

  // Auto-enable script mode when user picks Bangla — it's required for IndicF5.
  useEffect(() => {
    if (scriptLanguage === "bn") setUseScript(true);
  }, [scriptLanguage]);

  async function toggleRecord() {
    if (recording) {
      try {
        setPhase("processing");
        setProgress("stopping…");
        const { uri, durationS, mime, name } = await stopRecording(recording);
        setRecording(null);
        await processSample({
          uri,
          durationS,
          mime,
          name,
          transcript: useScript ? script.body : null,
          transcriptLanguage: useScript ? scriptLanguage : null,
        });
      } catch (e) {
        Alert.alert("recording failed", errMsg(e));
        setPhase("idle");
      }
    } else {
      try {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        const r = await startRecording();
        setRecording(r);
        setPhase("recording");
      } catch (e) {
        Alert.alert("microphone unavailable", errMsg(e));
      }
    }
  }

  async function pickFile() {
    if (busy || phase !== "idle") return;
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: "audio/*",
        copyToCacheDirectory: true,
      });
      if (res.canceled) return;
      const f = res.assets[0];
      setPhase("processing");
      await processSample({
        uri: f.uri,
        name: f.name,
        mime: f.mimeType ?? "audio/mpeg",
        durationS: 0,
      });
    } catch (e) {
      Alert.alert("upload failed", errMsg(e));
      setPhase("idle");
    }
  }

  async function processSample(input: {
    uri: string;
    name: string;
    mime: string;
    durationS: number;
    transcript?: string | null;
    transcriptLanguage?: LanguageCode | null;
  }) {
    setProgress("cleaning audio…");
    try {
      const cleaned = await preprocessSample(input.uri, input.name, input.mime);
      onSampleReady({
        uri: cleaned.audioUri,
        name: "sample.wav",
        mime: "audio/wav",
        durationS: cleaned.durationS,
        cleaned: true,
        transcript: input.transcript ?? null,
        transcriptLanguage: input.transcriptLanguage ?? null,
      });
    } catch (e) {
      onSampleReady({
        uri: input.uri,
        name: input.name,
        mime: input.mime,
        durationS: input.durationS,
        cleaned: false,
        transcript: input.transcript ?? null,
        transcriptLanguage: input.transcriptLanguage ?? null,
      });
      console.warn("preprocess failed, using raw sample:", e);
    } finally {
      setPhase("idle");
      setProgress("");
    }
  }

  const recordingActive = phase === "recording";
  const processing = phase === "processing";

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Pressable
          onPress={toggleRecord}
          disabled={busy || processing}
          style={[
            styles.btn,
            recordingActive ? styles.btnRecordActive : styles.btnRecord,
            (busy || processing) && styles.btnDim,
          ]}
        >
          <Text
            style={[styles.dot, recordingActive && { color: "white" }]}
          >
            ●
          </Text>
          <Text style={styles.btnText}>
            {recordingActive ? "Stop" : "Record"}
          </Text>
        </Pressable>

        <Pressable
          onPress={pickFile}
          disabled={busy || processing || recordingActive}
          style={[
            styles.btn,
            styles.btnUpload,
            (busy || processing || recordingActive) && styles.btnDim,
          ]}
        >
          <Text style={styles.uploadIcon}>↑</Text>
          <Text style={styles.btnText}>Upload</Text>
        </Pressable>

        <View style={styles.scriptToggle}>
          <Text style={styles.scriptToggleLabel}>Script</Text>
          <Switch
            value={useScript}
            onValueChange={setUseScript}
            disabled={recordingActive}
            thumbColor={useScript ? "#10b981" : "#9ca3af"}
            trackColor={{ false: "#1f2937", true: "#064e3b" }}
          />
        </View>

        {processing && (
          <View style={styles.processing}>
            <ActivityIndicator size="small" color="#10b981" />
            <Text style={styles.processingText}>{progress}</Text>
          </View>
        )}
      </View>

      {useScript && (
        <View style={styles.scriptPanel}>
          <View style={styles.scriptHead}>
            <Text style={styles.scriptTitle}>
              {meta.flag} {script.title}
            </Text>
            {recordingActive && (
              <Text style={styles.scriptHint}>read aloud → tap Stop when done</Text>
            )}
            {!recordingActive && (
              <Text style={styles.scriptHint}>
                tap Record and read this passage
              </Text>
            )}
          </View>
          <ScrollView style={styles.scriptScroll}>
            <Text
              style={[
                styles.scriptBody,
                meta.rtl && { textAlign: "right" },
              ]}
            >
              {script.body}
            </Text>
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  row: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    flexWrap: "wrap",
  },
  btn: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 999,
  },
  btnRecord: {
    borderWidth: 2,
    borderColor: "#dc2626",
    backgroundColor: "transparent",
  },
  btnRecordActive: { backgroundColor: "#dc2626" },
  btnUpload: { backgroundColor: "#10b981" },
  btnDim: { opacity: 0.5 },
  dot: { color: "#dc2626", fontSize: 14 },
  uploadIcon: { color: "white", fontSize: 14, fontWeight: "700" },
  btnText: { color: "white", fontSize: 15, fontWeight: "600" },
  scriptToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginLeft: 4,
  },
  scriptToggleLabel: { color: "#9ca3af", fontSize: 13 },
  processing: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginLeft: "auto",
  },
  processingText: { color: "#9ca3af", fontSize: 13 },
  scriptPanel: {
    backgroundColor: "#1f2937",
    borderRadius: 12,
    padding: 12,
    maxHeight: 220,
    borderColor: "#374151",
    borderWidth: 1,
  },
  scriptHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    marginBottom: 8,
  },
  scriptTitle: { color: "#f3f4f6", fontWeight: "700" },
  scriptHint: { color: "#9ca3af", fontSize: 11 },
  scriptScroll: { maxHeight: 170 },
  scriptBody: { color: "#e5e7eb", fontSize: 15, lineHeight: 22 },
});
