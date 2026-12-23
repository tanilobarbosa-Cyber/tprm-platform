"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { redirectWithError } from "@/lib/flash";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";
import { STATUS } from "@/lib/vendors/labels";
import { filtrosCanonicos, idsDoLote, LOTE_MAX } from "@/lib/vendors/visoes";

// UX-16b (item 40, página 13): visões salvas e ações para vários fornecedores de uma vez.
// Cada item do lote passa pelas mesmas regras do banco que a ação de um fornecedor só
// (RLS, gatilhos, trilha). Nada é feito "por cima" das regras: o lote só repete a ação.

const LISTA = "/painel/fornecedores";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const STATUS_KEYS = Object.keys(STATUS);

function volta(query: string) {
  return query ? `${LISTA}?${query}` : LISTA;
}

function ok(query: string, chave: string, extra: Record<string, string | number> = {}): never {
  const p = new URLSearchParams(query);
  p.set("ok", chave);
  for (const [k, v] of Object.entries(extra)) p.set(k, String(v));
  redirect(`${LISTA}?${p.toString()}`);
}

/** Filtros da tela que a pessoa estava vendo, vindos do formulário (campo oculto "filtros"). */
function filtrosDoForm(fd: FormData): string {
  const sp = Object.fromEntries(new URLSearchParams(String(fd.get("filtros") ?? "")));
  return filtrosCanonicos(sp, STATUS_KEYS);
}

export async function salvarVisao(fd: FormData) {
  const query = filtrosDoForm(fd);
  const nome = String(fd.get("nome") ?? "").trim().slice(0, 40);
  if (!nome) return redirectWithError(volta(query), "Dê um nome para a visão.");
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("save_view", { p_page: "fornecedores", p_name: nome, p_query: query });
  if (error) {
    console.error("[visoes] salvar", error.message);
    return redirectWithError(volta(query), friendlyDbError(error.message));
  }
  revalidatePath(LISTA);
  ok(query, "visao_salva");
}

export async function apagarVisao(id: string) {
  if (!UUID.test(id)) redirect(LISTA);
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("delete_view", { p_id: id });
  if (error) {
    console.error("[visoes] apagar", error.message);
    return redirectWithError(LISTA, friendlyDbError(error.message));
  }
  revalidatePath(LISTA);
  ok("", "visao_apagada");
}

function loteOuErro(fd: FormData, query: string): string[] | Promise<never> {
  const ids = idsDoLote(fd.getAll("ids"));
  if (!ids.length) return redirectWithError(volta(query), "Marque pelo menos um fornecedor na lista.");
  if (ids.length > LOTE_MAX) return redirectWithError(volta(query), `Marque no máximo ${LOTE_MAX} fornecedores por vez.`);
  return ids;
}

/** Trocar o dono de negócio de vários fornecedores, com um motivo só (vai para a trilha de cada um). */
export async function trocarDonoEmLote(fd: FormData) {
  const query = filtrosDoForm(fd);
  const ids = await loteOuErro(fd, query);
  const dono = String(fd.get("business_owner_id") ?? "");
  const motivo = String(fd.get("reason") ?? "").trim().slice(0, 500);
  if (!UUID.test(dono)) return redirectWithError(volta(query), "Escolha o novo dono de negócio.");
  if (motivo.length < 10) return redirectWithError(volta(query), "Escreva o motivo da troca (mínimo 10 caracteres).");
  const { supabase, role } = await requireStaff();
  if (role !== "admin" && role !== "analyst") return redirectWithError(volta(query), "Só analista ou administrador troca o dono.");

  let feitos = 0;
  const falhas: string[] = [];
  for (const id of ids) {
    const { data, error } = await supabase
      .from("vendors")
      .update({ business_owner_id: dono, owner_change_reason: motivo })
      .eq("id", id)
      .select("id");
    if (error || !data?.length) {
      if (error) console.error("[lote] dono", error.message);
      falhas.push(id);
    } else feitos += 1;
  }
  revalidatePath(LISTA);
  if (!feitos) return redirectWithError(volta(query), "Nenhum dono foi trocado. Confira se o novo dono está ativo e tente de novo.");
  ok(query, "lote_dono", { feitos, falhas: falhas.length });
}

/**
 * Enviar o mesmo questionário a vários fornecedores. Para cada um: cria a avaliação com o
 * contato ativo do portal e envia (send_assessment). Quem não tem contato ativo fica de fora
 * e aparece na mensagem. O link de cada um não é mostrado: o contato entra pelo portal com
 * o código no e-mail e vê o questionário lá.
 */
export async function enviarQuestionarioEmLote(fd: FormData) {
  const query = filtrosDoForm(fd);
  const ids = await loteOuErro(fd, query);
  const questionario = String(fd.get("questionnaire_id") ?? "");
  const prazo = String(fd.get("due_date") ?? "");
  if (!UUID.test(questionario)) return redirectWithError(volta(query), "Escolha o questionário.");
  if (!DATE.test(prazo)) return redirectWithError(volta(query), "Informe o prazo de resposta.");
  const { supabase, role } = await requireStaff();
  if (role !== "admin" && role !== "analyst") return redirectWithError(volta(query), "Só analista ou administrador envia questionário.");

  const { data: q } = await supabase.from("questionnaires").select("id, vendor_id").eq("id", questionario).maybeSingle();
  if (!q) return redirectWithError(volta(query), "Questionário não encontrado.");
  if (q.vendor_id) return redirectWithError(volta(query), "Este questionário é de um fornecedor só. Escolha um modelo geral.");

  const { data: contatos } = await supabase
    .from("vendor_contacts")
    .select("vendor_id, name, email, created_at")
    .in("vendor_id", ids)
    .eq("active", true)
    .order("created_at");
  const contatoDe = new Map<string, { name: string; email: string }>();
  for (const c of (contatos ?? []) as { vendor_id: string; name: string; email: string }[]) {
    if (!contatoDe.has(c.vendor_id)) contatoDe.set(c.vendor_id, { name: c.name, email: c.email });
  }

  let enviados = 0;
  let semContato = 0;
  let recusados = 0;
  for (const id of ids) {
    const c = contatoDe.get(id);
    if (!c) {
      semContato += 1;
      continue;
    }
    const { data: a, error } = await supabase
      .from("assessments")
      .insert({ questionnaire_id: questionario, vendor_id: id, contact_name: c.name, contact_email: c.email.toLowerCase(), due_date: prazo })
      .select("id")
      .single();
    if (error || !a) {
      console.error("[lote] avaliação", error?.message);
      recusados += 1;
      continue;
    }
    const { error: e2 } = await supabase.rpc("send_assessment", { p_assessment: a.id });
    if (e2) {
      // A avaliação fica como rascunho na lista de Avaliações, para enviar depois.
      console.error("[lote] envio", e2.message);
      recusados += 1;
      continue;
    }
    enviados += 1;
  }
  revalidatePath(LISTA);
  revalidatePath("/painel/avaliacoes");
  if (!enviados) {
    return redirectWithError(
      volta(query),
      semContato === ids.length
        ? "Nenhum questionário saiu: nenhum dos fornecedores marcados tem contato ativo no portal."
        : "Nenhum questionário saiu. Confira o prazo (mínimo pelo SLA) e se o questionário serve para esses fornecedores.",
    );
  }
  ok(query, "lote_questionario", { feitos: enviados, sem_contato: semContato, falhas: recusados });
}
