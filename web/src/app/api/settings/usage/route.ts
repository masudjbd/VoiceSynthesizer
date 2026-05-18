import type { NextRequest } from "next/server";
import { getMonthlyUsage } from "@/lib/settings";

export async function GET(req: NextRequest) {
  const offset = Number(req.nextUrl.searchParams.get("offset") ?? "0");
  const data = getMonthlyUsage(Number.isFinite(offset) ? offset : 0);
  return Response.json(data);
}
