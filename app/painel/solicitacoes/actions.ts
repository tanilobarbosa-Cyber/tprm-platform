"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { redirectWithError } from "@/lib/flash";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";
import { SOLUTION_TYPES } from "@/lib/vendors/labels";
import { ACESSO, DEPENDENCIA, dadosPessoaisDoForm, daLista } from "@/lib/solicitacoes/lista";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PATH = "/painel/solicitacoes";
const NOVA = `${PATH}/nova`;

function text(fd: FormData, key: string, max = 200): string | null {
  const v = String(fd.get(key) ?? "").trim();
  return v ? v.slice(0, max) : null;
}

async function fail(message: string): Promise<never> {
  return redirectWithError(PATH, message);
}

/** Any active member can ask for a new vendor. requester_id and status are forced by the database. */
export async function createRequest(fd: FormData) {
  const { supabase } = await requireStaff();
  const area = String(fd.get("area_id") ?? "");
  const solution = String(fd.get("solution_type") ?? "");
  const date = text(fd, "expected_start", 10);
  // Erro no envio volta para o formulário (página 12); o rascunho da aba segue lá.
  if (!UUID.test(area)) return redirectWithError(NOVA, "Escolha a área que vai usar.");
  const { error } = await supabase.from("vendor_requests").insert({
    area_id: area,
    vendor_name: text(fd, "vendor_name"),
    service_description: text(fd, "service_description", 2000),
    business_need: text(fd, "business_need", 2000),
    solution_type: solution in SOLUTION_TYPES ? solution : null,
    // UX-17b: "Não sei" grava nulo (migração 088); a triagem trata como "Sim".
    handles_personal_data: dadosPessoaisDoForm(fd.get("dados_pessoais")),
    // 102: ponto de partida da classificação; "Não sei" grava nulo.
    access_need: daLista(fd.get("access_need"), ACESSO),
    business_crit: daLista(fd.get("business_crit"), DEPENDENCIA),
    risk_help: text(fd, "risk_help", 500),
    expected_start: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
  });
  if (error) {
    console.error("[requests] create", error.message);
    return redirectWithError(NOVA, friendlyDbError(error.message));
  }
  revalidatePath(PATH);
  redirect(`${PATH}?aba=minhas&ok=solicitacao`);
}

/**
 * Aviso de nome repetido para quem pede (item 52). O banco responde só sim ou não: quem não é da
 * equipe não vê a lista de fornecedores, então a tela também não mostra qual é.
 */
export async function nomeJaExiste(nome: string): Promise<boolean> {
  const { supabase } = await requireStaff();
  const { data } = await supabase.rpc("vendor_name_exists", { p_name: String(nome ?? "").slice(0, 200) });
  return data === true;
}

/** Staff: one audited step creates the vendor (status "em due diligence") with the inherited owner. */
export async function startAssessment(requestId: string) {
  if (!UUID.test(requestId)) redirect(PATH);
  const { supabase } = await requireStaff();
  const { data, error } = await supabase.rpc("start_vendor_assessment", { p_request: requestId });
  if (error || !data) {
    console.error("[requests] start", error?.message);
    return fail(friendlyDbError(error?.message));
  }
  revalidatePath(PATH);
  revalidatePath("/painel/fornecedores");
  redirect(`/painel/fornecedores/${data}?ok=avaliacao`);
}

export async function refuseRequest(requestId: string, fd: FormData) {
  if (!UUID.test(requestId)) redirect(PATH);
  const { supabase } = await requireStaff();
  const { data, error } = await supabase
    .from("vendor_requests")
    .update({ status: "recusada", decision_note: text(fd, "decision_note", 1000) })
    .eq("id", requestId)
    .select("id");
  if (error || !data?.length) {
    console.error("[requests] refuse", error?.message);
    return fail(error ? friendlyDbError(error.message) : "Você não tem permissão para esta ação.");
  }
  revalidatePath(PATH);
  redirect(`${PATH}?aba=recusadas&id=${requestId}&ok=recusada`);
}
