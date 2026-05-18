"use client";
import { useMemo, useRef, useState } from "react";
import { WaveSurferPlayer, type WavePlayerHandle } from "./wavesurfer-player";
import { LANGUAGE_BY_CODE, type LanguageCode } from "@/lib/languages";

type Clip = {
  id: string;
  language: string;
  text: string;
  audioPath: string;
};

type Props = {
  originalSrc: string;
  clips: Clip[];
};

export function ABCompare({ originalSrc, clips }: Props) {
  const languages = useMemo(() => {
    const set = new Set<string>();
    for (const c of clips) set.add(c.language);
    return Array.from(set);
  }, [clips]);

  const [lang, setLang] = useState<string>(languages[0] ?? "");
  const latestForLang = useMemo(
    () => clips.find((c) => c.language === lang) ?? null,
    [clips, lang],
  );

  const aRef = useRef<WavePlayerHandle>(null);
  const bRef = useRef<WavePlayerHandle>(null);

  function playOriginal() {
    bRef.current?.pause();
    void aRef.current?.play();
  }
  function playClone() {
    aRef.current?.pause();
    void bRef.current?.play();
  }
  function pauseAll() {
    aRef.current?.pause();
    bRef.current?.pause();
  }

  if (clips.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-[var(--border)] p-6 text-center text-sm text-[var(--muted)]">
        Generate at least one clip to enable A/B comparison.
      </div>
    );
  }

  const langMeta = LANGUAGE_BY_CODE[lang as LanguageCode];

  return (
    <div className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs uppercase tracking-wider text-[var(--muted)]">
            Compare against latest clip in
          </div>
          <select
            value={lang}
            onChange={(e) => {
              pauseAll();
              setLang(e.target.value);
            }}
            className="mt-1 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-sm"
          >
            {languages.map((l) => (
              <option key={l} value={l}>
                {LANGUAGE_BY_CODE[l as LanguageCode]?.label ?? l}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <button
            onClick={playOriginal}
            className="rounded-md border border-[var(--border)] px-3 py-1.5"
          >
            ▶ Original
          </button>
          <button
            onClick={playClone}
            className="rounded-md border border-[var(--border)] px-3 py-1.5"
          >
            ▶ Clone
          </button>
          <button
            onClick={pauseAll}
            className="rounded-md border border-[var(--border)] px-3 py-1.5"
          >
            ⏸ Stop
          </button>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <div className="mb-1 text-xs font-medium uppercase tracking-wider text-[var(--muted)]">
            Original sample
          </div>
          <WaveSurferPlayer
            ref={aRef}
            src={originalSrc}
            onPlay={() => bRef.current?.pause()}
          />
        </div>
        <div>
          <div className="mb-1 text-xs font-medium uppercase tracking-wider text-[var(--muted)]">
            Clone — {langMeta?.label ?? lang}
          </div>
          {latestForLang ? (
            <WaveSurferPlayer
              ref={bRef}
              src={`/api/audio/${latestForLang.audioPath}`}
              onPlay={() => aRef.current?.pause()}
            />
          ) : (
            <div className="rounded-md border border-dashed border-[var(--border)] p-6 text-center text-sm text-[var(--muted)]">
              No clip in this language yet.
            </div>
          )}
        </div>
      </div>

      {latestForLang && (
        <div
          dir={langMeta?.rtl ? "rtl" : "ltr"}
          className="mt-1 line-clamp-2 text-sm text-[var(--muted)]"
        >
          “{latestForLang.text}”
        </div>
      )}
    </div>
  );
}
