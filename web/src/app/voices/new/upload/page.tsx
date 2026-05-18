"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUploader } from "@/components/file-uploader";
import { TrimSelector } from "@/components/trim-selector";
import { xhrUpload } from "@/lib/xhr-upload";

export default function UploadPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const [trim, setTrim] = useState<{ startS: number; endS: number } | null>(
    null,
  );
  const [transcript, setTranscript] = useState("");
  const [showTranscript, setShowTranscript] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [phase, setPhase] = useState<"idle" | "uploading" | "processing">("idle");

  useEffect(() => {
    return () => {
      if (fileUrl) URL.revokeObjectURL(fileUrl);
    };
  }, [fileUrl]);

  async function submit() {
    if (!name.trim()) {
      setErr("Give this voice a name");
      return;
    }
    if (!file) {
      setErr("Choose an audio file");
      return;
    }
    setBusy(true);
    setErr(null);
    setPhase("uploading");
    setProgress(0);
    try {
      const fd = new FormData();
      fd.append("name", name.trim());
      fd.append("sourceType", "upload");
      if (duration !== null) fd.append("durationS", String(duration));
      if (transcript.trim()) fd.append("sampleTranscript", transcript.trim());
      if (trim) {
        fd.append("startS", String(trim.startS));
        fd.append("endS", String(trim.endS));
      }
      fd.append("sample", file, file.name);

      const { body } = await xhrUpload<{ id: string }>(
        "/api/voices",
        fd,
        (p) => {
          setProgress(p.percent);
          if (p.percent >= 100) setPhase("processing");
        },
      );
      router.push(`/voices/${body.id}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "upload failed");
      setBusy(false);
      setPhase("idle");
      setProgress(null);
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-6 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">Upload a sample</h1>
      <p className="mt-2 text-[var(--muted)]">
        Pick a clean recording. The longer and cleaner, the better the clone.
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

        <FileUploader
          onSelect={(f, d) => {
            if (fileUrl) URL.revokeObjectURL(fileUrl);
            setFile(f);
            setDuration(d);
            setFileUrl(URL.createObjectURL(f));
            setTrim(null);
          }}
        />

        {file && fileUrl && duration && duration >= 1 && (
          <div>
            <div className="mb-1 text-xs uppercase tracking-wider text-[var(--muted)]">
              Trim (optional)
            </div>
            <TrimSelector
              src={fileUrl}
              totalDuration={duration}
              onChange={setTrim}
            />
          </div>
        )}

        <div>
          {!showTranscript ? (
            <button
              type="button"
              onClick={() => setShowTranscript(true)}
              className="text-sm text-[var(--muted)] underline-offset-4 hover:underline"
            >
              + Add transcript (optional — needed for Bengali)
            </button>
          ) : (
            <label className="block">
              <div className="flex items-baseline justify-between">
                <span className="text-xs uppercase tracking-wider text-[var(--muted)]">
                  Sample transcript
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowTranscript(false);
                    setTranscript("");
                  }}
                  className="text-xs text-[var(--muted)] underline"
                >
                  hide
                </button>
              </div>
              <textarea
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                rows={5}
                placeholder="Paste the exact text spoken in your audio sample. Only needed for Bengali (IndicF5 alignment) — leave blank otherwise."
                className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] p-3 text-sm"
              />
              <div className="mt-1 text-xs text-[var(--muted)]">
                Doesn&apos;t need to be word-perfect, but should match closely.
                Helps the model align tone with text.
              </div>
            </label>
          )}
        </div>

        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <button
              onClick={submit}
              disabled={busy}
              className="rounded-md bg-[var(--accent)] px-5 py-2.5 text-sm font-medium text-[var(--accent-fg)]"
            >
              {phase === "uploading"
                ? `Uploading… ${progress?.toFixed(0) ?? 0}%`
                : phase === "processing"
                  ? "Cleaning audio…"
                  : "Create voice"}
            </button>
            {err && <span className="text-sm text-red-600">{err}</span>}
          </div>
          {progress !== null && phase !== "idle" && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]">
              <div
                className="h-full bg-emerald-500 transition-[width] duration-150"
                style={{ width: `${phase === "processing" ? 100 : progress}%` }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
