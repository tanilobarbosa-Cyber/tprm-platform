"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sendEmailsSoon } from "@/lib/email/outbox";
import { redirectWithError } from "@/lib/flash";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Segunda pessoa na ficha do risco (097). O banco confere papel, alçada, MFA, escopo e segregação de
 * funções, e grava tudo na trilha. Aqui só se confere o formato e se escolhe para onde voltar.
 */
async function decidir(riskId: string, rpc: string, args: Record<string, unknown>, ok: (data: unknown) => string): Promise<never> {
  sendEmailsSoon();
  const { supabase } = await requireStaff();
  const { data, error } = await supabase.rpc(rpc, args);
  if (error) {
    console.error(`[riscos] ${rpc}`, error.message);
    return redirectWithError(`/painel/riscos/${riskId}#decidir`, friendlyDbError(error.message));
  }
  const { data: r } = await supabase.from("vendor_risks").select("vendor_id").eq("id", riskId).maybeSingle();
  if (r?.vendor_id) revalidatePath(`/painel/fornecedores/${r.vendor_id}`);
  revalidatePath(`/painel/riscos/${riskId}`);
  revalidatePath("/painel/riscos/aceites");
  revalidatePath("/painel/riscos");
  redirect(`/painel/riscos/${riskId}?ok=${ok(data)}`);
}

function conferir(...ids: string[]) {
  if (!ids.every((i) => UUID.test(i))) redirect("/painel/riscos");
}

const nota = (fd: FormData) => String(fd.get("note") ?? "").trim().slice(0, 1000);
const aprovou = (fd: FormData) => fd.get("decision") === "aprovado";

/** CISO ou comitê decide a queda da nota (approve_risk_review). */
export async function decidirQueda(riskId: string, requestId: string, fd: FormData) {
  conferir(riskId, requestId);
  const sim = aprovou(fd);
  return decidir(riskId, "approve_risk_review", { p_request: requestId, p_approve: sim, p_note: nota(fd) }, () => (sim ? "queda_aprovada" : "queda_recusada"));
}

/** Dono, CISO ou comitê assina ou recusa o encerramento (decide_risk_closure). */
export async function assinarEncerramento(riskId: string, requestId: string, level: string, fd: FormData) {
  conferir(riskId, requestId);
  if (!["owner", "ciso", "committee"].includes(level)) redirect(`/painel/riscos/${riskId}`);
  return decidir(riskId, "decide_risk_closure", { p_request: requestId, p_level: level, p_approve: aprovou(fd), p_note: nota(fd) || null }, (d) =>
    d === "encerrado" ? "risco_encerrado" : d === "recusado" ? "encerramento_recusado" : "encerramento_assinado",
  );
}

export async function cancelarEncerramento(riskId: string, requestId: string, fd: FormData) {
  conferir(riskId, requestId);
  return decidir(riskId, "cancel_risk_closure", { p_request: requestId, p_reason: nota(fd) }, () => "encerramento_cancelado");
}
