import { useEffect, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  getMode,
  setMode,
  MODE_LABELS,
  MODE_BLURBS,
  type CloningMode,
} from "../lib/cloningMode";
import { getInferUrl, setInferUrl, pingInfer } from "../lib/api";

type Props = {
  onClose: () => void;
  referenceText: string;
  onReferenceTextChange: (t: string) => void;
};

export function SettingsScreen({
  onClose,
  referenceText,
  onReferenceTextChange,
}: Props) {
  const [mode, setLocalMode] = useState<CloningMode>("ivc");
  const [url, setUrl] = useState("");
  const [status, setStatus] = useState<{
    ok: boolean;
    backend?: string;
    detail?: string;
  } | null>(null);

  useEffect(() => {
    void getMode().then(setLocalMode);
    void getInferUrl().then(setUrl);
    void pingInfer().then(setStatus);
  }, []);

  async function pickMode(m: CloningMode) {
    setLocalMode(m);
    await setMode(m);
  }

  async function saveUrl() {
    await setInferUrl(url);
    setStatus(await pingInfer());
  }

  async function testConnection() {
    setStatus(null);
    setStatus(await pingInfer());
  }

  return (
    <View style={styles.root}>
      <View style={styles.headerRow}>
        <Pressable onPress={onClose} style={styles.back}>
          <Text style={styles.backText}>←</Text>
        </Pressable>
        <Text style={styles.title}>Settings</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <Section label="Cloning mode">
          <Text style={styles.sectionHelp}>
            Pick how the app clones your voice. You can switch any time. PVC
            voices have to be created from scratch — they aren&apos;t auto-converted.
          </Text>
          <ModeCard
            mode="ivc"
            selected={mode === "ivc"}
            onPress={() => pickMode("ivc")}
          />
          <ModeCard
            mode="pvc"
            selected={mode === "pvc"}
            onPress={() => pickMode("pvc")}
          />
          <Text style={styles.activeNote}>
            Active default · {MODE_LABELS[mode]}
          </Text>
        </Section>

        <Section label="Inference service">
          <TextInput
            value={url}
            onChangeText={setUrl}
            placeholder="http://192.168.1.42:7860"
            placeholderTextColor="#6b7280"
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.input}
          />
          <Text style={styles.hint}>
            iOS sim: localhost:7860 · Android emu: 10.0.2.2:7860 · Real device:
            your Mac&apos;s LAN IP
          </Text>
          <View style={styles.row}>
            <Pressable style={styles.btnPrimary} onPress={saveUrl}>
              <Text style={styles.btnPrimaryText}>Save</Text>
            </Pressable>
            <Pressable style={styles.btnSecondary} onPress={testConnection}>
              <Text style={styles.btnSecondaryText}>Test</Text>
            </Pressable>
            {status && (
              <Text
                style={{
                  color: status.ok ? "#10b981" : "#ef4444",
                  fontSize: 13,
                }}
              >
                {status.ok
                  ? `up · ${status.backend ?? "?"}`
                  : `down · ${status.detail ?? "?"}`}
              </Text>
            )}
          </View>
        </Section>

        <Section label="Bangla reference transcript">
          <TextInput
            value={referenceText}
            onChangeText={onReferenceTextChange}
            placeholder="The text you read aloud while recording. Only needed for Bangla."
            placeholderTextColor="#6b7280"
            multiline
            style={[styles.input, { minHeight: 100 }]}
          />
          <Text style={styles.hint}>
            IndicF5 needs this for Bangla cloning alignment. Optional otherwise.
          </Text>
        </Section>

        <Pressable
          style={styles.about}
          onPress={() =>
            Alert.alert(
              "About PVC training",
              "v1 training concatenates your samples into one extended reference, " +
                "which gives the speaker model a more stable embedding. It does NOT " +
                "do real Coqui XTTS fine-tuning yet — that needs GPU + heavy " +
                "ML deps. The interface is built so a real fine-tune drops in later.",
            )
          }
        >
          <Text style={styles.aboutText}>About PVC training →</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function Section({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <View style={{ marginBottom: 28 }}>
      <Text style={styles.sectionLabel}>{label}</Text>
      <View style={{ marginTop: 10, gap: 10 }}>{children}</View>
    </View>
  );
}

function ModeCard({
  mode,
  selected,
  onPress,
}: {
  mode: CloningMode;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.card, selected && styles.cardSelected]}
    >
      <View style={styles.cardHead}>
        <Text style={styles.cardLabel}>{MODE_LABELS[mode]}</Text>
        <View
          style={[
            styles.radio,
            selected && { borderColor: "#10b981", backgroundColor: "#10b981" },
          ]}
        />
      </View>
      <Text style={styles.cardBlurb}>{MODE_BLURBS[mode]}</Text>
      <View style={styles.cardMeta}>
        {mode === "ivc" ? (
          <>
            <Pill text="30–60s sample" />
            <Pill text="seconds to generate" />
            <Pill text="works today" />
          </>
        ) : (
          <>
            <Pill text="20 min sample" />
            <Pill text="train once, reuse" />
            <Pill text="more consistent" />
          </>
        )}
      </View>
    </Pressable>
  );
}

function Pill({ text }: { text: string }) {
  return (
    <View style={styles.pill}>
      <Text style={styles.pillText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0a0f1f" },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 12,
  },
  back: { padding: 6 },
  backText: { color: "#f3f4f6", fontSize: 22 },
  title: { color: "#f3f4f6", fontSize: 22, fontWeight: "800" },
  scroll: { padding: 18, paddingBottom: 80 },
  sectionLabel: {
    color: "#9ca3af",
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  sectionHelp: { color: "#6b7280", fontSize: 13, marginBottom: 4 },
  activeNote: { color: "#10b981", fontSize: 12, marginTop: 6 },
  card: {
    backgroundColor: "#111827",
    borderRadius: 14,
    padding: 16,
    borderWidth: 1.5,
    borderColor: "#1f2937",
  },
  cardSelected: { borderColor: "#10b981" },
  cardHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  cardLabel: { color: "#f3f4f6", fontSize: 16, fontWeight: "800" },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: "#374151",
  },
  cardBlurb: { color: "#9ca3af", fontSize: 13, marginTop: 8, lineHeight: 19 },
  cardMeta: { flexDirection: "row", gap: 6, marginTop: 12, flexWrap: "wrap" },
  pill: {
    backgroundColor: "#1f2937",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  pillText: { color: "#9ca3af", fontSize: 11 },
  input: {
    color: "#f3f4f6",
    backgroundColor: "#1f2937",
    borderColor: "#374151",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  hint: { color: "#6b7280", fontSize: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 4 },
  btnPrimary: {
    backgroundColor: "#10b981",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  btnPrimaryText: { color: "white", fontWeight: "700" },
  btnSecondary: {
    borderWidth: 1,
    borderColor: "#374151",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
  },
  btnSecondaryText: { color: "#f3f4f6", fontWeight: "700" },
  about: { paddingVertical: 12, alignItems: "flex-start" },
  aboutText: { color: "#60a5fa", fontSize: 13 },
});
