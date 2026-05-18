"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ScriptDisplay } from "@/components/script-display";
import { VoiceRecorder } from "@/components/voice-recorder";
import type { LanguageCode } from "@/lib/languages";

export default function RecordPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [language, setLanguage] = useState<LanguageCode>("en");
  const [scriptBody, setScriptBody] = useState<string>("");
  const [blob, setBlob] = useState<Blob | null>(null);
  const [duration, setDuration] = useState<number>(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit() {
    if (!name.trim()) {
      setErr("Give this voice a name");
      return;
    }
    if (!blob) {
      setErr("Record at least 60 seconds first");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const fd = new FormData();
      fd.append("name", name.trim());
      fd.append("sourceType", "recorded");
      fd.append("durationS", String(duration));
      fd.append("languageHint", language);
      if (scriptBody) fd.append("sampleTranscript", scriptBody);
      fd.append("sample", blob, "recording.webm");
      const r = await fetch("/api/voices", { method: "POST", body: fd });
      if (!r.ok) {
        const t = await r.text();
        throw new Error(t || `${r.status}`);
      }
      const j = (await r.json()) as { id: string };
      router.push(`/voices/${j.id}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "upload failed");
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">Record a sample</h1>
      <p className="mt-2 text-[var(--muted)]">
        Pick a language for the script, read it aloud, then save.
      </p>

      <div className="mt-8 space-y-6">
        <label className="block">
          <div className="text-xs uppercase tracking-wider text-[var(--muted)]">
            Voice name
          </div>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Masud's voice"
            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2"
          />
        </label>

        <ScriptDisplay
          onLanguageChange={setLanguage}
          onScriptLoaded={setScriptBody}
        />

        <VoiceRecorder
          onComplete={(b, d) => {
            setBlob(b);
            setDuration(d);
          }}
        />

        <div className="flex items-center gap-3">
          <button
            onClick={submit}
            disabled={busy || !blob}
            className="rounded-md bg-[var(--accent)] px-5 py-2.5 text-sm font-medium text-[var(--accent-fg)]"
          >
            {busy ? "Saving…" : "Create voice"}
          </button>
          {err && <span className="text-sm text-red-600">{err}</span>}
        </div>
      </div>
    </div>
  );
}
