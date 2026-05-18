"use client";
import { useEffect, useRef, useState } from "react";

const ACCEPTED = ["audio/wav", "audio/mpeg", "audio/mp3", "audio/m4a", "audio/x-m4a", "audio/mp4", "audio/webm", "audio/ogg", "audio/flac"];
const MAX_BYTES = 200 * 1024 * 1024; // 200 MB

type Props = {
  onSelect: (file: File, durationS: number) => void;
};

export function FileUploader({ onSelect }: Props) {
  const [dragOver, setDragOver] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );

  async function accept(f: File) {
    setErr(null);
    if (f.size > MAX_BYTES) {
      setErr("File too large (max 200 MB)");
      return;
    }
    if (
      !ACCEPTED.includes(f.type) &&
      !/\.(wav|mp3|m4a|webm|ogg|flac)$/i.test(f.name)
    ) {
      setErr(`Unsupported type: ${f.type || f.name}`);
      return;
    }
    const url = URL.createObjectURL(f);
    setPreviewUrl(url);
    setFile(f);
    const d = await readDuration(url);
    setDuration(d);
    onSelect(f, d);
  }

  function onInput(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f) void accept(f);
  }

  function onDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) void accept(f);
  }

  return (
    <div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        onClick={() => inputRef.current?.click()}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-10 text-center transition-colors ${
          dragOver
            ? "border-emerald-500 bg-emerald-500/5"
            : "border-[var(--border)] bg-[var(--bg-card)]"
        }`}
      >
        <p className="font-medium">
          {file ? file.name : "Drop an audio file or click to choose"}
        </p>
        <p className="mt-1 text-xs text-[var(--muted)]">
          wav · mp3 · m4a · webm · ogg · flac · max 200 MB
        </p>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED.join(",")}
          className="hidden"
          onChange={onInput}
        />
      </div>

      {duration !== null && file && (
        <div className="mt-3 flex items-center justify-between text-xs text-[var(--muted)]">
          <span>
            duration {fmtDuration(duration)} · {(file.size / 1024 / 1024).toFixed(1)} MB
          </span>
          {duration < 60 && (
            <span className="text-amber-600">
              Tip: 60+ seconds gives better cloning results
            </span>
          )}
        </div>
      )}

      {previewUrl && (
        <audio
          src={previewUrl}
          controls
          className="mt-3 w-full"
          preload="metadata"
        />
      )}

      {err && <p className="mt-3 text-sm text-red-600">{err}</p>}
    </div>
  );
}

function fmtDuration(s: number) {
  if (!isFinite(s)) return "?";
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return `${m}:${r.toString().padStart(2, "0")}`;
}

function readDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    const a = document.createElement("audio");
    a.preload = "metadata";
    a.onloadedmetadata = () => resolve(a.duration);
    a.onerror = () => resolve(0);
    a.src = url;
  });
}
