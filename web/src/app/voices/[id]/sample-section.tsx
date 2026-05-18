"use client";
import { WaveSurferPlayer } from "@/components/wavesurfer-player";

type PreprocessInfo = {
  sampleRate?: number;
  sampleRateIn?: number;
  durationS?: number;
  durationInS?: number;
  channelsIn?: number;
  trimmedLeadMs?: number;
  trimmedTrailMs?: number;
  peakDbfsBefore?: number;
  peakDbfsAfter?: number;
};

type Props = {
  src: string;
  filename?: string;
  preprocess: PreprocessInfo | null;
};

export function SampleSection({ src, filename, preprocess }: Props) {
  return (
    <div className="space-y-3">
      <WaveSurferPlayer src={src} filename={filename} height={64} />
      {preprocess && <CleaningReport p={preprocess} />}
    </div>
  );
}

function CleaningReport({ p }: { p: PreprocessInfo }) {
  const items: Array<{ label: string; before: string; after: string }> = [];
  if (p.channelsIn && p.sampleRate)
    items.push({
      label: "format",
      before: `${p.channelsIn}ch ${(p.sampleRateIn ?? 0) / 1000}kHz`,
      after: `mono ${(p.sampleRate ?? 0) / 1000}kHz`,
    });
  if (p.durationInS != null && p.durationS != null)
    items.push({
      label: "duration",
      before: `${p.durationInS.toFixed(1)}s`,
      after: `${p.durationS.toFixed(1)}s`,
    });
  if (p.peakDbfsBefore != null && p.peakDbfsAfter != null)
    items.push({
      label: "peak",
      before: `${p.peakDbfsBefore.toFixed(1)} dBFS`,
      after: `${p.peakDbfsAfter.toFixed(1)} dBFS`,
    });

  const trimmed = (p.trimmedLeadMs ?? 0) + (p.trimmedTrailMs ?? 0);

  return (
    <details className="rounded-md border border-[var(--border)] bg-[var(--bg-card)] p-3 text-xs">
      <summary className="cursor-pointer text-[var(--muted)]">
        Cleaned on upload
        {trimmed > 0 && ` · trimmed ${trimmed} ms of silence`}
      </summary>
      <table className="mt-2 w-full">
        <thead>
          <tr className="text-left text-[var(--muted)]">
            <th className="font-normal">field</th>
            <th className="font-normal">before</th>
            <th className="font-normal">after</th>
          </tr>
        </thead>
        <tbody className="font-mono">
          {items.map((it) => (
            <tr key={it.label}>
              <td className="pr-3 text-[var(--muted)]">{it.label}</td>
              <td className="pr-3">{it.before}</td>
              <td>→ {it.after}</td>
            </tr>
          ))}
          {p.trimmedLeadMs ? (
            <tr>
              <td className="pr-3 text-[var(--muted)]">silence trim</td>
              <td className="pr-3">lead {p.trimmedLeadMs}ms</td>
              <td>trail {p.trimmedTrailMs ?? 0}ms</td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </details>
  );
}
