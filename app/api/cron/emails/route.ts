import { NextResponse, type NextRequest } from "next/server";
import { isCronAuthorized } from "@/lib/security/cron-auth";
import { isDemoMode } from "@/lib/demo-mode";
import { processOutbox } from "@/lib/email/outbox";

// Daily safety net (vercel.json). Most e-mails go right after the action that
// created them; this catches anything left. Vercel sends CRON_SECRET as a bearer token.
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  // Public demo: no e-mail, no scheduled writes (see lib/demo-mode.ts).
  if (isDemoMode()) return NextResponse.json({ skipped: "demo", sent: 0, failed: 0 });
  const result = await processOutbox(50);
  return NextResponse.json(result);
}
