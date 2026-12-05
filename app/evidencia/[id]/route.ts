import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { EVIDENCE_BUCKET } from "@/lib/evidence/rules";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Download of one evidence file. The database decides who may read it
 * (evidence_file_path); the link is signed for 60 seconds and forces download.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const notFound = new NextResponse("Arquivo não encontrado ou sem acesso.", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
  if (!UUID.test(id)) return notFound;
  const supabase = await createClient();
  const { data } = await supabase.rpc("evidence_file_path", { p_id: id });
  const f = data as { path: string; name: string } | null;
  if (!f?.path) return notFound;
  const { data: signed } = await supabase.storage.from(EVIDENCE_BUCKET).createSignedUrl(f.path, 60, { download: f.name });
  if (!signed?.signedUrl) return notFound;
  return NextResponse.redirect(signed.signedUrl, { status: 302, headers: { "cache-control": "no-store", "referrer-policy": "no-referrer" } });
}
