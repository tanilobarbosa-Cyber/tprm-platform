"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { redirectWithError } from "@/lib/flash";
import { sendEmailsSoon } from "@/lib/email/outbox";
import { createClient } from "@/lib/supabase/server";
import { ANSWER_EVIDENCE_PATH, EVIDENCE_BUCKET, EVIDENCE_MAX_BYTES, sniffType } from "@/lib/evidence/rules";
import { evidenceReceipt, RECEIPT_MISSING } from "@/lib/evidence/receipt";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ANSWERS = ["sim", "parcial", "nao", "na"];

function questionnaireError(message: string | undefined): string {
  if (!message) return "Não foi possível salvar.";
  const ours = ["Não há questionário aberto", "Resposta inválida", "Faltam", "resposta(s)", "Questionário indisponível", "Pergunta inexistente", "Acesso do fornecedor", "Arquivo de evidência", "Envio de evidência", "N/A", "não aceita", "pergunta de entrada", "Esta resposta está travada", "Falta complementar", "Não há pedido de complemento"];
  return ours.some((p) => message.includes(p)) ? message.slice(0, 220) : "Não foi possível salvar.";
}

export type SaveResult = { ok: true; savedAt: string } | { ok: false; error: string };

/**
 * Autosave of one question (U1), with the contact's own session. The screen
 * calls it when an answer changes and after the vendor stops typing. The
 * database checks vendor, status, deadline and the N/A rule (migration 053);
 * every write lands in the audit trail with the person who made it (055).
 */
export async function vendorSaveAnswer(
  assessmentId: string,
  position: number,
  input: { answer: string; comment: string; evidence: string; na: string; gate?: string; detail?: string },
): Promise<SaveResult> {
  if (!UUID.test(assessmentId) || !Number.isInteger(position) || position < 1 || position > 999) {
    return { ok: false, error: "Pergunta inexistente" };
  }
  // "Não" na pergunta de entrada (061) chega sem resposta principal: o banco grava N/A.
  const gate = input.gate === "sim" || input.gate === "nao" ? input.gate : null;
  const answer = gate === "nao" ? "na" : input.answer;
  if (!ANSWERS.includes(answer)) return { ok: false, error: "Resposta inválida" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("vendor_assessment_save", {
    p_assessment: assessmentId,
    p_position: position,
    p_answer: answer,
    p_comment: String(input.comment ?? "").slice(0, 2000),
    p_evidence: String(input.evidence ?? "").slice(0, 500),
    p_na: String(input.na ?? "").slice(0, 1000),
    p_gate: gate,
    p_detail: String(input.detail ?? "").slice(0, 2000),
  });
  if (error) return { ok: false, error: questionnaireError(error.message) };
  return { ok: true, savedAt: new Date().toISOString() };
}

/** Autosave of the "Integração entre sistemas" block (migration 030): the vendor's own answer. */
export async function vendorSaveIntegration(answer: string, scenarios: string[]): Promise<SaveResult> {
  if (!["sim", "nao", "nao_sei"].includes(answer)) return { ok: false, error: "Resposta inválida" };
  const clean = scenarios.map(String).filter((s) => /^[a-z_]{2,20}$/.test(s)).slice(0, 20);
  const supabase = await createClient();
  const { error } = await supabase.rpc("vendor_set_integration", { p_answer: answer, p_scenarios: answer === "sim" ? clean : [] });
  if (error) return { ok: false, error: questionnaireError(error.message) };
  return { ok: true, savedAt: new Date().toISOString() };
}

/**
 * Mensagem do fornecedor para o analista numa pergunta do pedido de complemento
 * (UX-14b, migração 081). Gravada no próprio pedido, que fica na trilha; o banco
 * recusa pergunta fora do pedido e questionário fechado ou vencido.
 */
export async function vendorSaveComplementNote(assessmentId: string, position: number, note: string): Promise<SaveResult> {
  if (!UUID.test(assessmentId) || !Number.isInteger(position) || position < 1 || position > 999) {
    return { ok: false, error: "Pergunta inexistente" };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("vendor_complement_note", {
    p_assessment: assessmentId,
    p_position: position,
    p_note: String(note ?? "").slice(0, 1000),
  });
  if (error) return { ok: false, error: questionnaireError(error.message) };
  return { ok: true, savedAt: new Date().toISOString() };
}

/**
 * Sends the questionnaire after the review step. The declaration checkbox is
 * required on screen; the submission itself is recorded in the audit trail
 * with the authenticated contact. assessment_submit_check stays the authority.
 */
export async function vendorSubmitAssessment(assessmentId: string, fd: FormData) {
  sendEmailsSoon();
  if (!UUID.test(assessmentId)) redirect("/fornecedor");
  const base = `/fornecedor/questionario/${assessmentId}`;
  if (fd.get("declaro") !== "sim") return redirectWithError(`${base}#revisar`, "Marque a declaração antes de enviar.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("vendor_assessment_submit", { p_assessment: assessmentId });
  if (error) return redirectWithError(`${base}#revisar`, questionnaireError(error.message));
  revalidatePath(base);
  redirect(`${base}?ok=enviado`);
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
  const type = sniffType(bytes);
  if (!type || type !== path.split(".").pop()) return { ok: false, error: `"${fileName.slice(0, 60)}" não é um PDF, PNG ou JPG válido.` };
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const receipt = evidenceReceipt(path, sha256, type); // 073: the database only accepts what the server signed
  if (!receipt) return { ok: false, error: RECEIPT_MISSING };
  const { error: regError } = await supabase.rpc("register_answer_evidence", { p_path: path, p_name: fileName.slice(0, 200), p_sha256: sha256, p_receipt: receipt });
  if (regError) return { ok: false, error: questionnaireError(regError.message) };
  revalidatePath(`/fornecedor/questionario/${path.split("/")[1]}`);
  return { ok: true };
}
