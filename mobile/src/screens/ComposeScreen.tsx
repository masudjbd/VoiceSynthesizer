import { useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ComposeRow } from "../components/ComposeRow";
import { LanguageReel, type ReelClip } from "../components/LanguageReel";
import type { LanguageCode } from "../lib/languages";
import type { ServerVoice } from "../lib/serverVoices";
import type { ProcessedSample } from "./ProcessingScreen";

type Props = {
  sample: ProcessedSample | null;
  serverVoice?: ServerVoice | null;
  initialText?: string;
  initialLanguage?: LanguageCode;
  initialReferenceText?: string | null;
  health?: {
    loaded?: boolean;
    warming?: boolean;
    backend?: string;
    indicLoaded?: boolean;
    indicWarming?: boolean;
  } | null;
  onBack: () => void;
  onContinue: (clip: ReelClip) => void;
};

// Whisper detects ~100 languages; we only synthesize 6. Coerce anything else
// to "en" so we never pass a language code the LANGUAGE_BY_CODE lookup can't
// find (which would crash LanguageReel on `undefined.flag`).
const SUPPORTED: LanguageCode[] = ["en", "es", "ar", "hi", "ru", "bn"];
function coerceLang(detected?: string | null): LanguageCode {
  const lc = (detected ?? "").toLowerCase().slice(0, 2) as LanguageCode;
  return (SUPPORTED as string[]).includes(lc) ? (lc as LanguageCode) : "en";
}

export function ComposeScreen({
  sample,
  serverVoice,
  initialText,
  initialLanguage,
  initialReferenceText,
  health,
  onBack,
  onContinue,
}: Props) {
  const [language] = useState<LanguageCode>(
    coerceLang(initialLanguage ?? sample?.detectedLanguage),
  );
  const [text, setText] = useState(
    initialText ?? sample?.transcript ?? "",
  );
  const [latest, setLatest] = useState<ReelClip | null>(null);
  const transcribed = !!sample?.transcript;

  return (
    <View style={styles.root}>
      <View style={styles.headerRow}>
        <Pressable onPress={onBack} style={styles.back}>
          <Text style={styles.backText}>←</Text>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>
            {transcribed ? "What we heard" : "What should they say?"}
          </Text>
          <Text style={styles.sub}>
            {transcribed
              ? `Auto-transcribed from your voice (${language.toUpperCase()}). Each language card translates this and speaks it back in your voice.`
              : "Type a phrase, then swipe languages — each card translates and speaks it in your voice."}
          </Text>
        </View>
      </View>

      {health?.warming || health?.loaded === false ? (
        <View style={styles.warmBanner}>
          <Text style={styles.warmBannerText}>
            {health.warming
              ? `Warming up ${health.backend ?? "voice model"}… first generation will take a few extra seconds.`
              : "Voice model not loaded yet — tap a card and it'll start the moment the model is ready."}
          </Text>
        </View>
      ) : null}

      <View style={styles.compose}>
        <ComposeRow
          language={language}
          text={text}
          onTextChange={setText}
        />
      </View>

      <View style={styles.reel}>
        <LanguageReel
          sample={
            sample
              ? {
                  uri: sample.uri,
                  name: sample.name,
                  mime: sample.mime,
                  durationS: sample.durationS,
                  cleaned: sample.cleaned,
                  transcript: initialReferenceText ?? null,
                  transcriptLanguage: null,
                }
              : null
          }
          serverVoice={serverVoice ?? null}
          text={text}
          sourceLanguage={language}
          referenceText={initialReferenceText ?? null}
          health={health ?? null}
          initialTranslations={sample?.translations ?? null}
          initialTranslationsForText={sample?.transcript ?? null}
          onClipReady={setLatest}
        />
      </View>

      <Pressable
        onPress={() => latest && onContinue(latest)}
        disabled={!latest}
        style={[styles.continue, !latest && { opacity: 0.4 }]}
      >
        <Text style={styles.continueText}>
          {latest
            ? `Continue with ${latest.languageLabel} →`
            : "Generate one to continue"}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: 18, gap: 14 },
  headerRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  back: { padding: 4 },
  backText: { color: "#f3f4f6", fontSize: 22 },
  title: { color: "#f3f4f6", fontSize: 22, fontWeight: "800" },
  sub: { color: "#9ca3af", fontSize: 12, marginTop: 4 },
  compose: {},
  reel: { flex: 1 },
  continue: {
    backgroundColor: "#10b981",
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: "center",
  },
  continueText: { color: "white", fontWeight: "800", fontSize: 16 },
  warmBanner: {
    backgroundColor: "rgba(245,158,11,0.12)",
    borderColor: "#f59e0b",
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  warmBannerText: { color: "#fbbf24", fontSize: 12, lineHeight: 17 },
});
