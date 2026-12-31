"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { redirectWithError } from "@/lib/flash";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const campo = (fd: FormData, nome: string, max: number) => String(fd.get(nome) ?? "").trim().slice(0, max) || null;

/**
 * Assinar ou recusar um aceite pela tela Aceites de risco (UX-17g8, página 28), para risco de
 * qualquer origem (o de privacidade não tem fornecedor). É o único lugar que assina (103, item 70):
 * o gatilho acceptance_approvals_guard checa papel, dono do risco, segregação de funções e motivo
 * de no mínimo 10 caracteres para recusar; a assinatura é imutável e vai para a trilha.
 */
export async function assinarAceite(acceptanceId: string, level: string, fd: FormData) {
  if (!UUID.test(acceptanceId) || !["owner", "ciso", "committee"].includes(level)) redirect("/painel/riscos/aceites");
  const volta = `/painel/riscos/aceites?id=${acceptanceId}`;
  const { supabase } = await requireStaff();
  const decision = fd.get("decision") === "aprovado" ? "aprovado" : "rejeitado";
  const note = String(fd.get("note") ?? "").trim().slice(0, 1000);
  if (decision === "rejeitado" && note.length < 10) {
    return redirectWithError(volta, "Para recusar, escreva o motivo (mínimo 10 caracteres).");
  }
  const { data: acc } = await supabase.from("risk_acceptances").select("risk_id, vendor_risks(vendor_id)").eq("id", acceptanceId).maybeSingle();
  const { error } = await supabase.from("acceptance_approvals").insert({
    acceptance_id: acceptanceId,
    level,
    decision,
    note: note || null,
    // 103: participantes e ata só valem no nível do comitê (R11); a condição só vale em quem aprova (R15).
    participants: campo(fd, "participants", 500),
    minutes_ref: campo(fd, "minutes_ref", 100),
    condition: campo(fd, "condition", 180),
    condition_due: campo(fd, "condition_due", 10),
  });
  if (error) {
    console.error("[aceites] assinar", error.message);
    return redirectWithError(volta, friendlyDbError(error.message));
  }
  revalidatePath("/painel/riscos/aceites");
  revalidatePath("/painel/riscos");
  if (acc?.risk_id) revalidatePath(`/painel/riscos/${acc.risk_id}`);
  const vendorId = (acc?.vendor_risks as unknown as { vendor_id: string | null } | null)?.vendor_id;
  if (vendorId) revalidatePath(`/painel/fornecedores/${vendorId}`);
  redirect(`${volta}&ok=decisao`);
}

/** 103 (R10): parecer escrito do CISO antes do comitê. Papel, MFA, segregação e prazo: give_acceptance_opinion. */
export async function darParecer(acceptanceId: string, fd: FormData) {
  if (!UUID.test(acceptanceId)) redirect("/painel/riscos/aceites");
  const volta = `/painel/riscos/aceites?id=${acceptanceId}`;
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("give_acceptance_opinion", {
    p_acceptance: acceptanceId,
    p_stance: campo(fd, "stance", 20),
    p_opinion: campo(fd, "opinion", 2000),
    p_condition: campo(fd, "condition", 180),
    p_condition_due: campo(fd, "condition_due", 10),
  });
  if (error) {
    console.error("[aceites] parecer", error.message);
    return redirectWithError(volta, friendlyDbError(error.message));
  }
  revalidatePath("/painel/riscos/aceites");
  revalidatePath("/painel");
  redirect(`${volta}&ok=parecer_ciso`);
}
