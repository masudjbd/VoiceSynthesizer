"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function LibraryActions({ voiceId }: { voiceId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function del() {
    if (!confirm("Delete this voice and all its clips?")) return;
    setBusy(true);
    try {
      await fetch(`/api/voices/${voiceId}`, { method: "DELETE" });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      onClick={del}
      disabled={busy}
      className="rounded border border-red-300 px-2 py-1 text-xs text-red-600"
    >
      {busy ? "…" : "Delete"}
    </button>
  );
}
