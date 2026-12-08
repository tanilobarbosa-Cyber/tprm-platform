import { NextResponse, type NextRequest } from "next/server";
import { isCronAuthorized } from "@/lib/security/cron-auth";
import { createAnonClient } from "@/lib/supabase/anon";

// Daily keep-alive (vercel.json). The Supabase Free plan pauses a project after
// about 7 days without activity; this makes one tiny database call per day.
// Least privilege: no new key or grant. It calls risk_level(), a pure function
// that anon can already execute and that reads no table.
// Vercel sends CRON_SECRET as a bearer token.
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { error } = await createAnonClient().rpc("risk_level", { score: 1 });
  if (error) {
    console.error("[keepalive]", error.message);
    return NextResponse.json({ ok: false }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
