import Link from "next/link";
import { LANGUAGES } from "@/lib/languages";

export default function Home() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-20">
      <h1 className="text-5xl font-semibold tracking-tight">VoiceSynthesizer</h1>
      <p className="mt-4 text-lg text-[var(--muted)]">
        Upload or record a few minutes of your voice. The model clones your timbre
        and lets you speak in six languages.
      </p>

      <div className="mt-10 flex gap-3">
        <Link
          href="/voices/new"
          className="inline-flex h-11 items-center rounded-md bg-[var(--accent)] px-5 text-sm font-medium text-[var(--accent-fg)]"
        >
          Create a voice
        </Link>
        <Link
          href="/library"
          className="inline-flex h-11 items-center rounded-md border border-[var(--border)] px-5 text-sm font-medium"
        >
          Library
        </Link>
      </div>

      <section className="mt-16">
        <h2 className="text-sm font-medium uppercase tracking-wider text-[var(--muted)]">
          Languages
        </h2>
        <ul className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
          {LANGUAGES.map((l) => (
            <li
              key={l.code}
              className="rounded-md border border-[var(--border)] bg-[var(--bg-card)] px-4 py-3"
            >
              <div className="flex items-baseline justify-between">
                <span className="font-medium">{l.label}</span>
                <span className="text-xs text-[var(--muted)]">{l.code}</span>
              </div>
              <div
                className="mt-1 text-sm text-[var(--muted)]"
                dir={l.rtl ? "rtl" : "ltr"}
              >
                {l.nativeLabel}
                {l.experimental ? " · experimental" : ""}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-16 text-sm text-[var(--muted)]">
        <p>
          Open-source. Coqui XTTS-v2 runs locally on Apple Silicon (MPS) for five
          languages. Bengali uses a separate Indic model and is marked experimental.
        </p>
      </section>
    </div>
  );
}
