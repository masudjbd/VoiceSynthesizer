"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LANGUAGES, type LanguageCode, LANGUAGE_BY_CODE } from "@/lib/languages";

type Props = {
  voiceId: string;
  hasTranscript: boolean;
  hasIndicReference?: boolean;
};

const TONE_PRESETS: Record<string, { temperature: number; speed: number }> = {
  natural: { temperature: 0.75, speed: 1.0 },
  calm: { temperature: 0.55, speed: 0.95 },
  expressive: { temperature: 0.95, speed: 1.05 },
  fast: { temperature: 0.7, speed: 1.2 },
  slow: { temperature: 0.7, speed: 0.85 },
};

type JobStatus =
  | "queued"
  | "running"
  | "done"
  | "failed"
  | "cancelled"
  | null;

export function Synthesizer({
  voiceId,
  hasTranscript,
  hasIndicReference = false,
}: Props) {
  const router = useRouter();
  const [lang, setLang] = useState<LanguageCode>("en");
  const [text, setText] = useState("");
  const [tone, setTone] = useState<keyof typeof TONE_PRESETS>("natural");
  const [temperature, setTemperature] = useState(0.75);
  const [speed, setSpeed] = useState(1.0);
  const [jobId, setJobId] = useState<string | null>(null);
  const [status, setStatus] = useState<JobStatus>(null);
  const [err, setErr] = useState<string | null>(null);
  const [scriptText, setScriptText] = useState<string | null>(null);
  const [submittedAt, setSubmittedAt] = useState<number | null>(null);
  const [runningAt, setRunningAt] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const meta = LANGUAGE_BY_CODE[lang];
  const busy = status === "queued" || status === "running";
  // bn needs an Indic-language reference (preferred) OR the legacy fallback
  // of a sample transcript in any language. The latter only produces
  // intelligible Bangla if the sample itself is Indic — see jobs.ts.
  const bnBlocked = lang === "bn" && !hasIndicReference && !hasTranscript;

  // Tick local clock 10x/sec while a job is in flight so the user sees a
  // smooth elapsed counter (server poll is 1s; UI shouldn't feel stuttery).
  useEffect(() => {
    if (!busy) return;
    const id = setInterval(() => setNowMs(Date.now()), 100);
    return () => clearInterval(id);
  }, [busy]);

  function applyTone(t: keyof typeof TONE_PRESETS) {
    setTone(t);
    setTemperature(TONE_PRESETS[t].temperature);
    setSpeed(TONE_PRESETS[t].speed);
  }

  async function loadPreset() {
    const r = await fetch(`/api/scripts/${lang}`);
    if (!r.ok) return;
    const j = (await r.json()) as { body: string | null };
    if (j.body) {
      setText(j.body);
      setScriptText(j.body);
    }
  }

  useEffect(() => {
    if (!jobId || !busy) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const r = await fetch(`/api/jobs/${jobId}`, { cache: "no-store" });
        if (!r.ok) return;
        const j = (await r.json()) as { status: JobStatus; error?: string };
        if (cancelled) return;
        if (j.status === "running" && status !== "running") {
          setRunningAt(Date.now());
        }
        setStatus(j.status);
        if (j.status === "done") {
          router.refresh();
          setJobId(null);
          setSubmittedAt(null);
          setRunningAt(null);
        } else if (j.status === "failed" || j.status === "cancelled") {
          setErr(j.error ?? j.status);
          setJobId(null);
          setSubmittedAt(null);
          setRunningAt(null);
        }
      } catch {}
    };
    const id = setInterval(tick, 1000);
    void tick();
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [jobId, busy, router, status]);

  async function generate() {
    if (!text.trim()) {
      setErr("Enter some text to speak");
      return;
    }
    setErr(null);
    setStatus("queued");
    setSubmittedAt(Date.now());
    setRunningAt(null);
    setNowMs(Date.now());
    try {
      const r = await fetch(`/api/voices/${voiceId}/synthesize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language: lang,
          text,
          temperature,
          speed,
        }),
      });
      if (!r.ok) {
        const t = await r.text();
        throw new Error(t || `${r.status}`);
      }
      const j = (await r.json()) as { jobId: string };
      setJobId(j.jobId);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "synthesis failed");
      setStatus(null);
    }
  }

  async function cancel() {
    if (!jobId) return;
    await fetch(`/api/jobs/${jobId}`, { method: "DELETE" });
  }

  return (
    <div className="space-y-4 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-5">
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col text-sm">
          <span className="mb-1 text-xs uppercase tracking-wider text-[var(--muted)]">
            Language
          </span>
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value as LanguageCode)}
            className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label} {l.experimental ? "(experimental)" : ""}
              </option>
            ))}
          </select>
        </label>

        <button
          onClick={loadPreset}
          type="button"
          className="rounded-md border border-[var(--border)] px-3 py-2 text-sm"
        >
          Use preset script
        </button>
      </div>

      {bnBlocked && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
          Bengali uses IndicF5, which only produces intelligible output from
          an Indic-language reference. Upload 10–15s of yourself speaking
          Bangla in the &quot;Bangla / Indic reference&quot; section above.
        </div>
      )}
      {lang === "bn" && hasTranscript && !hasIndicReference && (
        <div className="rounded-md border border-blue-300 bg-blue-50 p-3 text-xs text-blue-900 dark:border-blue-700 dark:bg-blue-950 dark:text-blue-100">
          For best quality, add a Bangla recording of your voice in the
          &quot;Bangla / Indic reference&quot; section above. Without it,
          IndicF5 may produce garbled phonemes.
        </div>
      )}

      <div>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          dir={meta.rtl ? "rtl" : "ltr"}
          rows={8}
          maxLength={4000}
          placeholder={
            meta.rtl
              ? "اكتب النص الذي تريد قوله..."
              : `Type what you want this voice to say in ${meta.label}…`
          }
          className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] p-3 text-sm"
        />
        <div className="mt-1 flex justify-between text-xs text-[var(--muted)]">
          <span>{text.length} / 4000 chars</span>
          {scriptText && text === scriptText && (
            <span>using preset script</span>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <div className="mb-2 text-xs uppercase tracking-wider text-[var(--muted)]">
            Tone preset
          </div>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(TONE_PRESETS) as Array<keyof typeof TONE_PRESETS>).map(
              (t) => (
                <button
                  key={t}
                  onClick={() => applyTone(t)}
                  className={`rounded-md border px-3 py-1.5 text-sm capitalize ${
                    tone === t
                      ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                      : "border-[var(--border)]"
                  }`}
                >
                  {t}
                </button>
              ),
            )}
          </div>
        </div>

        <div className="space-y-3">
          <Slider
            label="Temperature"
            value={temperature}
            min={0.1}
            max={1.5}
            step={0.05}
            onChange={setTemperature}
            hint="Higher = more variation"
          />
          <Slider
            label="Speed"
            value={speed}
            min={0.5}
            max={1.5}
            step={0.05}
            onChange={setSpeed}
            hint="Playback rate of the generated voice"
          />
        </div>
      </div>

      {busy && submittedAt !== null && (
        <SynthProgress
          status={status}
          language={lang}
          text={text}
          submittedAt={submittedAt}
          runningAt={runningAt}
          nowMs={nowMs}
        />
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={generate}
          disabled={busy || bnBlocked || !text.trim()}
          className="rounded-md bg-[var(--accent)] px-5 py-2.5 text-sm font-medium text-[var(--accent-fg)]"
        >
          {status === "queued"
            ? "Queued…"
            : status === "running"
              ? "Generating…"
              : "Generate clip"}
        </button>
        {busy && (
          <button
            onClick={cancel}
            className="rounded-md border border-[var(--border)] px-3 py-2 text-sm"
          >
            Cancel
          </button>
        )}
        {err && <span className="text-sm text-red-600">{err}</span>}
      </div>
    </div>
  );
}

// Format ms as "M:SS.s" once we cross a minute; otherwise "S.Ss".
function formatElapsed(ms: number): string {
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)}s`;
  const m = Math.floor(s / 60);
  const rem = s - m * 60;
  return `${m}:${rem.toFixed(1).padStart(4, "0")}`;
}

// Format an estimate (whole seconds) as "M:SS" past a minute, else "S".
function formatEta(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s - m * 60;
  return `${m}:${String(rem).padStart(2, "0")}`;
}

// Rough ETA for the progress bar. Real wall-time depends on hardware,
// warm-state, and text length; we just want a believable curve so the bar
// doesn't sit at 0% the whole time.
function estimateMs(language: LanguageCode, text: string): number {
  const words = Math.max(1, text.trim().split(/\s+/).filter(Boolean).length);
  // IndicF5 (bn) has a heavier cold path + slower inference than XTTS.
  if (language === "bn") return Math.min(120_000, 20_000 + words * 1500);
  // XTTS-v2: ~real-time on MPS, plus a few seconds for latent extraction.
  return Math.min(90_000, 4_000 + words * 700);
}

function SynthProgress({
  status,
  language,
  text,
  submittedAt,
  runningAt,
  nowMs,
}: {
  status: JobStatus;
  language: LanguageCode;
  text: string;
  submittedAt: number;
  runningAt: number | null;
  nowMs: number;
}) {
  const totalMs = Math.max(0, nowMs - submittedAt);
  const runMs = runningAt ? Math.max(0, nowMs - runningAt) : 0;
  const eta = estimateMs(language, text);
  // Cap visual fill at 92% so a slow tail doesn't look "done".
  const pct = Math.min(92, ((runningAt ? runMs : 0) / eta) * 92);
  const overdue = runningAt && runMs > eta;
  const stageLabel =
    status === "queued"
      ? "Waiting for a worker slot…"
      : language === "bn" && runMs < 8_000
        ? "Loading Bengali model (IndicF5)…"
        : "Synthesizing audio…";

  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-3"
    >
      <div className="flex items-center justify-between text-xs">
        <div className="flex items-center gap-2">
          <span
            className={`inline-block h-2 w-2 rounded-full ${
              status === "running"
                ? "animate-pulse bg-emerald-500"
                : "animate-pulse bg-amber-500"
            }`}
          />
          <span className="font-medium">{stageLabel}</span>
        </div>
        <div className="font-mono tabular-nums text-[var(--muted)]">
          {formatElapsed(totalMs)}
          <span className="opacity-60">
            {" "}
            / ~{formatEta(eta)}
            {overdue ? " (over)" : ""}
          </span>
        </div>
      </div>

      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]">
        <div
          className={`h-full rounded-full transition-[width] duration-200 ${
            overdue
              ? "animate-pulse bg-amber-500"
              : status === "running"
                ? "bg-[var(--accent)]"
                : "bg-zinc-400"
          }`}
          style={{ width: status === "running" ? `${pct}%` : "8%" }}
        />
      </div>

      <div className="mt-1.5 flex justify-between text-[11px] text-[var(--muted)]">
        <span>
          {status === "queued"
            ? "queued"
            : `running ${formatElapsed(runMs)}`}
        </span>
        {language === "bn" && (
          <span>first Bengali run is slow — model warms up once</span>
        )}
      </div>
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  hint,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (n: number) => void;
  hint?: string;
}) {
  return (
    <label className="block text-sm">
      <div className="flex justify-between">
        <span className="text-xs uppercase tracking-wider text-[var(--muted)]">
          {label}
        </span>
        <span className="font-mono text-xs">{value.toFixed(2)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 w-full"
      />
      {hint && <div className="text-xs text-[var(--muted)]">{hint}</div>}
    </label>
  );
}
