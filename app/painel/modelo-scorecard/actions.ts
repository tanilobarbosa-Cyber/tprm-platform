"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { redirectWithError } from "@/lib/flash";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";
import { changesFromForm, type ModelConfig } from "@/lib/vendors/model-proposal";

// D1 2.4 (migração 067): o CISO propõe uma versão nova do modelo e o comitê aprova ou recusa.
// O banco confere papel, MFA, segregação de funções e as regras do modelo; aqui só montamos o pedido.
// Tudo vai para a trilha de auditoria pelos gatilhos das tabelas.
const BACK = "/painel/modelo-scorecard";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function go(kind: "erro" | "ok", msg: string): Promise<never> {
  if (kind === "erro") return redirectWithError(`${BACK}#proposta`, msg);
  redirect(`${BACK}?ok=${encodeURIComponent(msg)}#proposta`);
}

export async function proposeModel(fd: FormData) {
  const { supabase } = await requireStaff();
  const { data: vig } = await supabase.from("scorecard_models").select("config").eq("status", "vigente").maybeSingle();
  if (!vig?.config) return go("erro", "Não há versão vigente do modelo registrada.");
  const changes = changesFromForm(vig.config as ModelConfig, (n) => (fd.get(n) as string | null) ?? null);
  if (Object.keys(changes).length === 0) return go("erro", "Nada mudou em relação à versão vigente.");
  const { error } = await supabase.rpc("propose_scorecard_model", {
    p_changes: changes,
    p_reason: String(fd.get("reason") ?? "").trim().slice(0, 1000),
  });
  if (error) {
    console.error("[modelo] propor", error.message);
    return go("erro", friendlyDbError(error.message));
  }
  revalidatePath(BACK);
  return go("ok", "modelo_proposto");
}

export async function decideModel(id: string, approve: boolean, fd: FormData) {
  if (!UUID.test(id)) redirect(BACK);
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("decide_scorecard_model", {
    p_id: id,
    p_approve: approve,
    p_note: String(fd.get("note") ?? "").trim().slice(0, 1000),
  });
  if (error) {
    console.error("[modelo] decidir", error.message);
    return go("erro", friendlyDbError(error.message));
  }
  revalidatePath(BACK);
  return go("ok", approve ? "modelo_aprovado" : "modelo_recusado");
}

export async function cancelModelProposal(id: string, fd: FormData) {
  if (!UUID.test(id)) redirect(BACK);
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("cancel_scorecard_model_proposal", {
    p_id: id,
    p_note: String(fd.get("note") ?? "").trim().slice(0, 1000),
  });
  if (error) {
    console.error("[modelo] cancelar", error.message);
    return go("erro", friendlyDbError(error.message));
  }
  revalidatePath(BACK);
  return go("ok", "modelo_cancelado");
}

// D1 2.7 (migração 071): o comitê registra a revisão periódica do modelo vigente, sem mudança.
export async function reviewModel(fd: FormData) {
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("review_scorecard_model", {
    p_note: String(fd.get("note") ?? "").trim().slice(0, 1000),
  });
  if (error) {
    console.error("[modelo] revisar", error.message);
    return go("erro", friendlyDbError(error.message));
  }
  revalidatePath(BACK);
  return go("ok", "modelo_revisado");
}
