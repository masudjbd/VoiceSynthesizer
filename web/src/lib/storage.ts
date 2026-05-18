import { mkdirSync, existsSync, createWriteStream } from "node:fs";
import { writeFile, unlink, stat } from "node:fs/promises";
import { join, dirname, extname } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { v4 as uuid } from "uuid";

const STORAGE_ROOT =
  process.env.STORAGE_ROOT ?? join(process.cwd(), "data", "blobs");

function ensureDir(p: string) {
  if (!existsSync(p)) mkdirSync(p, { recursive: true });
}

function safeKey(prefix: string, ext: string): string {
  const cleanExt = ext.startsWith(".") ? ext : `.${ext}`;
  return `${prefix}/${uuid()}${cleanExt}`;
}

export async function saveBuffer(
  prefix: "samples" | "clips",
  buf: Buffer,
  ext: string,
): Promise<{ key: string; bytes: number }> {
  const key = safeKey(prefix, ext);
  const full = join(STORAGE_ROOT, key);
  ensureDir(dirname(full));
  await writeFile(full, buf);
  return { key, bytes: buf.byteLength };
}

export async function saveStream(
  prefix: "samples" | "clips",
  stream: ReadableStream<Uint8Array> | NodeJS.ReadableStream,
  ext: string,
): Promise<{ key: string; bytes: number }> {
  const key = safeKey(prefix, ext);
  const full = join(STORAGE_ROOT, key);
  ensureDir(dirname(full));

  const nodeStream =
    stream instanceof ReadableStream
      ? Readable.fromWeb(stream as never)
      : (stream as NodeJS.ReadableStream);

  await pipeline(nodeStream, createWriteStream(full));
  const s = await stat(full);
  return { key, bytes: s.size };
}

export function pathFor(key: string): string {
  return join(STORAGE_ROOT, key);
}

export async function removeKey(key: string): Promise<void> {
  try {
    await unlink(pathFor(key));
  } catch {
    // ignore
  }
}

export function inferExtFromMime(mime: string | null | undefined): string {
  if (!mime) return ".bin";
  if (mime.includes("wav")) return ".wav";
  if (mime.includes("mpeg") || mime.includes("mp3")) return ".mp3";
  if (mime.includes("webm")) return ".webm";
  if (mime.includes("ogg")) return ".ogg";
  if (mime.includes("mp4") || mime.includes("m4a")) return ".m4a";
  if (mime.includes("flac")) return ".flac";
  return ".bin";
}

export function inferExtFromName(name: string): string {
  const e = extname(name).toLowerCase();
  return e || ".bin";
}
