"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AudioPlayer } from "@/components/audio-player";
import { LANGUAGE_BY_CODE, type LanguageCode } from "@/lib/languages";

type ClipParams = {
  temperature?: number;
  speed?: number;
  repetitionPenalty?: number;
};

type Clip = {
  id: string;
  language: string;
  text: string;
  audioPath: string;
  durationS: number | null;
  paramsJson: string | null;
  createdAt: Date;
};

function parseParams(s: string | null): ClipParams {
  if (!s) return {};
  try {
    return JSON.parse(s) as ClipParams;
  } catch {
    return {};
  }
}

function fmtDuration(s: number | null): string {
  if (s == null || !isFinite(s)) return "?";
  if (s < 60) return `${s.toFixed(1)}s`;
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return `${m}:${r.toString().padStart(2, "0")}`;
}

export function ClipList({
  voiceId,
  clips,
}: {
  voiceId: string;
  clips: Clip[];
}) {
  const router = useRouter();
  const [pending, setPending] = useState<Set<string>>(new Set());

  function busy(id: string, on: boolean) {
    setPending((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
  }

  async function del(id: string) {
    busy(id, true);
    try {
      await fetch(`/api/clips/${id}`, { method: "DELETE" });
      router.refresh();
    } finally {
      busy(id, false);
    }
  }

  async function regen(c: Clip) {
    const params = parseParams(c.paramsJson);
    busy(c.id, true);
    try {
      const r = await fetch(`/api/voices/${voiceId}/synthesize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language: c.language,
          text: c.text,
          temperature: params.temperature,
          speed: params.speed,
          repetitionPenalty: params.repetitionPenalty,
        }),
      });
      if (r.ok) router.refresh();
    } finally {
      busy(c.id, false);
    }
  }

  if (clips.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-[var(--border)] p-6 text-center text-sm text-[var(--muted)]">
        No clips yet. Generate one above.
      </div>
    );
  }

  return (
    <ul className="space-y-3">
      {clips.map((c) => {
        const lang = LANGUAGE_BY_CODE[c.language as LanguageCode];
        const params = parseParams(c.paramsJson);
        const isPending = pending.has(c.id);
        return (
          <li
            key={c.id}
            className="space-y-2 rounded-md border border-[var(--border)] bg-[var(--bg-card)] p-3"
          >
            <div className="flex items-center justify-between gap-2 text-xs text-[var(--muted)]">
              <div className="flex items-center gap-2">
                <span className="rounded bg-[var(--bg)] px-2 py-0.5 font-medium uppercase">
                  {lang?.label ?? c.language}
                </span>
                <span>{fmtDuration(c.durationS)}</span>
                {params.temperature !== undefined && (
                  <span title="temperature">
                    t={params.temperature.toFixed(2)}
                  </span>
                )}
                {params.speed !== undefined && (
                  <span title="speed">{params.speed.toFixed(2)}×</span>
                )}
              </div>
              <span>{new Date(c.createdAt).toLocaleString()}</span>
            </div>
            <div
              dir={lang?.rtl ? "rtl" : "ltr"}
              className="line-clamp-3 text-sm"
            >
              {c.text}
            </div>
            <AudioPlayer
              src={`/api/audio/${c.audioPath}`}
              filename={`${lang?.code ?? "clip"}-${c.id.slice(0, 8)}.wav`}
              extraActions={
                <>
                  <button
                    onClick={() => regen(c)}
                    disabled={isPending}
                    title="Re-run synthesis with the same text and settings"
                    className="rounded border border-[var(--border)] px-2 py-0.5"
                  >
                    {isPending ? "…" : "Regenerate"}
                  </button>
                </>
              }
              onDelete={isPending ? undefined : () => del(c.id)}
            />
          </li>
        );
      })}
    </ul>
  );
}
