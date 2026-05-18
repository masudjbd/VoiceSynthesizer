"use client";
import { useEffect, useRef, useState } from "react";

type Props = {
  minSeconds?: number;
  maxSeconds?: number;
  onComplete: (blob: Blob, durationS: number) => void;
};

type Phase = "idle" | "permission" | "recording" | "stopped" | "error";

export function VoiceRecorder({
  minSeconds = 60,
  maxSeconds = 600,
  onComplete,
}: Props) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(
    () => () => {
      stopMeter();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      if (tickRef.current) clearInterval(tickRef.current);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );

  function stopMeter() {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
      void audioCtxRef.current.close();
    }
    audioCtxRef.current = null;
    analyserRef.current = null;
  }

  function startMeter(stream: MediaStream) {
    const ctx = new AudioContext();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    src.connect(analyser);
    audioCtxRef.current = ctx;
    analyserRef.current = analyser;
    const buf = new Uint8Array(analyser.frequencyBinCount);
    const loop = () => {
      analyser.getByteTimeDomainData(buf);
      let peak = 0;
      for (let i = 0; i < buf.length; i++) {
        const v = Math.abs(buf[i] - 128);
        if (v > peak) peak = v;
      }
      setLevel(peak / 128);
      rafRef.current = requestAnimationFrame(loop);
    };
    loop();
  }

  async function start() {
    setErrMsg(null);
    setPhase("permission");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: false,
        },
      });
      streamRef.current = stream;
      startMeter(stream);
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "audio/webm";
      const rec = new MediaRecorder(stream, { mimeType: mime });
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mime });
        const url = URL.createObjectURL(blob);
        setPreviewUrl(url);
        setPhase("stopped");
        onComplete(blob, seconds);
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        stopMeter();
        setLevel(0);
      };
      recRef.current = rec;
      rec.start(250);
      setSeconds(0);
      setPhase("recording");
      tickRef.current = setInterval(() => {
        setSeconds((s) => {
          const next = s + 1;
          if (next >= maxSeconds) stop();
          return next;
        });
      }, 1000);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : "mic access failed");
      setPhase("error");
    }
  }

  function stop() {
    if (tickRef.current) clearInterval(tickRef.current);
    tickRef.current = null;
    recRef.current?.stop();
  }

  function retake() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setSeconds(0);
    setPhase("idle");
    chunksRef.current = [];
  }

  const canFinish = phase === "stopped" && seconds >= minSeconds;

  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-5">
      <div className="flex items-center gap-4">
        <div className="font-mono text-3xl tabular-nums">{fmt(seconds)}</div>
        <div className="flex-1">
          <div className="h-2 overflow-hidden rounded-full bg-[var(--border)]">
            <div
              className="h-full bg-emerald-500 transition-[width] duration-75"
              style={{ width: `${Math.min(100, level * 140)}%` }}
            />
          </div>
          <div className="mt-1 text-xs text-[var(--muted)]">
            min {fmt(minSeconds)} · max {fmt(maxSeconds)}
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {phase === "idle" && (
          <button onClick={start} className="btn-primary">
            Start recording
          </button>
        )}
        {phase === "permission" && (
          <button disabled className="btn-primary">
            Requesting mic…
          </button>
        )}
        {phase === "recording" && (
          <button onClick={stop} className="btn-danger">
            Stop
          </button>
        )}
        {phase === "stopped" && (
          <>
            <button onClick={retake} className="btn-secondary">
              Retake
            </button>
            {!canFinish && (
              <span className="self-center text-xs text-amber-600">
                Need at least {fmt(minSeconds)} of audio
              </span>
            )}
          </>
        )}
      </div>

      {previewUrl && (
        <audio
          src={previewUrl}
          controls
          className="mt-4 w-full"
          preload="metadata"
        />
      )}

      {errMsg && (
        <p className="mt-3 text-sm text-red-600">{errMsg}</p>
      )}

      <style jsx>{`
        .btn-primary {
          background: var(--accent);
          color: var(--accent-fg);
          padding: 0.5rem 1rem;
          border-radius: 0.375rem;
          font-size: 0.875rem;
          font-weight: 500;
        }
        .btn-secondary {
          border: 1px solid var(--border);
          padding: 0.5rem 1rem;
          border-radius: 0.375rem;
          font-size: 0.875rem;
        }
        .btn-danger {
          background: #dc2626;
          color: white;
          padding: 0.5rem 1rem;
          border-radius: 0.375rem;
          font-size: 0.875rem;
        }
      `}</style>
    </div>
  );
}

function fmt(s: number): string {
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}
