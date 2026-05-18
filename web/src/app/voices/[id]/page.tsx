import { notFound } from "next/navigation";
import { eq, desc, and, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { voices, clips, jobs } from "@/lib/db/schema";
import { Synthesizer } from "@/components/synthesizer";
import { ABCompare } from "@/components/ab-compare";
import { ClipList } from "./clip-list";
import { InFlightJobs } from "./in-flight-jobs";
import { TranscriptEditor } from "./transcript-editor";
import { VoiceName } from "./voice-name";
import { SampleSection } from "./sample-section";
import { IndicSampleSection } from "./indic-sample-section";
import { LANGUAGE_BY_CODE, type LanguageCode } from "@/lib/languages";

export const dynamic = "force-dynamic";

export default async function VoiceDetailPage(
  props: PageProps<"/voices/[id]">,
) {
  const { id } = await props.params;
  const voice = db.select().from(voices).where(eq(voices.id, id)).get();
  if (!voice) notFound();

  const list = db
    .select()
    .from(clips)
    .where(eq(clips.voiceId, id))
    .orderBy(desc(clips.createdAt))
    .all();

  const liveJobs = db
    .select()
    .from(jobs)
    .where(
      and(eq(jobs.voiceId, id), inArray(jobs.status, ["queued", "running"])),
    )
    .orderBy(desc(jobs.createdAt))
    .all();

  const sampleSrc = `/api/audio/${voice.samplePath}`;

  return (
    <div className="mx-auto max-w-3xl px-6 py-10 space-y-8">
      <header>
        <div className="text-xs uppercase tracking-wider text-[var(--muted)]">
          Voice
        </div>
        <VoiceName voiceId={voice.id} initial={voice.name} />
        <div className="mt-1 text-sm text-[var(--muted)]">
          source: {voice.sourceType}
          {voice.durationS ? ` · ${Math.round(voice.durationS)}s` : ""}
          {voice.languageHint
            ? ` · recorded in ${LANGUAGE_BY_CODE[voice.languageHint as LanguageCode]?.label ?? voice.languageHint}`
            : ""}
          {voice.sampleTranscript ? " · transcript captured" : ""}
        </div>
      </header>

      <section>
        <div className="mb-2 text-xs uppercase tracking-wider text-[var(--muted)]">
          Original sample
        </div>
        <SampleSection
          src={sampleSrc}
          filename={`${voice.name}-sample.wav`}
          preprocess={
            voice.preprocessJson
              ? (JSON.parse(voice.preprocessJson) as never)
              : null
          }
        />
      </section>

      <section>
        <TranscriptEditor
          voiceId={voice.id}
          initial={voice.sampleTranscript}
        />
      </section>

      <section>
        <div className="mb-2 text-xs uppercase tracking-wider text-[var(--muted)]">
          Bangla / Indic reference
        </div>
        <IndicSampleSection
          voiceId={voice.id}
          existing={
            voice.indicSamplePath && voice.indicSampleTranscript
              ? {
                  src: `/api/audio/${voice.indicSamplePath}`,
                  transcript: voice.indicSampleTranscript,
                  durationS: voice.indicSampleDurationS,
                }
              : null
          }
        />
      </section>

      <section>
        <div className="mb-2 text-xs uppercase tracking-wider text-[var(--muted)]">
          Synthesize
        </div>
        <Synthesizer
          voiceId={voice.id}
          hasTranscript={!!voice.sampleTranscript}
          hasIndicReference={
            !!voice.indicSamplePath && !!voice.indicSampleTranscript
          }
        />
      </section>

      {liveJobs.length > 0 && (
        <section>
          <div className="mb-2 text-xs uppercase tracking-wider text-[var(--muted)]">
            In flight ({liveJobs.length})
          </div>
          <InFlightJobs
            jobs={liveJobs.map((j) => ({
              id: j.id,
              status: j.status,
              language: j.language,
              text: j.text,
              startedAt: j.startedAt,
              createdAt: j.createdAt,
            }))}
          />
        </section>
      )}

      {list.length > 0 && (
        <section>
          <div className="mb-2 text-xs uppercase tracking-wider text-[var(--muted)]">
            A/B compare
          </div>
          <ABCompare
            originalSrc={sampleSrc}
            clips={list.map((c) => ({
              id: c.id,
              language: c.language,
              text: c.text,
              audioPath: c.audioPath,
            }))}
          />
        </section>
      )}

      <section>
        <div className="mb-2 text-xs uppercase tracking-wider text-[var(--muted)]">
          Clips ({list.length})
        </div>
        <ClipList
          voiceId={voice.id}
          clips={list.map((c) => ({
            id: c.id,
            language: c.language,
            text: c.text,
            audioPath: c.audioPath,
            durationS: c.durationS,
            paramsJson: c.paramsJson,
            createdAt: c.createdAt,
          }))}
        />
      </section>
    </div>
  );
}
