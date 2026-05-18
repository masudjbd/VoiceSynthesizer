import { v4 as uuid } from "uuid";
import { eq, and, inArray } from "drizzle-orm";
import { db } from "./db";
import { jobs, voices, clips } from "./db/schema";
import { synthesize } from "./infer";
import { saveBuffer } from "./storage";
import type { LanguageCode } from "./languages";

export type EnqueueInput = {
  voiceId: string;
  language: LanguageCode;
  text: string;
  temperature?: number;
  speed?: number;
  repetitionPenalty?: number;
};

type RunningSlot = { abort: AbortController; jobId: string };

const MAX_PARALLEL = 1;
const queue: string[] = [];
const running = new Map<string, RunningSlot>();

let bootCleaned = false;
function cleanupOnBoot() {
  if (bootCleaned) return;
  bootCleaned = true;
  // Anything left in "running" or "queued" from a previous process is orphaned.
  const stale = db
    .select({ id: jobs.id })
    .from(jobs)
    .where(inArray(jobs.status, ["running", "queued"]))
    .all();
  if (stale.length) {
    db.update(jobs)
      .set({
        status: "failed",
        error: "process restarted before completion",
        finishedAt: new Date(),
      })
      .where(inArray(jobs.status, ["running", "queued"]))
      .run();
    console.warn(`jobs: marked ${stale.length} stale job(s) as failed on boot`);
  }
}

export function enqueueSynthesis(input: EnqueueInput): string {
  cleanupOnBoot();
  const id = uuid();
  db.insert(jobs)
    .values({
      id,
      voiceId: input.voiceId,
      status: "queued",
      language: input.language,
      text: input.text,
      paramsJson: JSON.stringify({
        temperature: input.temperature,
        speed: input.speed,
        repetitionPenalty: input.repetitionPenalty,
      }),
    })
    .run();
  queue.push(id);
  setImmediate(drain);
  return id;
}

export function cancelJob(id: string): boolean {
  const slot = running.get(id);
  if (slot) {
    slot.abort.abort();
    return true;
  }
  // Not running — try to remove from queue
  const idx = queue.indexOf(id);
  if (idx >= 0) {
    queue.splice(idx, 1);
    db.update(jobs)
      .set({ status: "cancelled", finishedAt: new Date() })
      .where(and(eq(jobs.id, id), eq(jobs.status, "queued")))
      .run();
    return true;
  }
  return false;
}

function drain() {
  while (running.size < MAX_PARALLEL && queue.length > 0) {
    const id = queue.shift()!;
    const job = db.select().from(jobs).where(eq(jobs.id, id)).get();
    if (!job || job.status !== "queued") continue;
    runJob(id).catch((e) => {
      console.error(`job ${id} crashed`, e);
    });
  }
}

async function runJob(id: string) {
  const job = db.select().from(jobs).where(eq(jobs.id, id)).get();
  if (!job) return;
  const voice = db.select().from(voices).where(eq(voices.id, job.voiceId)).get();
  if (!voice) {
    db.update(jobs)
      .set({
        status: "failed",
        error: "voice deleted before job ran",
        finishedAt: new Date(),
      })
      .where(eq(jobs.id, id))
      .run();
    return;
  }

  const abort = new AbortController();
  running.set(id, { abort, jobId: id });
  db.update(jobs)
    .set({ status: "running", startedAt: new Date() })
    .where(eq(jobs.id, id))
    .run();

  let params: { temperature?: number; speed?: number; repetitionPenalty?: number } = {};
  try {
    if (job.paramsJson) params = JSON.parse(job.paramsJson);
  } catch {}

  // IndicF5 (used for Bangla) needs an Indic-language reference; English
  // refs produce garbled phonemes. Prefer the voice's dedicated Indic
  // reference for bn when present, falling back to the default sample
  // (which will only work if its transcript is in an Indic language).
  const useIndicRef =
    job.language === "bn" && !!voice.indicSamplePath && !!voice.indicSampleTranscript;
  const refKey = useIndicRef ? voice.indicSamplePath! : voice.samplePath;
  const refText = useIndicRef ? voice.indicSampleTranscript : voice.sampleTranscript;

  try {
    const out = await synthesize({
      voiceSampleKey: refKey,
      language: job.language as LanguageCode,
      text: job.text,
      referenceText: refText,
      temperature: params.temperature,
      speed: params.speed,
      repetitionPenalty: params.repetitionPenalty,
      signal: abort.signal,
    });

    const { key } = await saveBuffer("clips", out.audio, ".wav");
    const clipId = uuid();
    db.insert(clips)
      .values({
        id: clipId,
        voiceId: voice.id,
        language: job.language,
        text: job.text,
        audioPath: key,
        durationS: out.durationS,
        paramsJson: job.paramsJson,
      })
      .run();

    db.update(jobs)
      .set({ status: "done", clipId, finishedAt: new Date() })
      .where(eq(jobs.id, id))
      .run();
  } catch (e) {
    const msg =
      abort.signal.aborted
        ? "cancelled"
        : e instanceof Error
          ? e.message
          : "unknown error";
    db.update(jobs)
      .set({
        status: abort.signal.aborted ? "cancelled" : "failed",
        error: msg,
        finishedAt: new Date(),
      })
      .where(eq(jobs.id, id))
      .run();
  } finally {
    running.delete(id);
    setImmediate(drain);
  }
}

export function getJob(id: string) {
  return db.select().from(jobs).where(eq(jobs.id, id)).get();
}

export function listJobsForVoice(voiceId: string) {
  return db
    .select()
    .from(jobs)
    .where(
      and(eq(jobs.voiceId, voiceId), inArray(jobs.status, ["queued", "running"])),
    )
    .all();
}
