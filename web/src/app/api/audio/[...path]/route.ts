import { createReadStream, statSync, existsSync } from "node:fs";
import { extname } from "node:path";
import type { NextRequest } from "next/server";
import { Readable } from "node:stream";
import { pathFor } from "@/lib/storage";

const MIME: Record<string, string> = {
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".webm": "audio/webm",
  ".ogg": "audio/ogg",
  ".flac": "audio/flac",
};

export async function GET(
  req: NextRequest,
  ctx: RouteContext<"/api/audio/[...path]">,
) {
  const { path } = await ctx.params;
  const segments = Array.isArray(path) ? path : [path];
  // prevent traversal
  if (segments.some((s) => s.includes("..") || s.includes("\0"))) {
    return new Response("bad path", { status: 400 });
  }
  const key = segments.join("/");
  const full = pathFor(key);
  if (!existsSync(full)) return new Response("not found", { status: 404 });

  const stat = statSync(full);
  const ext = extname(full).toLowerCase();
  const type = MIME[ext] ?? "application/octet-stream";

  const range = req.headers.get("range");
  if (range) {
    const m = range.match(/bytes=(\d+)-(\d*)/);
    if (m) {
      const start = Number(m[1]);
      const end = m[2] ? Number(m[2]) : stat.size - 1;
      const stream = createReadStream(full, { start, end });
      return new Response(Readable.toWeb(stream) as unknown as ReadableStream, {
        status: 206,
        headers: {
          "content-type": type,
          "content-length": String(end - start + 1),
          "content-range": `bytes ${start}-${end}/${stat.size}`,
          "accept-ranges": "bytes",
        },
      });
    }
  }

  const stream = createReadStream(full);
  return new Response(Readable.toWeb(stream) as unknown as ReadableStream, {
    headers: {
      "content-type": type,
      "content-length": String(stat.size),
      "accept-ranges": "bytes",
    },
  });
}
