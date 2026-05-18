import { StyleSheet, TextInput, View } from "react-native";
import { LANGUAGE_BY_CODE, type LanguageCode } from "../lib/languages";

type Props = {
  /** Detected source language. Drives RTL direction only. */
  language: LanguageCode;
  text: string;
  onTextChange: (t: string) => void;
};

export function ComposeRow({ language, text, onTextChange }: Props) {
  const meta = LANGUAGE_BY_CODE[language] ?? LANGUAGE_BY_CODE.en;

  return (
    <View style={styles.wrap}>
      <TextInput
        value={text}
        onChangeText={onTextChange}
        placeholder="Speak something — we'll transcribe it. You can also type / edit here."
        placeholderTextColor="#6b7280"
        multiline
        textAlignVertical="top"
        style={[styles.input, meta.rtl && styles.inputRtl]}
        textAlign={meta.rtl ? "right" : "left"}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: "#1f2937",
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#374151",
  },
  input: {
    color: "#f3f4f6",
    fontSize: 16,
    lineHeight: 24,
    paddingHorizontal: 16,
    paddingVertical: 16,
    minHeight: 200,
  },
  inputRtl: { textAlign: "right" },
});
