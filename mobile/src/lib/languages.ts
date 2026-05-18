export type LanguageCode = "en" | "es" | "ar" | "hi" | "ru" | "bn";

export type Language = {
  code: LanguageCode;
  label: string;
  nativeLabel: string;
  flag: string; // unicode flag emoji
  bgColor: string; // muted card background
  rtl: boolean;
  experimental?: boolean;
};

export const LANGUAGES: Language[] = [
  {
    code: "en",
    label: "English",
    nativeLabel: "English",
    flag: "🇺🇸",
    bgColor: "#1a3c8d",
    rtl: false,
  },
  {
    code: "es",
    label: "Spanish",
    nativeLabel: "Español",
    flag: "🇪🇸",
    bgColor: "#aa151b",
    rtl: false,
  },
  {
    code: "ru",
    label: "Russian",
    nativeLabel: "Русский",
    flag: "🇷🇺",
    bgColor: "#0033a0",
    rtl: false,
  },
  {
    code: "hi",
    label: "Hindi",
    nativeLabel: "हिन्दी",
    flag: "🇮🇳",
    bgColor: "#138808",
    rtl: false,
  },
  {
    code: "ar",
    label: "Arabic",
    nativeLabel: "العربية",
    flag: "🇸🇦",
    bgColor: "#006c35",
    rtl: true,
  },
  {
    code: "bn",
    label: "Bangla",
    nativeLabel: "বাংলা",
    flag: "🇧🇩",
    bgColor: "#006a4e",
    rtl: false,
  },
];

export const LANGUAGE_BY_CODE = Object.fromEntries(
  LANGUAGES.map((l) => [l.code, l]),
) as Record<LanguageCode, Language>;
