"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Props = {
  voiceId: string;
  initial: string;
};

export function VoiceName({ voiceId, initial }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  async function save() {
    const next = value.trim();
    if (!next || next === initial) {
      setEditing(false);
      setValue(initial);
      return;
    }
    setBusy(true);
    try {
      const r = await fetch(`/api/voices/${voiceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: next }),
      });
      if (r.ok) {
        setEditing(false);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  if (!editing) {
    return (
      <h1 className="group flex items-baseline gap-2 text-3xl font-semibold tracking-tight">
        {initial}
        <button
          onClick={() => setEditing(true)}
          aria-label="Rename voice"
          className="rounded p-1 text-sm text-[var(--muted)] opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
        >
          ✎
        </button>
      </h1>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") void save();
          if (e.key === "Escape") {
            setEditing(false);
            setValue(initial);
          }
        }}
        disabled={busy}
        className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-3xl font-semibold tracking-tight"
      />
      <button
        onClick={save}
        disabled={busy}
        className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-sm text-[var(--accent-fg)]"
      >
        {busy ? "…" : "Save"}
      </button>
      <button
        onClick={() => {
          setEditing(false);
          setValue(initial);
        }}
        className="rounded-md border border-[var(--border)] px-3 py-1.5 text-sm"
      >
        Cancel
      </button>
    </div>
  );
}
