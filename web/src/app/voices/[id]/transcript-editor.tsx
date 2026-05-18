"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

type Props = {
  voiceId: string;
  initial: string | null;
};

export function TranscriptEditor({ voiceId, initial }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(initial ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const hasTranscript = !!initial;

  async function save(next: string | null) {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch(`/api/voices/${voiceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sampleTranscript: next }),
      });
      if (!r.ok) {
        const t = await r.text();
        throw new Error(t || `${r.status}`);
      }
      setEditing(false);
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "save failed");
    } finally {
      setBusy(false);
    }
  }

  if (!editing) {
    return (
      <div className="rounded-md border border-[var(--border)] bg-[var(--bg-card)] p-4">
        <div className="flex items-baseline justify-between gap-3">
          <div>
            <div className="text-xs uppercase tracking-wider text-[var(--muted)]">
              Sample transcript
            </div>
            <div className="text-sm text-[var(--muted)]">
              {hasTranscript
                ? "Captured. Bengali (IndicF5) ready."
                : "Not set. Required for Bengali synthesis."}
            </div>
          </div>
          <button
            onClick={() => setEditing(true)}
            className="rounded-md border border-[var(--border)] px-3 py-1.5 text-sm"
          >
            {hasTranscript ? "Edit" : "Add transcript"}
          </button>
        </div>
        {hasTranscript && (
          <div className="mt-3 line-clamp-3 rounded bg-[var(--bg)] p-3 text-sm text-[var(--muted)]">
            {initial}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-md border border-[var(--border)] bg-[var(--bg-card)] p-4">
      <div className="text-xs uppercase tracking-wider text-[var(--muted)]">
        Sample transcript
      </div>
      <textarea
        value={value}
        onChange={(e) => setValue(e.target.value)}
        rows={6}
        placeholder="Paste the exact text spoken in your voice sample."
        className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] p-3 text-sm"
      />
      <div className="text-xs text-[var(--muted)]">
        Doesn&apos;t need to be word-perfect — close is fine. IndicF5 uses this
        to align the reference audio against text.
      </div>
      <div className="flex items-center gap-2">
        <button
          onClick={() => save(value.trim() || null)}
          disabled={busy}
          className="rounded-md bg-[var(--accent)] px-4 py-1.5 text-sm font-medium text-[var(--accent-fg)]"
        >
          {busy ? "Saving…" : "Save"}
        </button>
        <button
          onClick={() => {
            setValue(initial ?? "");
            setEditing(false);
            setErr(null);
          }}
          className="rounded-md border border-[var(--border)] px-3 py-1.5 text-sm"
        >
          Cancel
        </button>
        {hasTranscript && (
          <button
            onClick={() => save(null)}
            disabled={busy}
            className="ml-auto rounded-md border border-red-300 px-3 py-1.5 text-sm text-red-600"
          >
            Clear
          </button>
        )}
        {err && <span className="text-sm text-red-600">{err}</span>}
      </div>
    </div>
  );
}
