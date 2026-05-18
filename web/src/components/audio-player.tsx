"use client";
import { useEffect, useRef, useState } from "react";

type Props = {
  src: string;
  filename?: string;
  onDelete?: () => void;
  extraActions?: React.ReactNode;
};

export function AudioPlayer({ src, filename, onDelete, extraActions }: Props) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState(1);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onTime = () => setTime(el.currentTime);
    const onDur = () => setDuration(el.duration);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("loadedmetadata", onDur);
    el.addEventListener("durationchange", onDur);
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("ended", onPause);
    return () => {
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("loadedmetadata", onDur);
      el.removeEventListener("durationchange", onDur);
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("ended", onPause);
    };
  }, []);

  function toggle() {
    const el = ref.current;
    if (!el) return;
    if (el.paused) void el.play();
    else el.pause();
  }

  function seek(e: React.ChangeEvent<HTMLInputElement>) {
    const el = ref.current;
    if (!el) return;
    el.currentTime = Number(e.target.value);
  }

  function changeRate(r: number) {
    setRate(r);
    if (ref.current) ref.current.playbackRate = r;
  }

  return (
    <div className="rounded-md border border-[var(--border)] bg-[var(--bg-card)] p-3">
      <audio ref={ref} src={src} preload="metadata" />
      <div className="flex items-center gap-3">
        <button
          onClick={toggle}
          aria-label={playing ? "Pause" : "Play"}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)]"
        >
          {playing ? "⏸" : "▶"}
        </button>
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.01}
          value={time}
          onChange={seek}
          className="flex-1"
        />
        <span className="font-mono text-xs tabular-nums text-[var(--muted)]">
          {fmt(time)} / {fmt(duration)}
        </span>
      </div>
      <div className="mt-2 flex items-center gap-2 text-xs text-[var(--muted)]">
        <span>speed</span>
        {[0.75, 1, 1.25, 1.5].map((r) => (
          <button
            key={r}
            onClick={() => changeRate(r)}
            className={`rounded px-2 py-0.5 ${
              rate === r ? "bg-[var(--accent)] text-[var(--accent-fg)]" : "border border-[var(--border)]"
            }`}
          >
            {r}×
          </button>
        ))}
        <span className="flex-1" />
        <a
          href={src}
          download={filename}
          className="rounded border border-[var(--border)] px-2 py-0.5"
        >
          Download
        </a>
        {extraActions}
        {onDelete && (
          <button
            onClick={onDelete}
            className="rounded border border-red-300 px-2 py-0.5 text-red-600"
          >
            Delete
          </button>
        )}
      </div>
    </div>
  );
}

function fmt(s: number): string {
  if (!isFinite(s)) return "0:00";
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${r.toString().padStart(2, "0")}`;
}
