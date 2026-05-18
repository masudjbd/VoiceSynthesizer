import { pingInfer } from "@/lib/infer";

export async function GET() {
  const r = await pingInfer();
  return Response.json(r);
}
