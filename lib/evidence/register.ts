import "server-only";
import { createHash } from "node:crypto";
import type { createClient } from "@/lib/supabase/server";
import { evidenceReceipt, RECEIPT_MISSING } from "@/lib/evidence/receipt";
import { EVIDENCE_BUCKET, EVIDENCE_MAX_BYTES, EVIDENCE_PATH, sniffType } from "@/lib/evidence/rules";

/**
 * Registers a file the browser already uploaded for an action, from the vendor portal (015) or from the
 * team (107). The server reads it back with the person's own session, checks the real type from its first
 * bytes and computes SHA-256. The database decides who may attach, and only accepts what the server signed (073).
 */
export async function registerActionFile(
  supabase: Awaited<ReturnType<typeof createClient>>,
  path: string,
  fileName: string,
  dbError: (message: string | undefined) => string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!EVIDENCE_PATH.test(path)) return { ok: false, error: "Envio de evidência inválido." };
  const { data: blob, error } = await supabase.storage.from(EVIDENCE_BUCKET).download(path);
  if (error || !blob) return { ok: false, error: "Arquivo não encontrado após o envio. Tente de novo." };
  if (blob.size < 1 || blob.size > EVIDENCE_MAX_BYTES) return { ok: false, error: "Arquivo acima de 5 MB." };
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const type = sniffType(bytes);
  if (!type || type !== path.split(".").pop()) return { ok: false, error: `"${fileName.slice(0, 60)}" não é um PDF, PNG ou JPG válido.` };
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const receipt = evidenceReceipt(path, sha256, type);
  if (!receipt) return { ok: false, error: RECEIPT_MISSING };
  const { error: regError } = await supabase.rpc("register_evidence_file", { p_path: path, p_name: fileName.slice(0, 200), p_sha256: sha256, p_receipt: receipt });
  if (regError) {
    console.error("[evidence] register", regError.message);
    return { ok: false, error: dbError(regError.message) };
  }
  return { ok: true };
}
