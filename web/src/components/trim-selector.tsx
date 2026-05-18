"use client";
import { useEffect, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import RegionsPlugin, { type Region } from "wavesurfer.js/dist/plugins/regions.esm.js";

type Props = {
  src: string;
  totalDuration: number;
  onChange?: (selection: { startS: number; endS: number }) => void;
};

export function TrimSelector({ src, totalDuration, onChange }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<WaveSurfer | null>(null);
  const regionRef = useRef<Region | null>(null);
  const [ready, setReady] = useState(false);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(totalDuration || 60);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!containerRef.current) return;
    const styles = getComputedStyle(document.documentElement);
    const wave =
      styles.getPropertyValue("--muted").trim() || "#9ca3af";
    const progress =
      styles.getPropertyValue("--accent").trim() || "#111";

    const regions = RegionsPlugin.create();
    const ws = WaveSurfer.create({
      container: containerRef.current,
      height: 72,
      waveColor: wave,
      progressColor: progress,
      cursorColor: progress,
      barWidth: 2,
      barRadius: 1,
      barGap: 1,
      normalize: true,
      url: src,
      plugins: [regions],
    });
    wsRef.current = ws;

    const onReady = () => {
      const dur = ws.getDuration();
      const initEnd = Math.min(dur, totalDuration || dur);
      const r = regions.addRegion({
        start: 0,
        end: initEnd,
        color: "rgba(16, 185, 129, 0.18)",
        drag: true,
        resize: true,
      });
      regionRef.current = r;
      setReady(true);
      setStart(0);
      setEnd(initEnd);
      onChange?.({ startS: 0, endS: initEnd });
    };

    regions.on("region-updated", (r) => {
      if (r === regionRef.current) {
        setStart(r.start);
        setEnd(r.end);
        onChange?.({ startS: r.start, endS: r.end });
      }
    });

    ws.on("ready", onReady);
    ws.on("play", () => setPlaying(true));
    ws.on("pause", () => setPlaying(false));
    ws.on("finish", () => setPlaying(false));

    return () => {
      ws.destroy();
      wsRef.current = null;
      regionRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  function playSelection() {
    const r = regionRef.current;
    if (!r) return;
    r.play();
  }
  function pause() {
    wsRef.current?.pause();
  }
  function resetSelection() {
    const r = regionRef.current;
    const dur = wsRef.current?.getDuration() ?? totalDuration;
    if (!r) return;
    r.setOptions({ start: 0, end: dur });
  }

  return (
    <div className="space-y-2 rounded-md border border-[var(--border)] bg-[var(--bg-card)] p-3">
      <div ref={containerRef} className={ready ? "" : "opacity-40"} />
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
        <div className="font-mono tabular-nums">
          {fmt(start)} – {fmt(end)} ({fmt(end - start)})
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={playing ? pause : playSelection}
            disabled={!ready}
            className="rounded border border-[var(--border)] px-2 py-0.5"
          >
            {playing ? "⏸ Pause" : "▶ Play selection"}
          </button>
          <button
            type="button"
            onClick={resetSelection}
            disabled={!ready}
            className="rounded border border-[var(--border)] px-2 py-0.5"
          >
            Reset
          </button>
        </div>
      </div>
      <p className="text-xs text-[var(--muted)]">
        Drag the green region to pick the cleanest stretch. The server crops to
        this window before silence-trim and normalization.
      </p>
    </div>
  );
}

function fmt(s: number): string {
  if (!isFinite(s) || s < 0) return "0:00";
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  const ms = Math.floor((s - Math.floor(s)) * 10);
  return `${m}:${r.toString().padStart(2, "0")}.${ms}`;
}
