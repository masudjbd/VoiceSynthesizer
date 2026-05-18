"use client";
import { useEffect, useState } from "react";
import { LANGUAGES, type LanguageCode, LANGUAGE_BY_CODE } from "@/lib/languages";

type Props = {
  defaultLanguage?: LanguageCode;
  onLanguageChange?: (lang: LanguageCode) => void;
  onScriptLoaded?: (body: string) => void;
};

export function ScriptDisplay({
  defaultLanguage = "en",
  onLanguageChange,
  onScriptLoaded,
}: Props) {
  const [lang, setLang] = useState<LanguageCode>(defaultLanguage);
  const [body, setBody] = useState<string>("");
  const [title, setTitle] = useState<string>("");
  const meta = LANGUAGE_BY_CODE[lang];

  useEffect(() => {
    onLanguageChange?.(lang);
    let cancelled = false;
    fetch(`/api/scripts/${lang}`)
      .then((r) => r.json())
      .then((j: { title: string; body: string }) => {
        if (cancelled) return;
        setBody(j.body ?? "");
        setTitle(j.title ?? "");
        if (j.body) onScriptLoaded?.(j.body);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [lang, onLanguageChange, onScriptLoaded]);

  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-wider text-[var(--muted)]">
            Read this aloud
          </div>
          <div className="font-medium">{title}</div>
        </div>
        <select
          value={lang}
          onChange={(e) => setLang(e.target.value as LanguageCode)}
          className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-sm"
        >
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </select>
      </div>

      <div
        dir={meta.rtl ? "rtl" : "ltr"}
        lang={lang}
        className="mt-4 max-h-96 overflow-y-auto whitespace-pre-wrap rounded-md bg-[var(--bg)] p-4 text-base leading-relaxed"
      >
        {body || "Loading…"}
      </div>

      <p className="mt-2 text-xs text-[var(--muted)]">
        Reading the same text in your own voice gives the cleanest cloning sample.
        Quiet room, mic close but not touching.
      </p>
    </div>
  );
}
