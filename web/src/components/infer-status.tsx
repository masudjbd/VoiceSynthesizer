"use client";
import { useEffect, useState } from "react";

export function InferStatus() {
  const [state, setState] = useState<"checking" | "up" | "down">("checking");

  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      try {
        const r = await fetch("/api/health", { cache: "no-store" });
        const j = (await r.json()) as { ok: boolean };
        if (!cancelled) setState(j.ok ? "up" : "down");
      } catch {
        if (!cancelled) setState("down");
      }
    };
    tick();
    const id = setInterval(tick, 10000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  const color =
    state === "up"
      ? "bg-emerald-500"
      : state === "down"
        ? "bg-red-500"
        : "bg-zinc-400";
  const label =
    state === "up" ? "infer up" : state === "down" ? "infer down" : "checking";
  return (
    <span
      title={label}
      className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)]"
    >
      <span className={`h-2 w-2 rounded-full ${color}`} />
      {label}
    </span>
  );
}
