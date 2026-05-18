import { errMsg } from "../lib/errMsg";
import { useEffect, useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  deleteVoice,
  listVoices,
  saveVoice,
  type SavedVoice,
} from "../lib/voiceLibrary";
import type { Sample } from "./CaptureRow";

type Props = {
  current: SavedVoice | null;
  pendingSample: Sample | null;
  onSelect: (v: SavedVoice | null) => void;
};

export function VoicePicker({ current, pendingSample, onSelect }: Props) {
  const [open, setOpen] = useState(false);
  const [voices, setVoices] = useState<SavedVoice[]>([]);
  const [saveName, setSaveName] = useState("");
  const [saving, setSaving] = useState(false);

  async function refresh() {
    setVoices(await listVoices());
  }

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    if (open) void refresh();
  }, [open]);

  async function doSave() {
    if (!pendingSample) return;
    if (!saveName.trim()) {
      Alert.alert("Name required", "Give this voice a short name.");
      return;
    }
    setSaving(true);
    try {
      const v = await saveVoice({
        name: saveName.trim(),
        sampleUri: pendingSample.uri,
        sampleName: pendingSample.name,
        sampleMime: pendingSample.mime,
        durationS: pendingSample.durationS,
        copyToStable: true,
      });
      setSaveName("");
      onSelect(v);
      await refresh();
    } catch (e) {
      Alert.alert("save failed", errMsg(e));
    } finally {
      setSaving(false);
    }
  }

  async function doDelete(v: SavedVoice) {
    Alert.alert(`Delete "${v.name}"?`, "Sample and any cached clips are removed.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          await deleteVoice(v.id);
          if (current?.id === v.id) onSelect(null);
          await refresh();
        },
      },
    ]);
  }

  const label = current?.name ?? (pendingSample ? "unsaved sample" : "no voice");

  return (
    <View>
      <Pressable style={styles.chip} onPress={() => setOpen(true)}>
        <Text style={styles.chipIcon}>🎤</Text>
        <Text numberOfLines={1} style={styles.chipText}>
          {label}
        </Text>
        <Text style={styles.chipCaret}>⌄</Text>
      </Pressable>

      <Modal visible={open} animationType="slide" transparent onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.bg} onPress={() => setOpen(false)}>
          <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.title}>Voices</Text>

            {pendingSample && !current && (
              <View style={styles.savePanel}>
                <Text style={styles.savePanelLabel}>
                  Save the current sample
                </Text>
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <TextInput
                    value={saveName}
                    onChangeText={setSaveName}
                    placeholder="e.g. Masud"
                    placeholderTextColor="#6b7280"
                    style={styles.saveInput}
                    autoFocus
                    autoCapitalize="words"
                  />
                  <Pressable
                    style={[styles.saveBtn, saving && { opacity: 0.5 }]}
                    onPress={doSave}
                    disabled={saving}
                  >
                    <Text style={styles.saveBtnText}>{saving ? "…" : "Save"}</Text>
                  </Pressable>
                </View>
              </View>
            )}

            <ScrollView style={{ maxHeight: 360 }}>
              {voices.length === 0 ? (
                <Text style={styles.empty}>
                  No saved voices yet. Record or upload, then save with a name.
                </Text>
              ) : (
                voices.map((v) => (
                  <View
                    key={v.id}
                    style={[
                      styles.row,
                      current?.id === v.id && styles.rowActive,
                    ]}
                  >
                    <Pressable
                      style={{ flex: 1 }}
                      onPress={() => {
                        onSelect(v);
                        setOpen(false);
                      }}
                    >
                      <Text style={styles.rowName}>{v.name}</Text>
                      <Text style={styles.rowMeta}>
                        {v.durationS.toFixed(1)}s ·{" "}
                        {new Date(v.createdAt).toLocaleDateString()}
                        {v.sampleTranscript ? " · transcript" : ""}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => doDelete(v)}
                      style={styles.delBtn}
                      accessibilityLabel="Delete voice"
                    >
                      <Text style={styles.delBtnText}>✕</Text>
                    </Pressable>
                  </View>
                ))
              )}
            </ScrollView>

            {current && (
              <Pressable
                style={styles.unselect}
                onPress={() => {
                  onSelect(null);
                  setOpen(false);
                }}
              >
                <Text style={styles.unselectText}>
                  Use the unsaved sample instead
                </Text>
              </Pressable>
            )}

            <Pressable style={styles.close} onPress={() => setOpen(false)}>
              <Text style={styles.closeText}>Close</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#1f2937",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    maxWidth: 180,
  },
  chipIcon: { fontSize: 16 },
  chipText: { color: "#f3f4f6", fontSize: 13, fontWeight: "600", flexShrink: 1 },
  chipCaret: { color: "#9ca3af", fontSize: 12 },
  bg: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
  card: {
    backgroundColor: "#0f172a",
    padding: 20,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    maxHeight: "85%",
  },
  title: { color: "#f3f4f6", fontSize: 20, fontWeight: "800", marginBottom: 14 },
  savePanel: {
    backgroundColor: "#1f2937",
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  savePanelLabel: {
    color: "#9ca3af",
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 8,
  },
  saveInput: {
    flex: 1,
    color: "#f3f4f6",
    backgroundColor: "#0f172a",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  saveBtn: {
    backgroundColor: "#10b981",
    paddingHorizontal: 16,
    justifyContent: "center",
    borderRadius: 8,
  },
  saveBtnText: { color: "white", fontWeight: "700" },
  empty: {
    color: "#6b7280",
    textAlign: "center",
    paddingVertical: 24,
    fontSize: 13,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  rowActive: { backgroundColor: "#1f2937" },
  rowName: { color: "#f3f4f6", fontSize: 16, fontWeight: "600" },
  rowMeta: { color: "#9ca3af", fontSize: 12, marginTop: 2 },
  delBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#7f1d1d",
  },
  delBtnText: { color: "white", fontSize: 14 },
  unselect: { paddingVertical: 12, alignItems: "center" },
  unselectText: { color: "#60a5fa", fontSize: 13 },
  close: {
    marginTop: 8,
    borderWidth: 1,
    borderColor: "#374151",
    paddingVertical: 12,
    borderRadius: 999,
    alignItems: "center",
  },
  closeText: { color: "#f3f4f6", fontWeight: "700" },
});
