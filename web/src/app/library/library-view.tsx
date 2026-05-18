"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { LANGUAGES, LANGUAGE_BY_CODE, type LanguageCode } from "@/lib/languages";
import { LibraryActions } from "./library-actions";

type VoiceRow = {
  id: string;
  name: string;
  sourceType: string;
  languageHint: string | null;
  durationS: number | null;
  clipCount: number;
  createdAt: Date;
};

type ClipRow = {
  id: string;
  voiceId: string;
  language: string;
  text: string;
  createdAt: Date;
};

type Sort = "recent" | "oldest" | "name" | "clips";
type LangFilter = "all" | LanguageCode;

export function LibraryView({
  voices,
  clips,
}: {
  voices: VoiceRow[];
  clips: ClipRow[];
}) {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [voiceLang, setVoiceLang] = useState<LangFilter>("all");
  const [clipLang, setClipLang] = useState<LangFilter>("all");
  const [clipSearch, setClipSearch] = useState("");

  const filteredVoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    let rows = voices.filter((v) => {
      if (q && !v.name.toLowerCase().includes(q)) return false;
      if (voiceLang !== "all" && v.languageHint !== voiceLang) return false;
      return true;
    });
    rows = [...rows].sort((a, b) => {
      switch (sort) {
        case "recent":
          return +new Date(b.createdAt) - +new Date(a.createdAt);
        case "oldest":
          return +new Date(a.createdAt) - +new Date(b.createdAt);
        case "name":
          return a.name.localeCompare(b.name);
        case "clips":
          return b.clipCount - a.clipCount;
      }
    });
    return rows;
  }, [voices, search, voiceLang, sort]);

  const filteredClips = useMemo(() => {
    const q = clipSearch.trim().toLowerCase();
    return clips.filter((c) => {
      if (clipLang !== "all" && c.language !== clipLang) return false;
      if (q && !c.text.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [clips, clipLang, clipSearch]);

  return (
    <>
      <section className="mt-8">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-xs uppercase tracking-wider text-[var(--muted)]">
            Voices ({filteredVoices.length}
            {filteredVoices.length !== voices.length ? ` / ${voices.length}` : ""})
          </h2>
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search voices…"
            className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
          <select
            value={voiceLang}
            onChange={(e) => setVoiceLang(e.target.value as LangFilter)}
            className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          >
            <option value="all">all recording langs</option>
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
            className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          >
            <option value="recent">most recent</option>
            <option value="oldest">oldest</option>
            <option value="name">name</option>
            <option value="clips">most clips</option>
          </select>
        </div>

        {filteredVoices.length === 0 ? (
          <div className="mt-3 rounded-md border border-dashed border-[var(--border)] p-6 text-center text-sm text-[var(--muted)]">
            {voices.length === 0 ? (
              <>
                No voices yet.{" "}
                <Link href="/voices/new" className="underline">
                  Create one
                </Link>
                .
              </>
            ) : (
              "No matches."
            )}
          </div>
        ) : (
          <ul className="mt-3 space-y-2">
            {filteredVoices.map((v) => (
              <li
                key={v.id}
                className="flex items-center justify-between rounded-md border border-[var(--border)] bg-[var(--bg-card)] p-3"
              >
                <Link href={`/voices/${v.id}`} className="flex-1">
                  <div className="font-medium">{v.name}</div>
                  <div className="text-xs text-[var(--muted)]">
                    {v.sourceType} ·{" "}
                    {v.durationS ? `${Math.round(v.durationS)}s` : "?"}
                    {v.languageHint
                      ? ` · ${LANGUAGE_BY_CODE[v.languageHint as LanguageCode]?.label ?? v.languageHint}`
                      : ""}
                    {" · "}
                    {v.clipCount} clip{v.clipCount === 1 ? "" : "s"} ·{" "}
                    {new Date(v.createdAt).toLocaleDateString()}
                  </div>
                </Link>
                <LibraryActions voiceId={v.id} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-12">
        <h2 className="text-xs uppercase tracking-wider text-[var(--muted)]">
          Clips ({filteredClips.length}
          {filteredClips.length !== clips.length ? ` / ${clips.length}` : ""})
        </h2>

        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]">
          <input
            value={clipSearch}
            onChange={(e) => setClipSearch(e.target.value)}
            placeholder="Search clip text…"
            className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
          <select
            value={clipLang}
            onChange={(e) => setClipLang(e.target.value as LangFilter)}
            className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          >
            <option value="all">all languages</option>
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </div>

        {filteredClips.length === 0 ? (
          <div className="mt-3 rounded-md border border-dashed border-[var(--border)] p-6 text-center text-sm text-[var(--muted)]">
            {clips.length === 0 ? "No clips yet." : "No matches."}
          </div>
        ) : (
          <ul className="mt-3 space-y-2 text-sm">
            {filteredClips.slice(0, 50).map((c) => {
              const lang = LANGUAGE_BY_CODE[c.language as LanguageCode];
              return (
                <li
                  key={c.id}
                  className="flex items-center justify-between gap-3 rounded-md border border-[var(--border)] bg-[var(--bg-card)] p-3"
                >
                  <span className="rounded bg-[var(--bg)] px-2 py-0.5 text-xs uppercase">
                    {c.language}
                  </span>
                  <Link
                    href={`/voices/${c.voiceId}`}
                    dir={lang?.rtl ? "rtl" : "ltr"}
                    className="flex-1 truncate hover:underline"
                  >
                    {c.text}
                  </Link>
                  <span className="text-xs text-[var(--muted)]">
                    {new Date(c.createdAt).toLocaleDateString()}
                  </span>
                </li>
              );
            })}
            {filteredClips.length > 50 && (
              <li className="text-center text-xs text-[var(--muted)]">
                showing first 50 of {filteredClips.length}
              </li>
            )}
          </ul>
        )}
      </section>
    </>
  );
}
