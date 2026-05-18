import { getInferUrl } from "./api";
import { appendFile } from "./uploadFile";
import { saveBytes } from "./saveBytes";

export type Template = {
  id: string;
  label: string;
  preview_url: string;
  image_url: string;
};

export async function listTemplates(): Promise<Template[]> {
  const url = await getInferUrl();
  const r = await fetch(`${url}/templates`, { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`templates ${r.status}`);
  const j = (await r.json()) as { templates: Template[] };
  return j.templates;
}

export async function templatePreviewUrl(t: Template): Promise<string> {
  const base = await getInferUrl();
  return `${base}${t.preview_url}`;
}

export type ComposeArgs = {
  audioUri: string;
  audioMime: string;
  audioName: string;
  templateId?: string;
  backgroundUri?: string;
  backgroundMime?: string;
  backgroundName?: string;
  label?: string;
  sublabel?: string;
};

export async function composeVideo(args: ComposeArgs): Promise<string> {
  const url = await getInferUrl();
  const form = new FormData();
  await appendFile(form, "audio", {
    uri: args.audioUri,
    name: args.audioName,
    mime: args.audioMime,
  });
  if (args.templateId) form.append("template_id", args.templateId);
  if (args.backgroundUri) {
    await appendFile(form, "background", {
      uri: args.backgroundUri,
      name: args.backgroundName ?? "bg.jpg",
      mime: args.backgroundMime ?? "image/jpeg",
    });
  }
  if (args.label) form.append("label", args.label);
  if (args.sublabel) form.append("sublabel", args.sublabel);

  const r = await fetch(`${url}/compose-video`, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(120_000),
  });
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    try {
      const j = JSON.parse(t) as { detail?: string };
      throw new Error(j.detail ?? t);
    } catch {
      throw new Error(t || `compose-video ${r.status}`);
    }
  }

  const buf = await r.arrayBuffer();
  const saved = await saveBytes(buf, "video/mp4", `voicesynth-${Date.now()}.mp4`);
  return saved.uri;
}
