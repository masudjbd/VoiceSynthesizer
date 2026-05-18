import { errMsg } from "../lib/errMsg";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useVideoPlayer, VideoView } from "expo-video";
import {
  composeVideo,
  listTemplates,
  templatePreviewUrl,
  type Template,
} from "../lib/templates";
import { shareFile } from "../lib/share";
import type { ReelClip } from "../components/LanguageReel";

type Props = {
  clip: ReelClip;
  onBack: () => void;
};

type BgChoice =
  | { kind: "template"; template: Template }
  | { kind: "upload"; uri: string; mime: string; name: string };

export function VideoScreen({ clip, onBack }: Props) {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [previewMap, setPreviewMap] = useState<Record<string, string>>({});
  const [bg, setBg] = useState<BgChoice | null>(null);
  const [busy, setBusy] = useState(false);
  const [videoUri, setVideoUri] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const ts = await listTemplates();
        setTemplates(ts);
        const map: Record<string, string> = {};
        for (const t of ts) map[t.id] = await templatePreviewUrl(t);
        setPreviewMap(map);
        if (ts.length && !bg) setBg({ kind: "template", template: ts[0] });
      } catch (e) {
        setErr(`templates failed: ${e instanceof Error ? e.message : "?"}`);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function pickFromLibrary() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("photo library access denied");
      return;
    }
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.9,
    });
    if (r.canceled) return;
    const a = r.assets[0];
    setBg({
      kind: "upload",
      uri: a.uri,
      mime: a.mimeType ?? "image/jpeg",
      name: a.fileName ?? "background.jpg",
    });
    setVideoUri(null);
  }

  async function build() {
    if (!bg) return;
    setBusy(true);
    setErr(null);
    setVideoUri(null);
    try {
      const path = await composeVideo({
        audioUri: clip.audioUri,
        audioMime: "audio/wav",
        audioName: "voice.wav",
        templateId: bg.kind === "template" ? bg.template.id : undefined,
        backgroundUri: bg.kind === "upload" ? bg.uri : undefined,
        backgroundMime: bg.kind === "upload" ? bg.mime : undefined,
        backgroundName: bg.kind === "upload" ? bg.name : undefined,
        label: clip.languageLabel,
        sublabel: clip.text.slice(0, 60),
      });
      setVideoUri(path);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "compose failed");
    } finally {
      setBusy(false);
    }
  }

  async function doShare() {
    if (!videoUri) return;
    try {
      await shareFile(videoUri, {
        mimeType: "video/mp4",
        dialogTitle: "Share your VoiceSynthesizer clip",
        uti: "public.mpeg-4",
      });
    } catch (e) {
      Alert.alert("share failed", errMsg(e));
    }
  }

  return (
    <View style={styles.root}>
      <View style={styles.headerRow}>
        <Pressable onPress={onBack} style={styles.back}>
          <Text style={styles.backText}>←</Text>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Make it shareable</Text>
          <Text style={styles.sub}>
            Pick a background, render a vertical video, share it anywhere.
          </Text>
        </View>
      </View>

      {videoUri ? (
        <VideoPreview uri={videoUri} />
      ) : (
        <View style={styles.placeholder}>
          <Text style={styles.placeholderText}>Build a preview to see it here</Text>
        </View>
      )}

      <Text style={styles.sectionLabel}>Background</Text>
      <FlatList
        horizontal
        data={templates}
        keyExtractor={(t) => t.id}
        contentContainerStyle={{ paddingVertical: 4, gap: 8 }}
        showsHorizontalScrollIndicator={false}
        ListHeaderComponent={
          <Pressable onPress={pickFromLibrary} style={styles.uploadCard}>
            <Text style={styles.uploadCardIcon}>＋</Text>
            <Text style={styles.uploadCardText}>Upload</Text>
          </Pressable>
        }
        renderItem={({ item }) => {
          const selected =
            bg?.kind === "template" && bg.template.id === item.id;
          return (
            <Pressable
              onPress={() => {
                setBg({ kind: "template", template: item });
                setVideoUri(null);
              }}
              style={[styles.tplCard, selected && styles.tplCardSelected]}
            >
              {previewMap[item.id] ? (
                <Image
                  source={{ uri: previewMap[item.id] }}
                  style={styles.tplPreview}
                />
              ) : (
                <View style={[styles.tplPreview, { backgroundColor: "#1f2937" }]} />
              )}
              <Text style={styles.tplLabel}>{item.label}</Text>
            </Pressable>
          );
        }}
      />

      {bg?.kind === "upload" && (
        <View style={styles.uploadStrip}>
          <Image source={{ uri: bg.uri }} style={styles.uploadStripImg} />
          <Text style={styles.uploadStripText} numberOfLines={1}>
            {bg.name}
          </Text>
        </View>
      )}

      {err && <Text style={styles.err}>{err}</Text>}

      <View style={styles.cta}>
        <Pressable
          onPress={build}
          disabled={!bg || busy}
          style={[styles.buildBtn, (!bg || busy) && { opacity: 0.5 }]}
        >
          {busy ? (
            <ActivityIndicator color="white" />
          ) : (
            <Text style={styles.buildBtnText}>
              {videoUri ? "Re-render" : "Build video"}
            </Text>
          )}
        </Pressable>
        <Pressable
          onPress={doShare}
          disabled={!videoUri}
          style={[styles.shareBtn, !videoUri && { opacity: 0.4 }]}
        >
          <Text style={styles.shareBtnText}>↗ Share</Text>
        </Pressable>
      </View>
    </View>
  );
}

function VideoPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.play();
  });
  return (
    <View style={styles.preview}>
      <VideoView
        player={player}
        style={styles.previewVideo}
        contentFit="cover"
        nativeControls
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: 18, gap: 12 },
  headerRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  back: { padding: 4 },
  backText: { color: "#f3f4f6", fontSize: 22 },
  title: { color: "#f3f4f6", fontSize: 22, fontWeight: "800" },
  sub: { color: "#9ca3af", fontSize: 12, marginTop: 4 },
  placeholder: {
    aspectRatio: 9 / 16,
    maxHeight: 380,
    backgroundColor: "#1f2937",
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  placeholderText: { color: "#6b7280" },
  preview: {
    aspectRatio: 9 / 16,
    maxHeight: 380,
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: "black",
    alignSelf: "center",
  },
  previewVideo: { flex: 1, width: "100%" },
  sectionLabel: {
    color: "#9ca3af",
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 1,
    marginTop: 4,
  },
  tplCard: {
    width: 80,
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "transparent",
  },
  tplCardSelected: { borderColor: "#10b981" },
  tplPreview: { width: 76, height: 132 },
  tplLabel: { color: "#f3f4f6", fontSize: 11, padding: 4, textAlign: "center" },
  uploadCard: {
    width: 80,
    height: 132,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: "#374151",
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  uploadCardIcon: { color: "#9ca3af", fontSize: 28 },
  uploadCardText: { color: "#9ca3af", fontSize: 11 },
  uploadStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#1f2937",
    padding: 10,
    borderRadius: 10,
  },
  uploadStripImg: { width: 36, height: 36, borderRadius: 6 },
  uploadStripText: { color: "#f3f4f6", flex: 1 },
  err: { color: "#fca5a5", fontSize: 13 },
  cta: {
    flexDirection: "row",
    gap: 10,
    marginTop: "auto",
    paddingTop: 6,
  },
  buildBtn: {
    flex: 1,
    backgroundColor: "#10b981",
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: "center",
  },
  buildBtnText: { color: "white", fontWeight: "800", fontSize: 16 },
  shareBtn: {
    flex: 1,
    backgroundColor: "#1f2937",
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: "center",
  },
  shareBtnText: { color: "white", fontWeight: "800", fontSize: 16 },
});
