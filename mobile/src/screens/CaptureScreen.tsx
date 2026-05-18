import { errMsg } from "../lib/errMsg";
import { useState } from "react";
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as Haptics from "expo-haptics";
import { startRecording, stopRecording, type Recorder } from "../lib/recorder";

export type RawCapture = {
  uri: string;
  name: string;
  mime: string;
  durationS: number;
  source: "record" | "upload";
};

type ActiveVoice = {
  id: string;
  name: string;
  status?: string;
  mode?: string;
};

type Props = {
  onCaptured: (c: RawCapture) => void;
  activeVoice?: ActiveVoice | null;
  onUseActive?: () => void;
};

export function CaptureScreen({
  onCaptured,
  activeVoice,
  onUseActive,
}: Props) {
  const showQuickStart =
    !!(activeVoice && activeVoice.id && activeVoice.status === "ready");
  const [recording, setRecording] = useState<Recorder | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [tickHandle, setTickHandle] = useState<ReturnType<typeof setInterval> | null>(
    null,
  );
  const recordingActive = recording != null;

  async function toggleRecord() {
    if (recording) {
      try {
        const { uri, durationS, mime, name } = await stopRecording(recording);
        if (tickHandle) clearInterval(tickHandle);
        setTickHandle(null);
        setRecording(null);
        setElapsedMs(0);
        onCaptured({ uri, name, mime, durationS, source: "record" });
      } catch (e) {
        Alert.alert("recording failed", errMsg(e));
      }
    } else {
      try {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        const r = await startRecording();
        const start = Date.now();
        const id = setInterval(() => setElapsedMs(Date.now() - start), 100);
        setTickHandle(id);
        setRecording(r);
      } catch (e) {
        Alert.alert("microphone unavailable", errMsg(e));
      }
    }
  }

  async function pickFile() {
    if (recording) return;
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: "audio/*",
        copyToCacheDirectory: true,
      });
      if (res.canceled) return;
      const f = res.assets[0];
      onCaptured({
        uri: f.uri,
        name: f.name,
        mime: f.mimeType ?? "audio/mpeg",
        durationS: 0,
        source: "upload",
      });
    } catch (e) {
      Alert.alert("upload failed", errMsg(e));
    }
  }

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.title}>Speak in another tongue</Text>
        <Text style={styles.sub}>
          Give us a clean voice sample. 30 seconds is enough.
        </Text>
      </View>

      {showQuickStart && activeVoice && onUseActive && (
        <Pressable onPress={onUseActive} style={styles.quickStart}>
          <View style={{ flex: 1 }}>
            <Text style={styles.quickStartLabel}>
              Saved voice ready
            </Text>
            <Text style={styles.quickStartName}>
              {activeVoice.name}{" "}
              <Text style={styles.quickStartMode}>
                · {activeVoice.mode?.toUpperCase() ?? "PVC"}
              </Text>
            </Text>
          </View>
          <Text style={styles.quickStartArrow}>→</Text>
        </Pressable>
      )}

      <View style={styles.actions}>
        <Pressable
          onPress={toggleRecord}
          style={[
            styles.bigBtn,
            recordingActive ? styles.bigBtnRecActive : styles.bigBtnRec,
          ]}
        >
          <Text style={styles.bigDot}>●</Text>
          <Text style={styles.bigLabel}>
            {recordingActive ? "Stop" : "Record"}
          </Text>
          {recordingActive && (
            <Text style={styles.elapsed}>{fmt(elapsedMs)}</Text>
          )}
        </Pressable>

        <View style={styles.divider}>
          <View style={styles.divLine} />
          <Text style={styles.divText}>or</Text>
          <View style={styles.divLine} />
        </View>

        <Pressable
          onPress={pickFile}
          disabled={recordingActive}
          style={[
            styles.bigBtn,
            styles.bigBtnUp,
            recordingActive && { opacity: 0.4 },
          ]}
        >
          <Text style={styles.upArrow}>↑</Text>
          <Text style={styles.bigLabel}>Upload audio</Text>
          <Text style={styles.fineprint}>wav · mp3 · m4a · ogg · webm</Text>
        </Pressable>
      </View>
    </View>
  );
}

function fmt(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, "0")}`;
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: 22, justifyContent: "center" },
  header: { marginBottom: 36 },
  title: { color: "#f3f4f6", fontSize: 30, fontWeight: "800" },
  sub: { color: "#9ca3af", fontSize: 14, marginTop: 8 },
  actions: { gap: 22 },
  bigBtn: {
    paddingVertical: 36,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  bigBtnRec: {
    borderWidth: 2,
    borderColor: "#dc2626",
    backgroundColor: "rgba(220,38,38,0.08)",
  },
  bigBtnRecActive: { backgroundColor: "#dc2626" },
  bigBtnUp: { backgroundColor: "#10b981" },
  bigDot: { color: "white", fontSize: 38 },
  bigLabel: { color: "white", fontSize: 22, fontWeight: "800" },
  elapsed: {
    color: "white",
    fontSize: 14,
    fontVariant: ["tabular-nums"],
    opacity: 0.85,
  },
  upArrow: { color: "white", fontSize: 32, fontWeight: "800" },
  fineprint: { color: "rgba(255,255,255,0.75)", fontSize: 12 },
  divider: { flexDirection: "row", alignItems: "center", gap: 12 },
  divLine: { flex: 1, height: 1, backgroundColor: "#374151" },
  divText: { color: "#6b7280", fontSize: 12 },
  quickStart: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#0f2a1f",
    borderColor: "#10b981",
    borderWidth: 1.5,
    padding: 14,
    borderRadius: 14,
    marginBottom: 24,
  },
  quickStartLabel: {
    color: "#10b981",
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 1,
    fontWeight: "700",
  },
  quickStartName: { color: "#f3f4f6", fontSize: 17, fontWeight: "700", marginTop: 4 },
  quickStartMode: { color: "#9ca3af", fontSize: 12, fontWeight: "600" },
  quickStartArrow: { color: "#10b981", fontSize: 26, fontWeight: "800" },
});
