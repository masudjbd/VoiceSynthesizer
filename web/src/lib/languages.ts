export type LanguageCode = "en" | "es" | "ar" | "hi" | "bn" | "ru";

export type Language = {
  code: LanguageCode;
  label: string;
  nativeLabel: string;
  rtl: boolean;
  experimental?: boolean;
};

export const LANGUAGES: Language[] = [
  { code: "en", label: "English", nativeLabel: "English", rtl: false },
  { code: "es", label: "Spanish", nativeLabel: "Español", rtl: false },
  { code: "ar", label: "Arabic", nativeLabel: "العربية", rtl: true },
  { code: "hi", label: "Hindi", nativeLabel: "हिन्दी", rtl: false },
  { code: "ru", label: "Russian", nativeLabel: "Русский", rtl: false },
  { code: "bn", label: "Bengali", nativeLabel: "বাংলা", rtl: false, experimental: true },
];

export const LANGUAGE_BY_CODE = Object.fromEntries(
  LANGUAGES.map((l) => [l.code, l]),
) as Record<LanguageCode, Language>;

export function isLanguage(code: string): code is LanguageCode {
  return code in LANGUAGE_BY_CODE;
}
