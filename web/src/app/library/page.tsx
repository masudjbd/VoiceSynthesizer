import Link from "next/link";
import { desc } from "drizzle-orm";
import { db } from "@/lib/db";
import { voices, clips } from "@/lib/db/schema";
import { LibraryView } from "./library-view";

export const dynamic = "force-dynamic";

export default async function LibraryPage() {
  const allVoices = db.select().from(voices).orderBy(desc(voices.createdAt)).all();
  const allClips = db.select().from(clips).orderBy(desc(clips.createdAt)).all();

  const clipsPerVoice = new Map<string, number>();
  for (const c of allClips)
    clipsPerVoice.set(c.voiceId, (clipsPerVoice.get(c.voiceId) ?? 0) + 1);

  return (
    <div className="mx-auto max-w-4xl px-6 py-10">
      <div className="flex items-baseline justify-between">
        <h1 className="text-3xl font-semibold tracking-tight">Library</h1>
        <Link
          href="/voices/new"
          className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)]"
        >
          + New voice
        </Link>
      </div>

      <LibraryView
        voices={allVoices.map((v) => ({
          id: v.id,
          name: v.name,
          sourceType: v.sourceType,
          languageHint: v.languageHint,
          durationS: v.durationS,
          clipCount: clipsPerVoice.get(v.id) ?? 0,
          createdAt: v.createdAt,
        }))}
        clips={allClips.map((c) => ({
          id: c.id,
          voiceId: c.voiceId,
          language: c.language,
          text: c.text,
          createdAt: c.createdAt,
        }))}
      />
    </div>
  );
}
