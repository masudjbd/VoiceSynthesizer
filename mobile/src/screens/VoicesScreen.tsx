import { errMsg } from "../lib/errMsg";
import { useEffect, useRef, useState, useCallback } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as Haptics from "expo-haptics";
import {
  createServerVoice,
  deleteSample,
  deleteServerVoice,
  getServerVoice,
  listServerVoices,
  patchServerVoice,
  sampleAudioUrl,
  trainedAudioUrl,
  trainServerVoice,
  uploadSample,
  type ServerVoice,
} from "../lib/serverVoices";
import { startRecording, stopRecording, type Recorder } from "../lib/recorder";
import { Audio } from "expo-av";

type Props = {
  onBack: () => void;
  onSelect: (v: ServerVoice | null) => void;
  selectedVoiceId: string | null;
};

export function VoicesScreen({ onBack, onSelect, selectedVoiceId }: Props) {
  const [voices, setVoices] = useState<ServerVoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [newName, setNewName] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      setVoices(await listServerVoices());
    } catch (e) {
      setErr(e instanceof Error ? e.message : "load failed");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function createPVC() {
    const name = newName.trim();
    if (!name) {
      Alert.alert("Name required", "Give your voice profile a short name.");
      return;
    }
    try {
      const v = await createServerVoice({ name, mode: "pvc" });
      setNewName("");
      setOpenId(v.id);
      await refresh();
    } catch (e) {
      Alert.alert("create failed", errMsg(e));
    }
  }

  async function destroy(v: ServerVoice) {
    Alert.alert(
      `Delete "${v.name}"?`,
      "All samples and the trained reference are removed from the server.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              await deleteServerVoice(v.id);
              if (openId === v.id) setOpenId(null);
              if (selectedVoiceId === v.id) onSelect(null);
              await refresh();
            } catch (e) {
              Alert.alert("delete failed", errMsg(e));
            }
          },
        },
      ],
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.headerRow}>
        <Pressable onPress={onBack} style={styles.back}>
          <Text style={styles.backText}>←</Text>
        </Pressable>
        <Text style={styles.title}>Voice profiles</Text>
        <Pressable onPress={refresh} style={styles.refresh}>
          <Text style={styles.refreshText}>↻</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.createCard}>
          <Text style={styles.createLabel}>New PVC voice</Text>
          <View style={styles.createRow}>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              placeholder="e.g. Masud"
              placeholderTextColor="#6b7280"
              style={styles.input}
              autoCapitalize="words"
            />
            <Pressable style={styles.btnCreate} onPress={createPVC}>
              <Text style={styles.btnCreateText}>Create</Text>
            </Pressable>
          </View>
          <Text style={styles.hint}>
            Add audio samples below until you reach the training threshold,
            then tap Train.
          </Text>
        </View>

        {loading && (
          <View style={styles.loading}>
            <ActivityIndicator color="#10b981" />
          </View>
        )}

        {err && <Text style={styles.err}>{err}</Text>}

        {!loading && voices.length === 0 && !err && (
          <Text style={styles.empty}>No voice profiles yet.</Text>
        )}

        {voices.map((v) => (
          <VoiceCard
            key={v.id}
            voice={v}
            open={openId === v.id}
            selected={selectedVoiceId === v.id}
            onToggle={() => setOpenId(openId === v.id ? null : v.id)}
            onSelect={() => onSelect(v)}
            onDelete={() => destroy(v)}
            onChange={refresh}
          />
        ))}
      </ScrollView>
    </View>
  );
}

function VoiceCard({
  voice,
  open,
  selected,
  onToggle,
  onSelect,
  onDelete,
  onChange,
}: {
  voice: ServerVoice;
  open: boolean;
  selected: boolean;
  onToggle: () => void;
  onSelect: () => void;
  onDelete: () => void;
  onChange: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState<Recorder | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(voice.name);
  const [editingTranscript, setEditingTranscript] = useState(false);
  const [draftTranscript, setDraftTranscript] = useState(voice.transcript ?? "");
  const recordingActive = recording != null;

  // Auto-poll while a training job is in progress.
  useEffect(() => {
    if (voice.status !== "training") return;
    let cancelled = false;
    const id = setInterval(async () => {
      try {
        const fresh = await getServerVoice(voice.id);
        if (!cancelled && fresh.status !== voice.status) onChange();
      } catch {}
    }, 2000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [voice.id, voice.status, onChange]);

  // Re-sync drafts when underlying voice changes (e.g. after refresh).
  useEffect(() => {
    if (!editingName) setDraftName(voice.name);
  }, [voice.name, editingName]);
  useEffect(() => {
    if (!editingTranscript) setDraftTranscript(voice.transcript ?? "");
  }, [voice.transcript, editingTranscript]);

  const totalMin = voice.total_duration_s / 60;
  const minRequiredMin = voice.min_required_s / 60;
  const progress = Math.min(1, voice.total_duration_s / voice.min_required_s);

  async function saveName() {
    const next = draftName.trim();
    if (!next || next === voice.name) {
      setEditingName(false);
      setDraftName(voice.name);
      return;
    }
    setBusy(true);
    try {
      await patchServerVoice(voice.id, { name: next });
      setEditingName(false);
      onChange();
    } catch (e) {
      Alert.alert("rename failed", errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveTranscript(clear = false) {
    setBusy(true);
    try {
      await patchServerVoice(voice.id, {
        transcript: clear ? null : draftTranscript.trim() || null,
      });
      setEditingTranscript(false);
      onChange();
    } catch (e) {
      Alert.alert("save failed", errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function recordSample() {
    if (recording) {
      try {
        const r = await stopRecording(recording);
        setRecording(null);
        setBusy(true);
        await uploadSample(voice.id, { uri: r.uri, name: r.name, mime: r.mime });
        onChange();
      } catch (e) {
        Alert.alert("record failed", errMsg(e));
      } finally {
        setBusy(false);
      }
    } else {
      try {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        const r = await startRecording();
        setRecording(r);
      } catch (e) {
        Alert.alert("microphone unavailable", errMsg(e));
      }
    }
  }

  async function uploadAudioFile() {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: "audio/*",
        copyToCacheDirectory: true,
      });
      if (res.canceled) return;
      const f = res.assets[0];
      setBusy(true);
      await uploadSample(voice.id, {
        uri: f.uri,
        name: f.name,
        mime: f.mimeType ?? "audio/mpeg",
      });
      onChange();
    } catch (e) {
      Alert.alert("upload failed", errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function removeSample(sampleId: string) {
    setBusy(true);
    try {
      await deleteSample(voice.id, sampleId);
      onChange();
    } catch (e) {
      Alert.alert("remove failed", errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function train() {
    setBusy(true);
    try {
      await trainServerVoice(voice.id);
      onChange();
    } catch (e) {
      Alert.alert("train failed", errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.voiceCard, selected && styles.voiceCardSelected]}>
      <View style={styles.voiceHead}>
        <View style={{ flex: 1 }}>
          {editingName ? (
            <View style={styles.nameEditRow}>
              <TextInput
                value={draftName}
                onChangeText={setDraftName}
                onSubmitEditing={saveName}
                autoFocus
                selectTextOnFocus
                style={styles.nameEditInput}
              />
              <Pressable onPress={saveName} style={styles.nameEditBtn}>
                <Text style={styles.nameEditBtnText}>{busy ? "…" : "Save"}</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setDraftName(voice.name);
                  setEditingName(false);
                }}
                style={styles.nameEditCancel}
              >
                <Text style={styles.nameEditCancelText}>✕</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              onLongPress={() => setEditingName(true)}
              onPress={onToggle}
              style={styles.nameRow}
            >
              <Text style={styles.voiceName}>{voice.name}</Text>
              <Pressable
                onPress={() => setEditingName(true)}
                style={styles.editIcon}
                hitSlop={8}
              >
                <Text style={styles.editIconText}>✎</Text>
              </Pressable>
            </Pressable>
          )}
          <View style={styles.voiceMetaRow}>
            <Badge mode={voice.mode} />
            <StatusBadge status={voice.status} />
            <Text style={styles.voiceMeta}>
              {voice.samples.length} sample{voice.samples.length === 1 ? "" : "s"} ·{" "}
              {totalMin.toFixed(1)} min
            </Text>
          </View>
        </View>
        <Pressable onPress={onToggle} hitSlop={10} style={{ padding: 4 }}>
          <Text style={styles.voiceCaret}>{open ? "⌃" : "⌄"}</Text>
        </Pressable>
      </View>

      {voice.mode === "pvc" && (
        <View style={styles.progressWrap}>
          <View style={styles.progressBar}>
            <View
              style={[styles.progressFill, { width: `${progress * 100}%` }]}
            />
          </View>
          <Text style={styles.progressText}>
            {totalMin.toFixed(1)} / {minRequiredMin.toFixed(0)} min
            {voice.can_train ? " · ready to train" : ""}
          </Text>
        </View>
      )}

      {voice.error && (
        <Text style={styles.errorText}>error · {voice.error}</Text>
      )}

      {open && (
        <View style={styles.voiceBody}>
          <View style={styles.actionRow}>
            <Pressable
              onPress={recordSample}
              disabled={busy}
              style={[
                styles.actionBtn,
                recordingActive ? styles.actionBtnRecActive : styles.actionBtnRec,
              ]}
            >
              <Text style={styles.actionBtnText}>
                {recordingActive ? "● Stop" : "● Record"}
              </Text>
            </Pressable>
            <Pressable
              onPress={uploadAudioFile}
              disabled={busy || recordingActive}
              style={[styles.actionBtn, styles.actionBtnUpload]}
            >
              <Text style={styles.actionBtnText}>↑ Upload</Text>
            </Pressable>
            <Pressable
              onPress={train}
              disabled={!voice.can_train || busy || recordingActive}
              style={[
                styles.actionBtn,
                voice.status === "ready"
                  ? styles.actionBtnRetrain
                  : styles.actionBtnTrain,
                (!voice.can_train || busy) && { opacity: 0.4 },
              ]}
            >
              <Text style={styles.actionBtnText}>
                {voice.status === "ready" ? "Re-train" : "Train"}
              </Text>
            </Pressable>
          </View>

          {(busy || voice.status === "training") && (
            <View style={styles.busyRow}>
              <ActivityIndicator size="small" color="#10b981" />
              <Text style={styles.busyText}>
                {voice.status === "training" ? "training…" : "working…"}
              </Text>
            </View>
          )}

          <View style={styles.transcriptCard}>
            <View style={styles.transcriptHead}>
              <Text style={styles.transcriptLabel}>
                Reference transcript {voice.transcript ? "" : "(needed for Bangla)"}
              </Text>
              {!editingTranscript && (
                <Pressable onPress={() => setEditingTranscript(true)}>
                  <Text style={styles.transcriptEdit}>
                    {voice.transcript ? "Edit" : "Add"}
                  </Text>
                </Pressable>
              )}
            </View>
            {editingTranscript ? (
              <>
                <TextInput
                  value={draftTranscript}
                  onChangeText={setDraftTranscript}
                  multiline
                  placeholder="Paste the text spoken in your samples"
                  placeholderTextColor="#6b7280"
                  style={styles.transcriptInput}
                />
                <View style={styles.transcriptActions}>
                  <Pressable
                    onPress={() => saveTranscript(false)}
                    style={styles.transcriptSave}
                  >
                    <Text style={styles.transcriptSaveText}>Save</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setDraftTranscript(voice.transcript ?? "");
                      setEditingTranscript(false);
                    }}
                    style={styles.transcriptCancel}
                  >
                    <Text style={styles.transcriptCancelText}>Cancel</Text>
                  </Pressable>
                  {voice.transcript && (
                    <Pressable
                      onPress={() => saveTranscript(true)}
                      style={styles.transcriptClear}
                    >
                      <Text style={styles.transcriptClearText}>Clear</Text>
                    </Pressable>
                  )}
                </View>
              </>
            ) : voice.transcript ? (
              <Text style={styles.transcriptBody} numberOfLines={3}>
                {voice.transcript}
              </Text>
            ) : (
              <Text style={styles.transcriptEmpty}>
                Not set. Bangla synthesis needs this for IndicF5 alignment.
              </Text>
            )}
          </View>

          {voice.samples.length > 0 && (
            <View style={styles.samplesList}>
              {voice.samples.map((s) => (
                <SampleRow
                  key={s.id}
                  voiceId={voice.id}
                  sampleId={s.id}
                  durationS={s.duration_s}
                  onDelete={() => removeSample(s.id)}
                />
              ))}
            </View>
          )}

          {voice.status === "ready" && voice.trained_path && (
            <PlayTrainedRow voiceId={voice.id} />
          )}

          <View style={styles.footRow}>
            <Pressable onPress={onSelect} style={styles.useBtn}>
              <Text style={styles.useBtnText}>
                {selected ? "✓ Active voice" : "Use this voice"}
              </Text>
            </Pressable>
            <Pressable onPress={onDelete} style={styles.delBtn}>
              <Text style={styles.delBtnText}>Delete</Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

function Badge({ mode }: { mode: "ivc" | "pvc" }) {
  return (
    <View
      style={[
        styles.badge,
        mode === "pvc" ? styles.badgePvc : styles.badgeIvc,
      ]}
    >
      <Text style={styles.badgeText}>{mode.toUpperCase()}</Text>
    </View>
  );
}

function SampleRow({
  voiceId,
  sampleId,
  durationS,
  onDelete,
}: {
  voiceId: string;
  sampleId: string;
  durationS: number;
  onDelete: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState(false);
  const soundRef = useRef<Audio.Sound | null>(null);

  useEffect(
    () => () => {
      void soundRef.current?.unloadAsync();
    },
    [],
  );

  async function togglePlay() {
    if (playing) {
      await soundRef.current?.stopAsync();
      await soundRef.current?.unloadAsync();
      soundRef.current = null;
      setPlaying(false);
      return;
    }
    setBusy(true);
    try {
      const url = await sampleAudioUrl(voiceId, sampleId);
      await Audio.setAudioModeAsync({ playsInSilentModeIOS: true });
      const { sound } = await Audio.Sound.createAsync({ uri: url }, { shouldPlay: true });
      soundRef.current = sound;
      setPlaying(true);
      sound.setOnPlaybackStatusUpdate((s) => {
        if (s.isLoaded && s.didJustFinish) {
          setPlaying(false);
          void sound.unloadAsync();
          soundRef.current = null;
        }
      });
    } catch (e) {
      Alert.alert("playback failed", errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.sampleRow}>
      <Pressable onPress={togglePlay} disabled={busy} style={styles.samplePlay}>
        {busy ? (
          <ActivityIndicator size="small" color="white" />
        ) : (
          <Text style={styles.samplePlayText}>{playing ? "⏸" : "▶"}</Text>
        )}
      </Pressable>
      <Text style={styles.sampleName}>{sampleId}</Text>
      <Text style={styles.sampleDur}>{durationS.toFixed(1)}s</Text>
      <Pressable onPress={onDelete} style={styles.sampleDel}>
        <Text style={styles.sampleDelText}>✕</Text>
      </Pressable>
    </View>
  );
}

function PlayTrainedRow({ voiceId }: { voiceId: string }) {
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const soundRef = useRef<Audio.Sound | null>(null);

  useEffect(
    () => () => {
      void soundRef.current?.unloadAsync();
    },
    [],
  );

  async function toggle() {
    if (playing) {
      await soundRef.current?.stopAsync();
      await soundRef.current?.unloadAsync();
      soundRef.current = null;
      setPlaying(false);
      return;
    }
    setBusy(true);
    try {
      const url = await trainedAudioUrl(voiceId);
      await Audio.setAudioModeAsync({ playsInSilentModeIOS: true });
      const { sound } = await Audio.Sound.createAsync({ uri: url }, { shouldPlay: true });
      soundRef.current = sound;
      setPlaying(true);
      sound.setOnPlaybackStatusUpdate((s) => {
        if (s.isLoaded && s.didJustFinish) {
          setPlaying(false);
          void sound.unloadAsync();
          soundRef.current = null;
        }
      });
    } catch (e) {
      Alert.alert("playback failed", errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Pressable onPress={toggle} disabled={busy} style={styles.trainedRow}>
      {busy ? (
        <ActivityIndicator size="small" color="#10b981" />
      ) : (
        <Text style={styles.trainedRowIcon}>{playing ? "⏸" : "▶"}</Text>
      )}
      <Text style={styles.trainedRowText}>
        Preview trained reference (concatenated samples)
      </Text>
    </Pressable>
  );
}

function StatusBadge({ status }: { status: ServerVoice["status"] }) {
  const colors: Record<string, string> = {
    draft: "#6b7280",
    training: "#f59e0b",
    ready: "#10b981",
    failed: "#ef4444",
  };
  return (
    <View style={[styles.badge, { backgroundColor: colors[status] }]}>
      <Text style={styles.badgeText}>{status}</Text>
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
  title: { color: "#f3f4f6", fontSize: 22, fontWeight: "800", flex: 1 },
  refresh: { padding: 6 },
  refreshText: { color: "#f3f4f6", fontSize: 18 },
  scroll: { padding: 18, paddingBottom: 80, gap: 14 },
  createCard: {
    backgroundColor: "#111827",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#1f2937",
    gap: 8,
  },
  createLabel: {
    color: "#9ca3af",
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  createRow: { flexDirection: "row", gap: 10 },
  input: {
    flex: 1,
    color: "#f3f4f6",
    backgroundColor: "#1f2937",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  hint: { color: "#6b7280", fontSize: 12 },
  btnCreate: {
    backgroundColor: "#10b981",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    justifyContent: "center",
  },
  btnCreateText: { color: "white", fontWeight: "700" },
  loading: { padding: 24, alignItems: "center" },
  err: { color: "#fca5a5", fontSize: 13, paddingVertical: 8 },
  empty: { color: "#6b7280", textAlign: "center", paddingVertical: 24 },
  voiceCard: {
    backgroundColor: "#111827",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#1f2937",
  },
  voiceCardSelected: { borderColor: "#10b981" },
  voiceHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  voiceName: { color: "#f3f4f6", fontSize: 16, fontWeight: "700" },
  voiceMetaRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 },
  voiceMeta: { color: "#9ca3af", fontSize: 12 },
  voiceCaret: { color: "#9ca3af", fontSize: 18 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  editIcon: { paddingHorizontal: 6 },
  editIconText: { color: "#6b7280", fontSize: 14 },
  nameEditRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  nameEditInput: {
    flex: 1,
    color: "#f3f4f6",
    backgroundColor: "#1f2937",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 16,
    fontWeight: "700",
  },
  nameEditBtn: {
    backgroundColor: "#10b981",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  nameEditBtnText: { color: "white", fontWeight: "700", fontSize: 13 },
  nameEditCancel: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  nameEditCancelText: { color: "#9ca3af", fontSize: 16 },
  transcriptCard: {
    backgroundColor: "#0a0f1f",
    borderRadius: 10,
    padding: 10,
    gap: 8,
    borderWidth: 1,
    borderColor: "#1f2937",
  },
  transcriptHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
  },
  transcriptLabel: { color: "#9ca3af", fontSize: 11, textTransform: "uppercase", letterSpacing: 0.8 },
  transcriptEdit: { color: "#60a5fa", fontSize: 12, fontWeight: "700" },
  transcriptBody: { color: "#f3f4f6", fontSize: 13, lineHeight: 18 },
  transcriptEmpty: { color: "#6b7280", fontSize: 12, fontStyle: "italic" },
  transcriptInput: {
    color: "#f3f4f6",
    backgroundColor: "#1f2937",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    minHeight: 80,
  },
  transcriptActions: { flexDirection: "row", gap: 6 },
  transcriptSave: {
    backgroundColor: "#10b981",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  transcriptSaveText: { color: "white", fontWeight: "700", fontSize: 12 },
  transcriptCancel: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#374151",
  },
  transcriptCancelText: { color: "#9ca3af", fontSize: 12 },
  transcriptClear: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#7f1d1d",
    marginLeft: "auto",
  },
  transcriptClearText: { color: "#fca5a5", fontSize: 12 },
  samplePlay: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#10b981",
    alignItems: "center",
    justifyContent: "center",
  },
  samplePlayText: { color: "white", fontSize: 12 },
  trainedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: "#0a0f1f",
    borderWidth: 1,
    borderColor: "#10b98144",
  },
  trainedRowIcon: { color: "#10b981", fontSize: 18, width: 22, textAlign: "center" },
  trainedRowText: { color: "#d1fae5", fontSize: 13, flex: 1 },
  progressWrap: { marginTop: 12 },
  progressBar: {
    height: 6,
    borderRadius: 3,
    backgroundColor: "#1f2937",
    overflow: "hidden",
  },
  progressFill: { height: 6, backgroundColor: "#10b981" },
  progressText: { color: "#9ca3af", fontSize: 11, marginTop: 4 },
  errorText: { color: "#fca5a5", fontSize: 12, marginTop: 6 },
  voiceBody: { marginTop: 12, gap: 12 },
  actionRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  actionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  actionBtnRec: { borderWidth: 1, borderColor: "#dc2626" },
  actionBtnRecActive: { backgroundColor: "#dc2626" },
  actionBtnUpload: { backgroundColor: "#10b981" },
  actionBtnTrain: { backgroundColor: "#3b82f6" },
  actionBtnRetrain: {
    borderWidth: 1,
    borderColor: "#3b82f6",
    backgroundColor: "transparent",
  },
  actionBtnText: { color: "white", fontWeight: "700", fontSize: 13 },
  busyRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  busyText: { color: "#9ca3af", fontSize: 12 },
  samplesList: {
    backgroundColor: "#0a0f1f",
    borderRadius: 10,
    padding: 8,
    gap: 4,
    maxHeight: 180,
  },
  sampleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  sampleName: { color: "#9ca3af", fontFamily: "Courier", fontSize: 11, flex: 1 },
  sampleDur: { color: "#9ca3af", fontSize: 12 },
  sampleDel: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#7f1d1d",
  },
  sampleDelText: { color: "white", fontSize: 11 },
  footRow: { flexDirection: "row", gap: 8 },
  useBtn: {
    flex: 1,
    backgroundColor: "#1f2937",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  useBtnText: { color: "white", fontWeight: "700" },
  delBtn: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: "#7f1d1d",
  },
  delBtnText: { color: "white", fontWeight: "700" },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  badgeIvc: { backgroundColor: "#3b82f6" },
  badgePvc: { backgroundColor: "#a855f7" },
  badgeText: { color: "white", fontSize: 10, fontWeight: "800" },
});
