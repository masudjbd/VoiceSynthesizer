import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Dimensions,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewToken,
} from "react-native";
import { Audio } from "expo-av";
import * as Haptics from "expo-haptics";
import { LANGUAGES, type Language, type LanguageCode } from "../lib/languages";
import { synthesize, translateText, type SynthResult } from "../lib/api";
import { synthesizeWithVoice, type ServerVoice } from "../lib/serverVoices";
import { saveBytes } from "../lib/saveBytes";
import type { Sample } from "./CaptureRow";

export type ReelClip = {
  language: LanguageCode;
  languageLabel: string;
  text: string;
  audioUri: string;
  durationS: number;
};

type Props = {
  sample: Sample | null;
  /** When set, the reel synthesizes via /voices/{id}/synthesize instead of inline. */
  serverVoice?: ServerVoice | null;
  text: string;
  /** Language the text was authored in. The server auto-translates per card. */
  sourceLanguage?: LanguageCode;
  referenceText?: string | null;
  /** Health snapshot — used to show targeted "Bangla model loading" hints
   *  on the bn card on first call. */
  health?: {
    indicLoaded?: boolean;
    indicWarming?: boolean;
  } | null;
  /** Pre-translated transcripts (from ProcessingScreen) keyed by target lang.
   *  When the visible `text` matches `initialTranslationsForText`, we use these
   *  instead of refetching. As soon as the user edits `text`, they're ignored. */
  initialTranslations?: Partial<Record<LanguageCode, string>> | null;
  initialTranslationsForText?: string | null;
  onClipReady?: (clip: ReelClip) => void;
};

type CardState = {
  status: "idle" | "loading" | "ready" | "playing" | "error";
  result?: SynthResult;
  error?: string;
  /** Translation of the source text into this card's language. */
  translation?: string;
  /** True while the translation is in flight (pre-fetch or on-demand). */
  translating?: boolean;
};

const { height } = Dimensions.get("window");
const CARD_HEIGHT = Math.min(420, Math.round(height * 0.55));

export function LanguageReel({
  sample,
  serverVoice,
  text,
  sourceLanguage,
  referenceText,
  health,
  initialTranslations,
  initialTranslationsForText,
  onClipReady,
}: Props) {
  function buildInitialStates(): Record<LanguageCode, CardState> {
    const seedable =
      !!initialTranslations &&
      !!initialTranslationsForText &&
      initialTranslationsForText === text;
    return Object.fromEntries(
      LANGUAGES.map((l) => {
        const seeded = seedable ? initialTranslations?.[l.code] : undefined;
        return [
          l.code,
          { status: "idle", translation: seeded } as CardState,
        ];
      }),
    ) as Record<LanguageCode, CardState>;
  }

  const [states, setStates] = useState<Record<LanguageCode, CardState>>(
    buildInitialStates,
  );
  const soundRef = useRef<Audio.Sound | null>(null);

  // Reset all card state when the sample/voice or text changes — old clips are
  // stale. Re-seed from initialTranslations when the text still matches.
  useEffect(() => {
    setStates(buildInitialStates());
    void unloadSound();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sample?.uri, serverVoice?.id, serverVoice?.status, text]);

  // Pre-fetch translations for all non-source languages, debounced so we don't
  // hammer Google Translate on every keystroke.
  useEffect(() => {
    if (!text.trim() || !sourceLanguage) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      // For each language, fetch translation if not already present/in-flight.
      LANGUAGES.forEach((l) => {
        if (l.code === sourceLanguage) return;
        setStates((prev) => {
          const cur = prev[l.code];
          if (cur.translation || cur.translating) return prev;
          return { ...prev, [l.code]: { ...cur, translating: true } };
        });
        void translateText(text, sourceLanguage, l.code)
          .then((out) => {
            if (ctrl.signal.aborted) return;
            setStates((prev) => ({
              ...prev,
              [l.code]: { ...prev[l.code], translation: out, translating: false },
            }));
          })
          .catch((e) => {
            if (ctrl.signal.aborted) return;
            console.warn(`translate ${l.code} failed:`, e);
            setStates((prev) => ({
              ...prev,
              [l.code]: { ...prev[l.code], translating: false },
            }));
          });
      });
    }, 500);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [text, sourceLanguage]);

  async function unloadSound() {
    if (soundRef.current) {
      try {
        await soundRef.current.unloadAsync();
      } catch {}
      soundRef.current = null;
    }
  }

  async function runSynth(l: Language): Promise<SynthResult> {
    if (serverVoice) {
      const out = await synthesizeWithVoice({
        voiceId: serverVoice.id,
        language: l.code,
        text,
        sourceLanguage,
        referenceText: referenceText ?? serverVoice.transcript ?? undefined,
      });
      const saved = await saveBytes(
        out.audioBuf,
        "audio/wav",
        `clip-${Date.now()}-${l.code}.wav`,
      );
      return {
        audioUri: saved.uri,
        durationS: out.durationS,
        sampleRate: out.sampleRate,
        backend: serverVoice.mode === "pvc" ? "pvc" : "ivc",
        spokenText: out.spokenText,
      };
    }
    if (!sample) throw new Error("no sample loaded");
    return await synthesize({
      sampleUri: sample.uri,
      sampleMime: sample.mime,
      sampleName: sample.name,
      language: l.code,
      text,
      sourceLanguage,
      referenceText,
    });
  }

  async function generate(l: Language) {
    const haveSource = serverVoice || sample;
    if (!haveSource || !text.trim()) return;
    if (
      l.code === "bn" &&
      !referenceText &&
      !serverVoice?.transcript
    ) {
      setStates((s) => ({
        ...s,
        [l.code]: {
          status: "error",
          error: "Bangla needs a transcript of your sample (set in Settings).",
        },
      }));
      return;
    }
    setStates((s) => ({ ...s, [l.code]: { status: "loading" } }));
    try {
      const result = await runSynth(l);
      setStates((s) => ({
        ...s,
        [l.code]: {
          status: "ready",
          result,
          translation: result.spokenText,
        },
      }));
      onClipReady?.({
        language: l.code,
        languageLabel: l.label,
        text: result.spokenText ?? text,
        audioUri: result.audioUri,
        durationS: result.durationS,
      });
      void play(l, result);
    } catch (e) {
      setStates((s) => ({
        ...s,
        [l.code]: {
          status: "error",
          error: e instanceof Error ? e.message : "synthesis failed",
        },
      }));
    }
  }

  async function play(l: Language, override?: SynthResult) {
    const state = states[l.code];
    const result = override ?? state.result;
    if (!result) return;
    await unloadSound();
    try {
      await Audio.setAudioModeAsync({ playsInSilentModeIOS: true });
      const { sound } = await Audio.Sound.createAsync(
        { uri: result.audioUri },
        { shouldPlay: true },
      );
      soundRef.current = sound;
      setStates((s) => ({ ...s, [l.code]: { ...s[l.code], status: "playing" } }));
      sound.setOnPlaybackStatusUpdate((st) => {
        if (!st.isLoaded) return;
        if (st.didJustFinish) {
          setStates((s) => ({
            ...s,
            [l.code]: { ...s[l.code], status: "ready" },
          }));
        }
      });
    } catch (e) {
      setStates((s) => ({
        ...s,
        [l.code]: {
          status: "error",
          error: e instanceof Error ? e.message : "playback failed",
        },
      }));
    }
  }

  function onPress(l: Language) {
    void Haptics.selectionAsync();
    const state = states[l.code];
    if (state.status === "loading") return;
    if (state.status === "playing") {
      void unloadSound();
      setStates((s) => ({ ...s, [l.code]: { ...s[l.code], status: "ready" } }));
      return;
    }
    if (state.status === "ready") {
      void play(l);
      return;
    }
    void generate(l);
  }

  const visibleRef = useRef<LanguageCode>(LANGUAGES[0].code);
  const onViewable = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    if (viewableItems[0]?.item) {
      visibleRef.current = (viewableItems[0].item as Language).code;
    }
  }).current;

  const disabled = !(serverVoice || sample) || !text.trim();

  return (
    <FlatList
      data={LANGUAGES}
      keyExtractor={(l) => l.code}
      pagingEnabled
      decelerationRate="fast"
      snapToInterval={CARD_HEIGHT + 12}
      snapToAlignment="start"
      showsVerticalScrollIndicator={false}
      onViewableItemsChanged={onViewable}
      contentContainerStyle={styles.listPad}
      renderItem={({ item }) => (
        <ReelCard
          lang={item}
          state={states[item.code]}
          disabled={disabled}
          onPress={() => onPress(item)}
          loadingHint={loadingHintFor(item.code, states[item.code], health)}
          translation={states[item.code].translation}
          translating={states[item.code].translating}
          isSourceLanguage={sourceLanguage === item.code}
        />
      )}
    />
  );
}

function loadingHintFor(
  code: LanguageCode,
  state: CardState,
  health: { indicLoaded?: boolean; indicWarming?: boolean } | null | undefined,
): string | null {
  if (state.status !== "loading") return null;
  if (code === "bn") {
    if (!health?.indicLoaded) {
      return "Downloading Bangla model (~1.5 GB) — first time only, ~30 s. Then generation begins.";
    }
    return "Bangla synthesis runs on CPU and takes ~20–30 s. Hang tight.";
  }
  return null;
}

function ReelCard({
  lang,
  state,
  disabled,
  onPress,
  loadingHint,
  translation,
  translating,
  isSourceLanguage,
}: {
  lang: Language;
  state: CardState;
  disabled: boolean;
  onPress: () => void;
  loadingHint?: string | null;
  translation?: string;
  translating?: boolean;
  isSourceLanguage?: boolean;
}) {
  const playing = state.status === "playing";
  const loading = state.status === "loading";

  return (
    <View style={[styles.card, { backgroundColor: lang.bgColor }]}>
      <Text style={styles.bgFlag}>{lang.flag}</Text>
      <View style={styles.cardOverlay}>
        <View>
          <Text style={styles.cardLabel}>{lang.label}</Text>
          <Text style={styles.cardNative}>{lang.nativeLabel}</Text>
          {lang.experimental && (
            <Text style={styles.cardBadge}>experimental</Text>
          )}
        </View>

        {loading && loadingHint && (
          <Text style={styles.cardHint}>{loadingHint}</Text>
        )}

        {!isSourceLanguage && (translating || translation) && (
          <View style={styles.translationBox}>
            {translating && !translation && (
              <View style={styles.translationSpinner}>
                <ActivityIndicator size="small" color="white" />
                <Text style={styles.translationLoading}>translating…</Text>
              </View>
            )}
            {translation && (
              <Text
                style={[
                  styles.cardTranslation,
                  lang.rtl && { writingDirection: "rtl" as const },
                ]}
                numberOfLines={3}
              >
                “{translation}”
              </Text>
            )}
          </View>
        )}

        {state.status === "error" && (
          <Text style={styles.cardError}>{state.error}</Text>
        )}

        <Pressable
          onPress={onPress}
          disabled={disabled || loading}
          style={[
            styles.playBtn,
            disabled && { opacity: 0.4 },
            playing && styles.playBtnActive,
          ]}
          accessibilityLabel={
            playing ? `Stop ${lang.label}` : `Play ${lang.label}`
          }
        >
          {loading ? (
            <ActivityIndicator size="small" color="#0f172a" />
          ) : (
            <Text style={styles.playIcon}>
              {playing ? "⏸" : state.status === "ready" ? "▶" : "▶"}
            </Text>
          )}
          <Text style={styles.playLabel}>
            {loading
              ? "Generating…"
              : playing
                ? "Playing"
                : state.status === "ready"
                  ? "Play again"
                  : "Play"}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  listPad: { paddingVertical: 6 },
  card: {
    height: CARD_HEIGHT,
    marginBottom: 12,
    borderRadius: 22,
    overflow: "hidden",
    justifyContent: "flex-end",
  },
  bgFlag: {
    fontSize: 360,
    position: "absolute",
    right: -40,
    top: -40,
    opacity: 0.25,
  },
  cardOverlay: {
    flex: 1,
    padding: 22,
    justifyContent: "space-between",
    backgroundColor: "rgba(0,0,0,0.15)",
  },
  cardLabel: { color: "white", fontSize: 38, fontWeight: "800" },
  cardNative: { color: "rgba(255,255,255,0.85)", fontSize: 16, marginTop: 2 },
  cardBadge: {
    marginTop: 8,
    color: "white",
    fontSize: 11,
    backgroundColor: "rgba(0,0,0,0.35)",
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  cardError: {
    color: "white",
    backgroundColor: "rgba(0,0,0,0.55)",
    padding: 10,
    borderRadius: 8,
    fontSize: 13,
  },
  cardHint: {
    color: "white",
    backgroundColor: "rgba(0,0,0,0.45)",
    padding: 10,
    borderRadius: 8,
    fontSize: 13,
    lineHeight: 18,
  },
  translationBox: {
    backgroundColor: "rgba(0,0,0,0.4)",
    padding: 10,
    borderRadius: 8,
  },
  translationSpinner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  translationLoading: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 13,
  },
  cardTranslation: {
    color: "white",
    fontSize: 16,
    lineHeight: 22,
    fontStyle: "italic",
  },
  playBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "white",
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderRadius: 999,
    alignSelf: "flex-start",
  },
  playBtnActive: { backgroundColor: "#fde68a" },
  playIcon: { color: "#0f172a", fontSize: 20 },
  playLabel: { color: "#0f172a", fontSize: 16, fontWeight: "700" },
});
