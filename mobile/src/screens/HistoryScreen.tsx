import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Audio } from "expo-av";
import { errMsg } from "../lib/errMsg";
import {
  clipAudioUrl,
  deleteAllClips,
  deleteClip,
  listClips,
  type ClipRecord,
} from "../lib/clipsHistory";
import { LANGUAGE_BY_CODE, type LanguageCode } from "../lib/languages";
import { shareFile } from "../lib/share";

type Props = { onBack: () => void };

export function HistoryScreen({ onBack }: Props) {
  const [clips, setClips] = useState<ClipRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      setClips(await listClips());
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    return () => {
      void soundRef.current?.unloadAsync();
    };
  }, [refresh]);

  async function play(c: ClipRecord) {
    try {
      if (playingId === c.id) {
        await soundRef.current?.stopAsync();
        await soundRef.current?.unloadAsync();
        soundRef.current = null;
        setPlayingId(null);
        return;
      }
      if (soundRef.current) {
        await soundRef.current.unloadAsync();
        soundRef.current = null;
      }
      await Audio.setAudioModeAsync({ playsInSilentModeIOS: true });
      const url = await clipAudioUrl(c.id);
      const { sound } = await Audio.Sound.createAsync(
        { uri: url },
        { shouldPlay: true },
      );
      soundRef.current = sound;
      setPlayingId(c.id);
      sound.setOnPlaybackStatusUpdate((s) => {
        if (s.isLoaded && s.didJustFinish) {
          setPlayingId(null);
          void sound.unloadAsync();
          soundRef.current = null;
        }
      });
    } catch (e) {
      Alert.alert("playback failed", errMsg(e));
    }
  }

  async function download(c: ClipRecord) {
    try {
      const url = await clipAudioUrl(c.id);
      await shareFile(url, {
        mimeType: "audio/wav",
        dialogTitle: `Save ${c.target_language.toUpperCase()} clip`,
        uti: "com.microsoft.waveform-audio",
      });
    } catch (e) {
      Alert.alert("share failed", errMsg(e));
    }
  }

  async function destroy(c: ClipRecord) {
    Alert.alert("Delete clip?", c.spoken_text || c.source_text, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteClip(c.id);
            if (playingId === c.id) {
              await soundRef.current?.unloadAsync();
              soundRef.current = null;
              setPlayingId(null);
            }
            await refresh();
          } catch (e) {
            Alert.alert("delete failed", errMsg(e));
          }
        },
      },
    ]);
  }

  async function clearAll() {
    Alert.alert(
      "Delete all clips?",
      `${clips.length} clip${clips.length === 1 ? "" : "s"} will be removed.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete all",
          style: "destructive",
          onPress: async () => {
            try {
              await deleteAllClips();
              await soundRef.current?.unloadAsync();
              soundRef.current = null;
              setPlayingId(null);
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
        <Text style={styles.title}>History</Text>
        <Pressable onPress={refresh} style={styles.refresh}>
          <Text style={styles.refreshText}>↻</Text>
        </Pressable>
        {clips.length > 0 && (
          <Pressable onPress={clearAll} style={styles.clearAll}>
            <Text style={styles.clearAllText}>Clear all</Text>
          </Pressable>
        )}
      </View>

      {loading && (
        <View style={styles.center}>
          <ActivityIndicator color="#10b981" />
        </View>
      )}

      {err && !loading && <Text style={styles.err}>{err}</Text>}

      {!loading && !err && clips.length === 0 && (
        <Text style={styles.empty}>
          No clips yet. Generate one from the Compose screen and it&apos;ll
          show up here.
        </Text>
      )}

      <FlatList
        data={clips}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ padding: 16, gap: 10 }}
        renderItem={({ item }) => (
          <ClipRow
            clip={item}
            playing={playingId === item.id}
            onPlay={() => play(item)}
            onDownload={() => download(item)}
            onDelete={() => destroy(item)}
          />
        )}
      />
    </View>
  );
}

function ClipRow({
  clip,
  playing,
  onPlay,
  onDownload,
  onDelete,
}: {
  clip: ClipRecord;
  playing: boolean;
  onPlay: () => void;
  onDownload: () => void;
  onDelete: () => void;
}) {
  const lang =
    LANGUAGE_BY_CODE[clip.target_language as LanguageCode] ??
    LANGUAGE_BY_CODE.en;
  const dt = new Date(clip.created_at * 1000);

  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <Text style={styles.flag}>{lang.flag}</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardLang}>
            {lang.label}{" "}
            <Text style={styles.cardMeta}>· {fmt(dt)}</Text>
          </Text>
          {clip.voice_name && (
            <Text style={styles.cardMeta}>
              {clip.voice_name}{" "}
              {clip.voice_mode && (
                <Text style={styles.modeTag}>{clip.voice_mode.toUpperCase()}</Text>
              )}
            </Text>
          )}
        </View>
        <Text style={styles.duration}>
          {clip.duration_s.toFixed(1)}s
        </Text>
      </View>

      <Text
        style={[styles.spoken, lang.rtl && { writingDirection: "rtl" as const }]}
        numberOfLines={3}
      >
        {clip.spoken_text || clip.source_text}
      </Text>

      {clip.spoken_text &&
        clip.source_text &&
        clip.spoken_text !== clip.source_text && (
          <Text style={styles.source} numberOfLines={2}>
            from: {clip.source_text}
          </Text>
        )}

      <View style={styles.actions}>
        <Pressable
          onPress={onPlay}
          style={[styles.btn, playing ? styles.btnStop : styles.btnPlay]}
        >
          <Text style={styles.btnText}>{playing ? "⏸ Stop" : "▶ Play"}</Text>
        </Pressable>
        <Pressable onPress={onDownload} style={[styles.btn, styles.btnDownload]}>
          <Text style={styles.btnText}>↗ Share / Download</Text>
        </Pressable>
        <Pressable onPress={onDelete} style={[styles.btn, styles.btnDelete]}>
          <Text style={styles.btnText}>✕</Text>
        </Pressable>
      </View>
    </View>
  );
}

function fmt(d: Date): string {
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const yest = new Date(now);
  yest.setDate(yest.getDate() - 1);
  const isYest = d.toDateString() === yest.toDateString();
  const time = d.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
  if (sameDay) return `Today ${time}`;
  if (isYest) return `Yesterday ${time}`;
  return `${d.toLocaleDateString([], { month: "short", day: "numeric" })} ${time}`;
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
  clearAll: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#7f1d1d",
  },
  clearAllText: { color: "#fca5a5", fontSize: 12, fontWeight: "700" },
  center: { padding: 40, alignItems: "center" },
  err: { color: "#fca5a5", fontSize: 13, padding: 16 },
  empty: { color: "#6b7280", textAlign: "center", padding: 30 },
  card: {
    backgroundColor: "#111827",
    borderRadius: 14,
    padding: 12,
    gap: 10,
    borderWidth: 1,
    borderColor: "#1f2937",
  },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  flag: { fontSize: 26 },
  cardLang: { color: "#f3f4f6", fontSize: 15, fontWeight: "700" },
  cardMeta: { color: "#9ca3af", fontSize: 12, fontWeight: "400" },
  modeTag: {
    color: "white",
    backgroundColor: "#a855f7",
    fontSize: 10,
    fontWeight: "700",
    paddingHorizontal: 4,
    borderRadius: 3,
  },
  duration: {
    color: "#9ca3af",
    fontSize: 12,
    fontVariant: ["tabular-nums"],
  },
  spoken: {
    color: "#f3f4f6",
    fontSize: 15,
    lineHeight: 21,
    backgroundColor: "#0a0f1f",
    padding: 10,
    borderRadius: 8,
  },
  source: { color: "#6b7280", fontSize: 12, fontStyle: "italic" },
  actions: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  btn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  btnPlay: { backgroundColor: "#10b981" },
  btnStop: { backgroundColor: "#fbbf24" },
  btnDownload: { backgroundColor: "#1f2937" },
  btnDelete: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: "#7f1d1d",
    marginLeft: "auto",
  },
  btnText: { color: "white", fontSize: 13, fontWeight: "700" },
});
