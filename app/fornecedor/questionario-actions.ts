"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sendEmailsSoon } from "@/lib/email/outbox";
import { createClient } from "@/lib/supabase/server";
import { ANSWER_EVIDENCE_PATH, EVIDENCE_BUCKET, EVIDENCE_MAX_BYTES, sniffType } from "@/lib/evidence/rules";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ANSWERS = ["sim", "parcial", "nao", "na"];

function questionnaireError(message: string | undefined): string {
  if (!message) return "Não foi possível salvar.";
  const ours = ["Não há questionário aberto", "Resposta inválida", "Faltam", "resposta(s)", "Questionário indisponível", "Pergunta inexistente", "Acesso do fornecedor", "Arquivo de evidência", "Envio de evidência"];
  return ours.some((p) => message.includes(p)) ? message.slice(0, 220) : "Não foi possível salvar.";
}

/**
 * Saves every answered question with the contact's own session; with
 * intent=enviar, also submits. The database checks vendor, status and deadline.
 */
export async function vendorSaveAssessment(assessmentId: string, fd: FormData) {
  sendEmailsSoon();
  if (!UUID.test(assessmentId)) redirect("/fornecedor");
  const base = `/fornecedor/questionario/${assessmentId}`;
  const supabase = await createClient();
  const positions = fd.getAll("position").map(Number).filter((n) => Number.isInteger(n) && n > 0 && n < 1000);
  for (const p of positions) {
    const answer = String(fd.get(`a-${p}`) ?? "");
    if (!ANSWERS.includes(answer)) continue;
    const { error } = await supabase.rpc("vendor_assessment_save", {
      p_assessment: assessmentId,
      p_position: p,
      p_answer: answer,
      p_comment: String(fd.get(`c-${p}`) ?? "").slice(0, 2000),
      p_evidence: String(fd.get(`e-${p}`) ?? "").slice(0, 500),
      p_na: String(fd.get(`n-${p}`) ?? "").slice(0, 1000),
    });
    if (error) redirect(`${base}?erro=${encodeURIComponent(questionnaireError(error.message))}`);
  }
  // Integração entre sistemas (migration 030): the vendor's own answer, kept next to the analyst's.
  const integration = String(fd.get("integration_answer") ?? "");
  if (["sim", "nao", "nao_sei"].includes(integration)) {
    const scenarios = fd.getAll("integration_scenarios").map(String).filter((s) => /^[a-z_]{2,20}$/.test(s));
    const { error } = await supabase.rpc("vendor_set_integration", { p_answer: integration, p_scenarios: scenarios });
    if (error) redirect(`${base}?erro=${encodeURIComponent(questionnaireError(error.message))}`);
  }
  revalidatePath(base);
  if (fd.get("intent") === "enviar") {
    const { error } = await supabase.rpc("vendor_assessment_submit", { p_assessment: assessmentId });
    if (error) redirect(`${base}?erro=${encodeURIComponent(questionnaireError(error.message))}`);
    redirect(`${base}?ok=enviado`);
  }
  redirect(`${base}?ok=salvo`);
}

/**
 * After the browser uploaded a file to Storage with the contact's session,
 * the server reads it back, checks the real type from its first bytes and
 * computes SHA-256. Only then the database registers it for the analyst.
 */
export async function registerAnswerEvidence(path: string, fileName: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!ANSWER_EVIDENCE_PATH.test(path)) return { ok: false, error: "Envio de evidência inválido." };
  const supabase = await createClient();
  const { data: blob, error } = await supabase.storage.from(EVIDENCE_BUCKET).download(path);
  if (error || !blob) return { ok: false, error: "Arquivo não encontrado após o envio. Tente de novo." };
  if (blob.size < 1 || blob.size > EVIDENCE_MAX_BYTES) return { ok: false, error: "Arquivo acima de 5 MB." };
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (sniffType(bytes) !== path.split(".").pop()) return { ok: false, error: `"${fileName.slice(0, 60)}" não é um PDF, PNG ou JPG válido.` };
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const { error: regError } = await supabase.rpc("register_answer_evidence", { p_path: path, p_name: fileName.slice(0, 200), p_sha256: sha256 });
  if (regError) return { ok: false, error: questionnaireError(regError.message) };
  revalidatePath(`/fornecedor/questionario/${path.split("/")[1]}`);
  return { ok: true };
}
