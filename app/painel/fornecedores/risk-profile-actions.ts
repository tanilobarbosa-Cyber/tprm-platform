"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { redirectWithError } from "@/lib/flash";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VERDICTS = ["comprova", "so_declara", "insuficiente", "contradiz", "na_aceito", "na_recusado"];
const DECISIONS = ["aprovado", "condicional_b", "condicional_a", "vetado"];

async function go(path: string, kind: "erro" | "ok", msg: string, hash = ""): Promise<never> {
  if (kind === "erro") return redirectWithError(`${path}${hash}`, msg);
  redirect(`${path}${path.includes("?") ? "&" : "?"}ok=${encodeURIComponent(msg)}${hash}`);
}

const text = (fd: FormData, key: string, max: number) => String(fd.get(key) ?? "").trim().slice(0, max);

/** Analyst's opinion on the evidence of one answer (assessment in review). */
export async function reviewAnswer(assessmentId: string, position: number, fd: FormData) {
  if (!UUID.test(assessmentId) || !Number.isInteger(position) || position < 1) redirect("/painel/avaliacoes");
  const back = `/painel/avaliacoes/${assessmentId}`;
  const verdict = text(fd, "verdict", 20);
  if (!VERDICTS.includes(verdict)) return go(back, "erro", "Escolha o parecer da evidência.");
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("review_answer", {
    p_assessment: assessmentId,
    p_position: position,
    p_verdict: verdict,
    p_note: text(fd, "note", 1000) || null,
  });
  if (error) return go(back, "erro", friendlyDbError(error.message), `#q${position}`);
  revalidatePath(back);
  return go(back, "ok", "revisao_resposta", `#q${position}`);
}

/** The database computes and freezes the risk profile; a lenient verdict becomes a pending exception. */
export async function decideVendor(vendorId: string, assessmentId: string, fd: FormData) {
  if (!UUID.test(vendorId) || !UUID.test(assessmentId)) redirect("/painel/fornecedores");
  const back = `/painel/fornecedores/${vendorId}/perfil-risco?avaliacao=${assessmentId}`;
  const verdict = text(fd, "verdict", 20);
  if (!DECISIONS.includes(verdict)) return go(back, "erro", "Escolha o veredito.");
  const { supabase } = await requireStaff();
  const { data: id, error } = await supabase.rpc("decide_vendor", {
    p_assessment: assessmentId,
    p_verdict: verdict,
    p_justification: text(fd, "justification", 2000),
  });
  if (error || !id) return go(back, "erro", friendlyDbError(error?.message));
  const { data: d } = await supabase.from("vendor_decisions").select("status").eq("id", id).maybeSingle();
  revalidatePath(back);
  return go(back, "ok", d?.status === "pendente" ? "decisao_pendente" : "decisao_vigente");
}

/** C1.5 (migração 057): o analista revisa por escrito uma decisão vigente afetada pela regra nova da nota. */
export async function reviewDecisionRule(vendorId: string, assessmentId: string, decisionId: string, fd: FormData) {
  if (!UUID.test(vendorId) || !UUID.test(assessmentId) || !UUID.test(decisionId)) redirect("/painel/fornecedores");
  const back = `/painel/fornecedores/${vendorId}/perfil-risco?avaliacao=${assessmentId}`;
  const outcome = text(fd, "outcome", 20);
  if (outcome !== "confirmada" && outcome !== "reavaliar") return go(back, "erro", "Escolha se a decisão fica confirmada ou vai para reavaliação.");
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("review_decision_rule", {
    p_decision: decisionId,
    p_outcome: outcome,
    p_note: text(fd, "note", 2000),
  });
  if (error) return go(back, "erro", friendlyDbError(error.message));
  revalidatePath(back);
  return go(back, "ok", outcome === "confirmada" ? "regra_confirmada" : "regra_reavaliar");
}

/** Second person (CISO or committee; committee only for a critical vendor) approves or refuses an exception, with validity. */
export async function approveDecision(vendorId: string, assessmentId: string, decisionId: string, approve: boolean, fd: FormData) {
  if (!UUID.test(vendorId) || !UUID.test(assessmentId) || !UUID.test(decisionId)) redirect("/painel/fornecedores");
  const back = `/painel/fornecedores/${vendorId}/perfil-risco?avaliacao=${assessmentId}`;
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("approve_vendor_decision", {
    p_decision: decisionId,
    p_approve: approve,
    p_note: text(fd, "note", 1000),
    p_valid_until: approve && /^\d{4}-\d{2}-\d{2}$/.test(text(fd, "valid_until", 10)) ? text(fd, "valid_until", 10) : null,
  });
  if (error) return go(back, "erro", friendlyDbError(error.message));
  revalidatePath(back);
  return go(back, "ok", approve ? "excecao_aprovada" : "excecao_recusada");
}
