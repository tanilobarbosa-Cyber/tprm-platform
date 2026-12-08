import { NextResponse, type NextRequest } from "next/server";
import { isCronAuthorized } from "@/lib/security/cron-auth";
import { isDemoMode } from "@/lib/demo-mode";
import { collectExternalFacts } from "@/lib/external/scan";
import { createAnonClient } from "@/lib/supabase/anon";

// Weekly external rating (vercel.json). Vercel sends CRON_SECRET as a bearer token.
// SCAN_KEY (Vercel > Environment Variables, type Secret) comes from:
//   select public.rotate_scan_key();
// The server has no Supabase service key: the scan key only lists vendors due
// and records their scans. At most 3 vendors per run to fit the free plan.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  // Public demo: no e-mail, no scheduled writes (see lib/demo-mode.ts).
  if (isDemoMode()) return NextResponse.json({ skipped: "demo", scanned: 0, failed: 0 });
  const key = process.env.SCAN_KEY;
  if (!key) return NextResponse.json({ scanned: 0, failed: 0 });
  const supabase = createAnonClient();
  const { data, error } = await supabase.rpc("external_scan_due", { p_key: key, p_limit: 3 });
  if (error || !data) {
    console.error("[external] due", error?.message);
    return NextResponse.json({ scanned: 0, failed: 0 });
  }
  const rows = data as { vendor_id: string; domain: string }[];
  const results = await Promise.allSettled(
    rows.map(async (r) => {
      const facts = await collectExternalFacts(r.domain);
      const { error: e } = await supabase.rpc("record_external_scan_by_key", {
        p_key: key,
        p_vendor: r.vendor_id,
        p_domain: r.domain,
        p_facts: facts,
      });
      if (e) throw new Error(e.message);
    }),
  );
  const failed = results.filter((x) => x.status === "rejected").length;
  // Never log domains or vendor ids here, only counts.
  if (failed) console.error("[external] failed", failed);
  return NextResponse.json({ scanned: rows.length - failed, failed });
}
