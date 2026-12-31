"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { redirectWithError } from "@/lib/flash";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (fd: FormData, key: string, max: number) => String(fd.get(key) ?? "").trim().slice(0, max);

/**
 * Aprovar ou recusar uma exceção, ou assinar uma decisão de Tier 1 ou crítico (099), pela tela Decisões (UX-8, página 4). Mesmo RPC da tela do perfil
 * de risco (approve_vendor_decision, 072): o banco confere papel (CISO/comitê; comitê para
 * fornecedor crítico), MFA, segregação de funções (quem decidiu não aprova), motivo de 10
 * caracteres e validade entre amanhã e 12 meses. Recusar também exige motivo.
 */
export async function decideException(decisionId: string, fd: FormData) {
  if (!UUID.test(decisionId)) redirect("/painel/decisoes");
  const back = `/painel/decisoes?aba=esperando&d=${decisionId}`;
  const choice = text(fd, "decisao", 10);
  if (choice !== "aprovar" && choice !== "recusar") return redirectWithError(back, "Escolha aprovar ou recusar.");
  const approve = choice === "aprovar";
  const validUntil = text(fd, "valid_until", 10);
  const { supabase } = await requireStaff();
  const { data: d } = await supabase.from("vendor_decisions").select("vendor_id, is_exception").eq("id", decisionId).maybeSingle();
  // 099: só a exceção tem validade própria; a assinatura simples vale até a reavaliação.
  if (approve && d?.is_exception && !/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) {
    return redirectWithError(back, "Informe até quando a exceção vale (no máximo 12 meses).");
  }
  const { error } = await supabase.rpc("approve_vendor_decision", {
    p_decision: decisionId,
    p_approve: approve,
    p_note: text(fd, "note", 1000),
    p_valid_until: approve && d?.is_exception ? validUntil : null,
  });
  if (error) return redirectWithError(back, friendlyDbError(error.message));
  revalidatePath("/painel/decisoes");
  if (d?.vendor_id) revalidatePath(`/painel/fornecedores/${d.vendor_id}/perfil-risco`);
  redirect(`/painel/decisoes?aba=${approve ? "vigentes" : "historico"}&ok=${d?.is_exception ? (approve ? "excecao_aprovada" : "excecao_recusada") : approve ? "decisao_assinada" : "decisao_recusada"}`);
}
