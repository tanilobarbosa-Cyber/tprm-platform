"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { redirectWithError } from "@/lib/flash";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Assinar ou recusar um aceite pela tela Aceites de risco (UX-17g8, página 28), para risco de
 * qualquer origem (o de privacidade não tem fornecedor). Mesma gravação da ficha do fornecedor:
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
  const { error } = await supabase.from("acceptance_approvals").insert({ acceptance_id: acceptanceId, level, decision, note: note || null });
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
