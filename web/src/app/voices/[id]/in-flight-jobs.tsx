"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { LANGUAGE_BY_CODE, type LanguageCode } from "@/lib/languages";

type Job = {
  id: string;
  status: string;
  language: string;
  text: string;
  startedAt: Date | null;
  createdAt: Date;
};

export function InFlightJobs({ jobs }: { jobs: Job[] }) {
  const router = useRouter();

  // Poll while there are in-flight jobs so the page picks up completion.
  useEffect(() => {
    if (jobs.length === 0) return;
    const id = setInterval(() => router.refresh(), 1500);
    return () => clearInterval(id);
  }, [jobs.length, router]);

  async function cancel(id: string) {
    await fetch(`/api/jobs/${id}`, { method: "DELETE" });
    router.refresh();
  }

  return (
    <ul className="space-y-2">
      {jobs.map((j) => {
        const lang = LANGUAGE_BY_CODE[j.language as LanguageCode];
        const elapsed = j.startedAt
          ? Math.max(0, Math.round((Date.now() - new Date(j.startedAt).getTime()) / 1000))
          : null;
        return (
          <li
            key={j.id}
            className="rounded-md border border-[var(--border)] bg-[var(--bg-card)] p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs uppercase">
                <span
                  className={`inline-block h-2 w-2 rounded-full ${
                    j.status === "running"
                      ? "animate-pulse bg-emerald-500"
                      : "bg-zinc-400"
                  }`}
                />
                <span className="font-medium">{lang?.label ?? j.language}</span>
                <span className="text-[var(--muted)]">{j.status}</span>
                {elapsed !== null && (
                  <span className="font-mono text-[var(--muted)]">{elapsed}s</span>
                )}
              </div>
              <button
                onClick={() => cancel(j.id)}
                className="rounded border border-[var(--border)] px-2 py-0.5 text-xs"
              >
                Cancel
              </button>
            </div>
            <div
              dir={lang?.rtl ? "rtl" : "ltr"}
              className="mt-1 line-clamp-2 text-sm text-[var(--muted)]"
            >
              {j.text}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
