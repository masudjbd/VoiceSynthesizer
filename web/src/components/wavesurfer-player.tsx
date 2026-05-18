"use client";
import { useEffect, useRef, useState, forwardRef, useImperativeHandle } from "react";
import WaveSurfer from "wavesurfer.js";

export type WavePlayerHandle = {
  play: () => Promise<void>;
  pause: () => void;
  stop: () => void;
  isPlaying: () => boolean;
};

type Props = {
  src: string;
  height?: number;
  waveColor?: string;
  progressColor?: string;
  showControls?: boolean;
  filename?: string;
  onPlay?: () => void;
  onPause?: () => void;
  onFinish?: () => void;
};

export const WaveSurferPlayer = forwardRef<WavePlayerHandle, Props>(
  function WaveSurferPlayer(
    {
      src,
      height = 56,
      waveColor,
      progressColor,
      showControls = true,
      filename,
      onPlay,
      onPause,
      onFinish,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement>(null);
    const wsRef = useRef<WaveSurfer | null>(null);
    const [ready, setReady] = useState(false);
    const [playing, setPlaying] = useState(false);
    const [time, setTime] = useState(0);
    const [duration, setDuration] = useState(0);

    useEffect(() => {
      if (!containerRef.current) return;
      const styles = getComputedStyle(document.documentElement);
      const wave =
        waveColor ?? (styles.getPropertyValue("--muted").trim() || "#9ca3af");
      const progress =
        progressColor ?? (styles.getPropertyValue("--accent").trim() || "#111");

      const ws = WaveSurfer.create({
        container: containerRef.current,
        height,
        waveColor: wave,
        progressColor: progress,
        cursorColor: progress,
        barWidth: 2,
        barRadius: 1,
        barGap: 1,
        normalize: true,
        url: src,
      });
      wsRef.current = ws;

      const onReady = () => {
        setReady(true);
        setDuration(ws.getDuration());
      };
      const onPlayEv = () => {
        setPlaying(true);
        onPlay?.();
      };
      const onPauseEv = () => {
        setPlaying(false);
        onPause?.();
      };
      const onFinishEv = () => {
        setPlaying(false);
        onFinish?.();
      };
      const onAudioProcess = (t: number) => setTime(t);

      ws.on("ready", onReady);
      ws.on("play", onPlayEv);
      ws.on("pause", onPauseEv);
      ws.on("finish", onFinishEv);
      ws.on("audioprocess", onAudioProcess);
      ws.on("seeking", onAudioProcess);

      return () => {
        ws.destroy();
        wsRef.current = null;
      };
      // src is intentionally the only dep; the rest are handler refs we capture once
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [src]);

    useImperativeHandle(
      ref,
      () => ({
        play: async () => {
          await wsRef.current?.play();
        },
        pause: () => wsRef.current?.pause(),
        stop: () => {
          wsRef.current?.stop();
        },
        isPlaying: () => !!wsRef.current?.isPlaying(),
      }),
      [],
    );

    function togglePlay() {
      const ws = wsRef.current;
      if (!ws) return;
      if (ws.isPlaying()) ws.pause();
      else void ws.play();
    }

    return (
      <div className="rounded-md border border-[var(--border)] bg-[var(--bg-card)] p-3">
        <div ref={containerRef} className={ready ? "" : "opacity-40"} />
        {showControls && (
          <div className="mt-2 flex items-center gap-3 text-xs text-[var(--muted)]">
            <button
              onClick={togglePlay}
              disabled={!ready}
              aria-label={playing ? "Pause" : "Play"}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)]"
            >
              {playing ? "⏸" : "▶"}
            </button>
            <span className="font-mono tabular-nums">
              {fmt(time)} / {fmt(duration)}
            </span>
            <span className="flex-1" />
            {filename && (
              <a
                href={src}
                download={filename}
                className="rounded border border-[var(--border)] px-2 py-0.5"
              >
                Download
              </a>
            )}
          </div>
        )}
      </div>
    );
  },
);

function fmt(s: number): string {
  if (!isFinite(s) || s < 0) return "0:00";
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${r.toString().padStart(2, "0")}`;
}
