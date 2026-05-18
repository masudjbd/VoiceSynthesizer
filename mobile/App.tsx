import { useEffect, useState } from "react";
import {
  Pressable,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { CaptureScreen, type RawCapture } from "./src/screens/CaptureScreen";
import {
  ProcessingScreen,
  type ProcessedSample,
} from "./src/screens/ProcessingScreen";
import { ComposeScreen } from "./src/screens/ComposeScreen";
import { VideoScreen } from "./src/screens/VideoScreen";
import { SettingsScreen } from "./src/screens/SettingsScreen";
import { VoicesScreen } from "./src/screens/VoicesScreen";
import { HistoryScreen } from "./src/screens/HistoryScreen";
import { pingInfer, type HealthStatus } from "./src/lib/api";
import { getMode, subscribeMode, type CloningMode } from "./src/lib/cloningMode";
import { errMsg } from "./src/lib/errMsg";
import type { ReelClip } from "./src/components/LanguageReel";
import { getServerVoice, type ServerVoice } from "./src/lib/serverVoices";

const REFERENCE_KEY = "bn_reference_text";
const ACTIVE_VOICE_KEY = "active_server_voice_id";

type Screen =
  | "capture"
  | "processing"
  | "compose"
  | "video"
  | "settings"
  | "voices"
  | "history";

export default function App() {
  const [screen, setScreen] = useState<Screen>("capture");
  const [returnTo, setReturnTo] = useState<Screen>("capture");
  const [capture, setCapture] = useState<RawCapture | null>(null);
  const [sample, setSample] = useState<ProcessedSample | null>(null);
  const [clip, setClip] = useState<ReelClip | null>(null);

  const [activeVoice, setActiveVoice] = useState<ServerVoice | null>(null);
  const [mode, setLocalMode] = useState<CloningMode>("ivc");

  const [referenceText, setReferenceText] = useState("");
  const [health, setHealth] = useState<HealthStatus | null>(null);

  useEffect(() => {
    void AsyncStorage.getItem(REFERENCE_KEY).then(
      (v) => v && setReferenceText(v),
    );
    void AsyncStorage.getItem(ACTIVE_VOICE_KEY).then(async (id) => {
      if (!id) return;
      try {
        const v = await getServerVoice(id);
        setActiveVoice(v);
      } catch (e) {
        console.warn("active voice restore failed:", errMsg(e));
        await AsyncStorage.removeItem(ACTIVE_VOICE_KEY);
      }
    });
    void getMode().then(setLocalMode);
    const unsub = subscribeMode(setLocalMode);
    void refreshHealth();
    return unsub;
  }, []);

  useEffect(() => {
    void AsyncStorage.setItem(REFERENCE_KEY, referenceText);
  }, [referenceText]);

  useEffect(() => {
    if (activeVoice?.id) {
      void AsyncStorage.setItem(ACTIVE_VOICE_KEY, activeVoice.id);
    } else {
      void AsyncStorage.removeItem(ACTIVE_VOICE_KEY);
    }
  }, [activeVoice?.id]);

  async function refreshHealth() {
    setHealth(await pingInfer());
  }

  // Poll faster while the model is warming so the dot updates promptly.
  useEffect(() => {
    if (!health?.warming) return;
    const id = setInterval(() => void refreshHealth(), 1500);
    return () => clearInterval(id);
  }, [health?.warming]);

  function reset() {
    setCapture(null);
    setSample(null);
    setClip(null);
    setScreen("capture");
  }

  function openSettings() {
    setReturnTo(screen === "settings" ? "capture" : screen);
    setScreen("settings");
  }
  function openVoices() {
    setReturnTo(screen === "voices" ? "capture" : screen);
    setScreen("voices");
  }
  function openHistory() {
    setReturnTo(screen === "history" ? "capture" : screen);
    setScreen("history");
  }

  const usingTrainedVoice = !!(
    activeVoice &&
    activeVoice.id &&
    (activeVoice.status === "ready" || activeVoice.mode === "ivc")
  );

  function selectVoice(v: ServerVoice | null) {
    setActiveVoice(v && v.id ? v : null);
    if (v && v.status === "ready") {
      setSample(null);
      setCapture(null);
      setScreen("compose");
    } else {
      setScreen(returnTo);
    }
  }

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar barStyle="light-content" />

      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <View style={styles.brandRow}>
            <Text style={styles.brand}>VoiceSynthesizer</Text>
            <ModeBadge mode={mode} />
          </View>
          {screen !== "settings" && screen !== "voices" && screen !== "history" && (
            <ProgressDots
              screen={screen}
              onJump={(s) => setScreen(s)}
              canJumpTo={(s) =>
                canShowScreen(s, {
                  capture,
                  sample,
                  clip,
                  voice: activeVoice,
                })
              }
            />
          )}
        </View>
        <Pressable onPress={openHistory} style={styles.iconBtn}>
          <Text style={styles.iconText}>📜</Text>
        </Pressable>
        <Pressable onPress={openVoices} style={styles.iconBtn}>
          <Text style={styles.iconText}>👤</Text>
        </Pressable>
        <Pressable onPress={openSettings} style={styles.iconBtn}>
          <View style={[styles.dot, { backgroundColor: dotColor(health) }]} />
          <Text style={styles.iconText}>⚙</Text>
        </Pressable>
      </View>

      <View style={styles.body}>
        {screen === "capture" && (
          <CaptureScreen
            onCaptured={(c) => {
              setCapture(c);
              setSample(null);
              setClip(null);
              setActiveVoice(null);
              setScreen("processing");
              void refreshHealth();
            }}
            activeVoice={
              activeVoice && activeVoice.id
                ? {
                    id: activeVoice.id,
                    name: activeVoice.name,
                    status: activeVoice.status,
                    mode: activeVoice.mode,
                  }
                : null
            }
            onUseActive={() => {
              setSample(null);
              setCapture(null);
              setScreen("compose");
            }}
          />
        )}

        {screen === "processing" && capture && (
          <ProcessingScreen
            capture={capture}
            onDone={(s) => {
              setSample(s);
              setScreen("compose");
            }}
            onCancel={reset}
          />
        )}

        {screen === "compose" && (sample || usingTrainedVoice) && (
          <ComposeScreen
            sample={sample}
            serverVoice={usingTrainedVoice ? activeVoice : null}
            initialReferenceText={referenceText || null}
            initialText={sample?.transcript || undefined}
            health={health}
            onBack={() =>
              setScreen(usingTrainedVoice ? "voices" : "capture")
            }
            onContinue={(c) => {
              setClip(c);
              setScreen("video");
            }}
          />
        )}

        {screen === "video" && clip && (
          <VideoScreen clip={clip} onBack={() => setScreen("compose")} />
        )}

        {screen === "settings" && (
          <SettingsScreen
            onClose={() => setScreen(returnTo)}
            referenceText={referenceText}
            onReferenceTextChange={setReferenceText}
          />
        )}

        {screen === "voices" && (
          <VoicesScreen
            onBack={() => setScreen(returnTo)}
            onSelect={selectVoice}
            selectedVoiceId={activeVoice?.id ?? null}
          />
        )}

        {screen === "history" && (
          <HistoryScreen onBack={() => setScreen(returnTo)} />
        )}
      </View>
    </SafeAreaView>
  );
}

function canShowScreen(
  s: Screen,
  state: {
    capture: RawCapture | null;
    sample: ProcessedSample | null;
    clip: ReelClip | null;
    voice: ServerVoice | null;
  },
): boolean {
  if (s === "capture") return true;
  if (s === "processing") return !!state.capture;
  if (s === "compose")
    return !!state.sample || !!(state.voice && state.voice.id);
  if (s === "video") return !!state.clip;
  return false;
}

function ProgressDots({
  screen,
  onJump,
  canJumpTo,
}: {
  screen: Screen;
  onJump: (s: Screen) => void;
  canJumpTo: (s: Screen) => boolean;
}) {
  const order: Screen[] = ["capture", "processing", "compose", "video"];
  const i = order.indexOf(screen);
  return (
    <View style={styles.dots}>
      {order.map((s, idx) => {
        const reachable = canJumpTo(s);
        const active = idx === i;
        return (
          <Pressable
            key={s}
            disabled={!reachable}
            onPress={() => onJump(s)}
            style={[
              styles.dotPill,
              active && styles.dotPillActive,
              !reachable && { opacity: 0.3 },
            ]}
          >
            <Text
              style={[
                styles.dotPillText,
                active && { color: "#0a0f1f", fontWeight: "800" },
              ]}
            >
              {idx + 1}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function dotColor(h: HealthStatus | null): string {
  if (!h) return "#9ca3af"; // unknown / first ping
  if (!h.ok) return "#ef4444"; // service down
  if (h.warmError) return "#ef4444"; // load failed
  if (h.warming) return "#f59e0b"; // amber while loading
  if (h.loaded === false) return "#f59e0b"; // up but not loaded yet
  return "#10b981"; // ready
}

function ModeBadge({ mode }: { mode: CloningMode }) {
  return (
    <View
      style={[
        styles.modeBadge,
        mode === "pvc"
          ? { backgroundColor: "#a855f7" }
          : { backgroundColor: "#3b82f6" },
      ]}
    >
      <Text style={styles.modeBadgeText}>{mode.toUpperCase()}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0a0f1f" },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 10,
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  brand: { color: "#f3f4f6", fontSize: 18, fontWeight: "800" },
  modeBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  modeBadgeText: { color: "white", fontSize: 9, fontWeight: "800" },
  iconBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#1f2937",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  iconText: { color: "#f3f4f6", fontSize: 16 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dots: { flexDirection: "row", gap: 6, marginTop: 6 },
  dotPill: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#1f2937",
  },
  dotPillActive: { backgroundColor: "#10b981" },
  dotPillText: { color: "#9ca3af", fontSize: 11 },
  body: { flex: 1 },
});
