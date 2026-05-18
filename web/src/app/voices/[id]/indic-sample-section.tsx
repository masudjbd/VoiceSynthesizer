"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { WaveSurferPlayer } from "@/components/wavesurfer-player";
import { VoiceRecorder } from "@/components/voice-recorder";
import {
  randomScript,
  type IndicScript,
} from "@/lib/indic-record-scripts";

type Props = {
  voiceId: string;
  existing: {
    src: string;
    transcript: string;
    durationS: number | null;
  } | null;
};

export function IndicSampleSection({ voiceId, existing }: Props) {
  const router = useRouter();
  const [mode, setMode] = useState<"upload" | "record">("upload");
  const [file, setFile] = useState<File | null>(null);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedDur, setRecordedDur] = useState<number>(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [script, setScript] = useState<IndicScript>(() =>
    randomScript(["bn"]),
  );
  const [scriptLangs, setScriptLangs] = useState<Array<"bn" | "hi">>(["bn"]);
  // Prefill transcript with the picked script so the field isn't empty when
  // the user hits Record. They can still edit if they ad-lib.
  const [transcript, setTranscript] = useState<string>(() => script.body);

  if (existing) {
    return (
      <div className="space-y-3">
        <div className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-100">
          Bangla synthesis will use this Indic reference. Without it, IndicF5
          produces garbled phonemes from English audio.
        </div>
        <WaveSurferPlayer src={existing.src} filename="indic-ref.wav" height={64} />
        <div className="rounded-md border border-[var(--border)] bg-[var(--bg-card)] p-3 text-sm">
          <div className="mb-1 text-xs uppercase tracking-wider text-[var(--muted)]">
            Reference transcript
          </div>
          <div className="whitespace-pre-wrap">{existing.transcript}</div>
          {existing.durationS != null && (
            <div className="mt-1 text-xs text-[var(--muted)]">
              {existing.durationS.toFixed(1)}s
            </div>
          )}
        </div>
        <button
          onClick={async () => {
            if (!confirm("Remove the Indic reference for this voice?")) return;
            setBusy(true);
            await fetch(`/api/voices/${voiceId}/indic-sample`, { method: "DELETE" });
            setBusy(false);
            router.refresh();
          }}
          disabled={busy}
          className="rounded-md border border-[var(--border)] px-3 py-2 text-sm"
        >
          Remove Indic reference
        </button>
      </div>
    );
  }

  const canSubmit = !!transcript.trim() && (file || recordedBlob) && !busy;

  async function submit() {
    setErr(null);
    const blob = recordedBlob ?? file;
    if (!blob || !transcript.trim()) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("transcript", transcript.trim());
      const name = file?.name ?? `indic-${Date.now()}.webm`;
      fd.append("sample", blob, name);
      const r = await fetch(`/api/voices/${voiceId}/indic-sample`, {
        method: "POST",
        body: fd,
      });
      if (!r.ok) {
        const t = await r.text();
        throw new Error(t || `${r.status}`);
      }
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "upload failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
        No Indic reference set. Bangla synthesis with an English reference
        produces garbled output. Record or upload 10–15s of yourself speaking
        Bangla (or any Indic language) with the matching transcript.
      </div>

      <div className="flex gap-2 text-sm">
        <button
          onClick={() => setMode("upload")}
          className={`rounded-md border px-3 py-1.5 ${
            mode === "upload"
              ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
              : "border-[var(--border)]"
          }`}
        >
          Upload file
        </button>
        <button
          onClick={() => setMode("record")}
          className={`rounded-md border px-3 py-1.5 ${
            mode === "record"
              ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
              : "border-[var(--border)]"
          }`}
        >
          Record now
        </button>
      </div>

      {mode === "upload" ? (
        <label className="flex flex-col gap-2 text-sm">
          <span className="text-xs uppercase tracking-wider text-[var(--muted)]">
            Audio file (wav, m4a, mp3, webm)
          </span>
          <input
            type="file"
            accept="audio/*"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setRecordedBlob(null);
            }}
            className="text-sm"
          />
        </label>
      ) : (
        <div className="space-y-3">
          <ScriptPicker
            script={script}
            langs={scriptLangs}
            onShuffle={() => {
              const next = randomScript(scriptLangs, script.id);
              setScript(next);
              setTranscript(next.body);
            }}
            onToggleLang={(l) => {
              const next = scriptLangs.includes(l)
                ? scriptLangs.filter((x) => x !== l)
                : [...scriptLangs, l];
              const finalLangs = (next.length ? next : ["bn"]) as Array<
                "bn" | "hi"
              >;
              setScriptLangs(finalLangs);
              const pick = randomScript(finalLangs);
              setScript(pick);
              setTranscript(pick.body);
            }}
            onUseAsTranscript={() => setTranscript(script.body)}
          />
          <VoiceRecorder
            minSeconds={5}
            maxSeconds={30}
            onComplete={(blob, dur) => {
              setRecordedBlob(blob);
              setRecordedDur(dur);
              setFile(null);
              // If the user hasn't typed their own transcript, prefill with
              // the picked script body — it's what they just read.
              if (!transcript.trim()) setTranscript(script.body);
            }}
          />
        </div>
      )}

      {(file || recordedBlob) && (
        <div className="text-xs text-[var(--muted)]">
          {file
            ? `selected: ${file.name} (${(file.size / 1024).toFixed(1)} KB)`
            : `recorded: ${recordedDur.toFixed(1)}s`}
        </div>
      )}

      <label className="flex flex-col gap-1 text-sm">
        <span className="text-xs uppercase tracking-wider text-[var(--muted)]">
          Transcript (Indic script, must match what you said)
        </span>
        <textarea
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="যেমন: আমি একটি ছোট পরীক্ষা পাঠ পড়ছি। এটি আমার কণ্ঠস্বরের নমুনা।"
          className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] p-2 text-sm"
        />
      </label>

      <div className="flex items-center gap-3">
        <button
          onClick={submit}
          disabled={!canSubmit}
          className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] disabled:opacity-50"
        >
          {busy ? "Saving…" : "Save Indic reference"}
        </button>
        {err && <span className="text-sm text-red-600">{err}</span>}
      </div>
    </div>
  );
}

function ScriptPicker({
  script,
  langs,
  onShuffle,
  onToggleLang,
  onUseAsTranscript,
}: {
  script: IndicScript;
  langs: Array<"bn" | "hi">;
  onShuffle: () => void;
  onToggleLang: (l: "bn" | "hi") => void;
  onUseAsTranscript: () => void;
}) {
  const ALL_LANGS: Array<{ code: "bn" | "hi"; label: string }> = [
    { code: "bn", label: "বাংলা" },
    { code: "hi", label: "हिंदी" },
  ];
  return (
    <div className="rounded-md border border-[var(--border)] bg-[var(--bg-card)] p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs uppercase tracking-wider text-[var(--muted)]">
            Read this aloud
          </span>
          <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[11px]">
            {script.langLabel}
          </span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          {ALL_LANGS.map((l) => (
            <label key={l.code} className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={langs.includes(l.code)}
                onChange={() => onToggleLang(l.code)}
              />
              <span>{l.label}</span>
            </label>
          ))}
          <button
            onClick={onShuffle}
            type="button"
            className="rounded-md border border-[var(--border)] px-2 py-1"
          >
            Shuffle
          </button>
        </div>
      </div>
      <p
        className="text-lg leading-relaxed"
        style={{ fontFamily: "var(--font-sans, system-ui)" }}
      >
        {script.body}
      </p>
      <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--muted)]">
        <span>
          {script.body.length} chars · ~
          {Math.max(8, Math.round(script.body.length / 8))}s when read
        </span>
        <button
          onClick={onUseAsTranscript}
          type="button"
          className="rounded-md border border-[var(--border)] px-2 py-1 text-[var(--muted)]"
        >
          Copy to transcript
        </button>
      </div>
    </div>
  );
}

