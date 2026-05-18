import Link from "next/link";

export default function NewVoicePage() {
  return (
    <div className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Create a voice</h1>
      <p className="mt-2 text-[var(--muted)]">
        Choose how to give the model a sample of your voice.
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <Link
          href="/voices/new/upload"
          className="group rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-6 transition-colors hover:border-[var(--accent)]"
        >
          <div className="text-2xl">📁</div>
          <h2 className="mt-3 font-medium">Upload audio</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Drop in an existing recording. 60s minimum, 5–10 minutes ideal.
          </p>
        </Link>

        <Link
          href="/voices/new/record"
          className="group rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-6 transition-colors hover:border-[var(--accent)]"
        >
          <div className="text-2xl">🎙️</div>
          <h2 className="mt-3 font-medium">Record now</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Read a curated 5-minute script aloud through your microphone.
          </p>
        </Link>
      </div>

      <div className="mt-10 text-sm text-[var(--muted)]">
        <p>
          Need clean audio for the best clone: quiet room, no background music,
          no echo. The model only needs ~60 seconds to clone a voice — more
          helps but plateaus around 5 minutes.
        </p>
      </div>
    </div>
  );
}
