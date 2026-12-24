"use server";

import { sendEmailsSoon } from "@/lib/email/outbox";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { redirectWithError } from "@/lib/flash";
import { createHash } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { EVIDENCE_BUCKET, EVIDENCE_MAX_BYTES, EVIDENCE_PATH, sniffType } from "@/lib/evidence/rules";
import { evidenceReceipt, RECEIPT_MISSING } from "@/lib/evidence/receipt";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function vendorError(message: string | undefined): string {
  if (!message) return "Não foi possível concluir.";
  const ours = ["Descreva a evidência", "Ação inexistente", "Questionário indisponível", "Acesso do fornecedor", "Observação muito longa", "Arquivo de evidência", "Envio de evidência"];
  return ours.some((p) => message.includes(p)) ? message.slice(0, 200) : "Não foi possível concluir.";
}

/** The database checks that the action belongs to the signed-in contact's vendor. */
export async function vendorSubmitEvidence(actionId: string, fd: FormData) {
  sendEmailsSoon();
  if (!UUID.test(actionId)) redirect("/fornecedor");
  const supabase = await createClient();
  const { error } = await supabase.rpc("vendor_action_submit", {
    p_action: actionId,
    p_evidence: String(fd.get("evidence") ?? "").slice(0, 2000),
    p_comment: String(fd.get("comment") ?? "").slice(0, 1000),
  });
  if (error) return redirectWithError(`/fornecedor/acao/${actionId}`, vendorError(error.message));
  revalidatePath("/fornecedor");
  redirect(`/fornecedor/acao/${actionId}?ok=evidencia`);
}

/**
 * After the browser uploaded a file to Storage (with the vendor's own session),
 * the server reads it back, checks the real type from its first bytes and
 * computes SHA-256. Only then the database registers it for the analyst.
 */
export async function registerEvidence(path: string, fileName: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!EVIDENCE_PATH.test(path)) return { ok: false, error: "Envio de evidência inválido." };
  const supabase = await createClient();
  const { data: blob, error } = await supabase.storage.from(EVIDENCE_BUCKET).download(path);
  if (error || !blob) return { ok: false, error: "Arquivo não encontrado após o envio. Tente de novo." };
  if (blob.size < 1 || blob.size > EVIDENCE_MAX_BYTES) return { ok: false, error: "Arquivo acima de 5 MB." };
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const type = sniffType(bytes);
  if (!type || type !== path.split(".").pop()) return { ok: false, error: `"${fileName.slice(0, 60)}" não é um PDF, PNG ou JPG válido.` };
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const receipt = evidenceReceipt(path, sha256, type); // 073: the database only accepts what the server signed
  if (!receipt) return { ok: false, error: RECEIPT_MISSING };
  const { error: regError } = await supabase.rpc("register_evidence_file", { p_path: path, p_name: fileName.slice(0, 200), p_sha256: sha256, p_receipt: receipt });
  if (regError) return { ok: false, error: vendorError(regError.message) };
  return { ok: true };
}

export async function vendorSignOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/fornecedor/entrar");
}
