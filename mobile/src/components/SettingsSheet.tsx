import { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { getInferUrl, pingInfer, setInferUrl } from "../lib/api";

type Props = {
  open: boolean;
  onClose: () => void;
  referenceText: string;
  onReferenceTextChange: (t: string) => void;
};

export function SettingsSheet({
  open,
  onClose,
  referenceText,
  onReferenceTextChange,
}: Props) {
  const [url, setUrl] = useState("");
  const [status, setStatus] = useState<{
    ok: boolean;
    backend?: string;
    detail?: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    void getInferUrl().then(setUrl);
    void pingInfer().then(setStatus);
  }, [open]);

  async function save() {
    await setInferUrl(url);
    setStatus(await pingInfer());
  }

  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.bg} onPress={onClose}>
        <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
          <Text style={styles.title}>Settings</Text>

          <Text style={styles.label}>Inference service URL</Text>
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
            iOS sim: http://localhost:7860 · Android emu:
            http://10.0.2.2:7860 · Real device: your Mac&apos;s LAN IP
          </Text>
          <View style={styles.row}>
            <Pressable style={styles.btnPrimary} onPress={save}>
              <Text style={styles.btnPrimaryText}>Save & test</Text>
            </Pressable>
            {status && (
              <Text
                style={{ color: status.ok ? "#10b981" : "#ef4444", fontSize: 13 }}
              >
                {status.ok
                  ? `up · ${status.backend ?? "?"}`
                  : `down · ${status.detail ?? "?"}`}
              </Text>
            )}
          </View>

          <View style={{ height: 18 }} />

          <Text style={styles.label}>Bangla reference transcript</Text>
          <TextInput
            value={referenceText}
            onChangeText={onReferenceTextChange}
            placeholder="The exact text you spoke in your sample (only needed for Bangla)"
            placeholderTextColor="#6b7280"
            multiline
            style={[styles.input, { minHeight: 100 }]}
          />
          <Text style={styles.hint}>
            IndicF5 needs this for Bangla cloning. Optional otherwise.
          </Text>

          <View style={{ height: 18 }} />

          <Pressable style={styles.btnSecondary} onPress={onClose}>
            <Text style={styles.btnSecondaryText}>Done</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
  card: {
    backgroundColor: "#0f172a",
    padding: 20,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    maxHeight: "85%",
  },
  title: { color: "#f3f4f6", fontSize: 20, fontWeight: "800", marginBottom: 16 },
  label: { color: "#9ca3af", fontSize: 12, textTransform: "uppercase", letterSpacing: 1 },
  input: {
    marginTop: 6,
    color: "#f3f4f6",
    backgroundColor: "#1f2937",
    borderColor: "#374151",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  hint: { color: "#6b7280", fontSize: 12, marginTop: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12 },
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
    paddingVertical: 12,
    borderRadius: 999,
    alignItems: "center",
  },
  btnSecondaryText: { color: "#f3f4f6", fontWeight: "700" },
});
