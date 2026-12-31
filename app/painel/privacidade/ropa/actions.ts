"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { redirectWithError } from "@/lib/flash";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";
import { DATA_CATEGORIES, DATA_DESTINATIONS, DATA_SUBJECTS, LEGAL_BASES, ROPA_STATUS, canEditRopa } from "@/lib/privacy/ropa";
import type { RopaFormState, RopaValues } from "@/lib/privacy/ropa";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PATH = "/painel/privacidade/ropa";

async function fail(path: string, message: string): Promise<never> {
  return redirectWithError(path, message);
}

const text = (fd: FormData, key: string, max: number) => String(fd.get(key) ?? "").trim().slice(0, max);
const pick = <T extends Record<string, string>>(fd: FormData, key: string, allowed: T) =>
  fd.getAll(key).map(String).filter((v) => v in allowed);

/** Analyst or Encarregado only. The database repeats it (can_edit_ropa(), RLS of migration 036). */
async function requireEditor(back: string) {
  const ctx = await requireStaff();
  if (!canEditRopa(ctx.role)) return fail(back, "Somente analista ou Encarregado edita o inventário (ROPA).");
  return ctx;
}

/** Reads the form as typed, so it can go back to the screen when the database refuses. */
function readForm(fd: FormData): RopaValues {
  // 105 (R18): sem resposta (undefined) é diferente de "não sei ainda" (nulo no banco).
  const resposta = text(fd, "international_transfer", 10);
  const international_transfer = resposta === "sim" ? true : resposta === "nao" ? false : resposta === "nao_sei" ? null : undefined;
  const paises = [...fd.getAll("transfer_country_codes"), fd.get("transfer_country_pick") ?? ""].map(String).filter((c) => /^[A-Z]{2}$/.test(c));
  return {
    name: text(fd, "name", 200),
    purpose: text(fd, "purpose", 2000),
    legal_basis: text(fd, "legal_basis", 40),
    area_id: text(fd, "area_id", 36),
    data_subjects: pick(fd, "data_subjects", DATA_SUBJECTS),
    data_categories: pick(fd, "data_categories", DATA_CATEGORIES),
    retention: text(fd, "retention", 500),
    international_transfer,
    transfer_country_codes: [...new Set(paises)].slice(0, 60),
    transfer_mechanism: text(fd, "transfer_mechanism", 40) || null,
    transfer_countries: text(fd, "transfer_countries", 300) || null,
    security_measures: text(fd, "security_measures", 2000) || null,
    // 074: the database keeps only the one that matches the legal basis
    lia_ref: text(fd, "lia_ref", 200) || null,
    consent_evidence: text(fd, "consent_evidence", 500) || null,
    status: text(fd, "status", 20),
    review_note: text(fd, "review_note", 1000) || null,
    vendor_ids: fd.getAll("vendor_ids").map(String).filter((x) => UUID.test(x)).slice(0, 50),
  };
}

/** Checks the app can do before the database; the LGPD rules stay in the database guard (migration 036). */
function precheck(v: RopaValues): string | null {
  if (!(v.legal_basis in LEGAL_BASES)) return "Escolha a base legal.";
  if (!UUID.test(v.area_id)) return "Escolha a área responsável.";
  // Encerrar tem ação própria (closeActivity), com motivo e destino dos dados.
  if (!(v.status in ROPA_STATUS) || v.status === "encerrada") return "Diga se o uso dos dados já começou.";
  if (v.international_transfer === undefined) return "Diga se os dados saem do Brasil. Se ninguém souber, escolha \"Não sei ainda\".";
  return null;
}

function toRow(v: RopaValues) {
  // O gatilho apaga país e mecanismo quando a resposta não é "sim".
  const { review_note: _note, vendor_ids: _vendors, ...row } = v;
  return row;
}

/**
 * Create and update answer the form with { error, values } instead of redirecting on failure,
 * so nothing typed is lost (useActionState in RopaForm). Success still redirects.
 */
export async function createActivity(_prev: RopaFormState, fd: FormData): Promise<RopaFormState> {
  const { supabase, role } = await requireStaff();
  const values = readForm(fd);
  if (!canEditRopa(role)) return { error: "Somente analista ou Encarregado edita o inventário (ROPA).", values };
  const pre = precheck(values);
  if (pre) return { error: pre, values };
  // code, created_by and the sensitive/children flags come from the database trigger.
  const { data, error } = await supabase
    .from("processing_activities")
    .insert({ code: "novo", ...toRow(values) })
    .select("id")
    .single();
  if (error || !data) {
    console.error("[ropa] create", error?.message);
    return { error: friendlyDbError(error?.message), values };
  }
  // UX-17g3: fornecedores marcados na etapa 4. Mesma tabela e RLS do "Ligar fornecedor" da ficha
  // (can_edit_ropa); se algum falhar, a operação já existe e a ficha diz o que faltou.
  if (values.vendor_ids?.length) {
    const { error: e2 } = await supabase
      .from("processing_activity_vendors")
      .insert(values.vendor_ids.map((vendor_id) => ({ activity_id: data.id, vendor_id })));
    if (e2) {
      console.error("[ropa] create link", e2.message);
      revalidatePath(PATH);
      return fail(`${PATH}/${data.id}`, "Operação registrada, mas os fornecedores não foram ligados. Ligue pela ficha.");
    }
  }
  revalidatePath(PATH);
  redirect(`${PATH}/${data.id}?ok=ropa_criada`);
}

export async function updateActivity(id: string, _prev: RopaFormState, fd: FormData): Promise<RopaFormState> {
  if (!UUID.test(id)) redirect(PATH);
  const back = `${PATH}/${id}`;
  const { supabase, role } = await requireStaff();
  const values = readForm(fd);
  if (!canEditRopa(role)) return { error: "Somente analista ou Encarregado edita o inventário (ROPA).", values };
  const pre = precheck(values);
  if (pre) return { error: pre, values };
  // 105: a data e o autor da revisão vêm do banco (dia de São Paulo), e só quando há o que foi conferido.
  const { data, error } = await supabase
    .from("processing_activities")
    .update({ ...toRow(values), ...(values.review_note ? { review_note: values.review_note } : {}) })
    .eq("id", id)
    .select("id");
  if (error) {
    console.error("[ropa] update", error.message);
    return { error: friendlyDbError(error.message), values };
  }
  // RLS hides the row instead of raising: zero rows means "not allowed", never a silent success.
  if (!data?.length) return { error: "Você não tem permissão para esta ação.", values };
  revalidatePath(back);
  revalidatePath(PATH);
  redirect(`${back}?ok=${values.review_note ? "ropa_revisada" : "ropa_salva"}`);
}

/** 105 (R19): encerra com motivo e destino dos dados. O banco confere e guarda quantos riscos ficaram abertos. */
export async function closeActivity(id: string, fd: FormData) {
  if (!UUID.test(id)) redirect(PATH);
  const back = `${PATH}/${id}`;
  const { supabase } = await requireEditor(back);
  const data_destination = text(fd, "data_destination", 20);
  if (!(data_destination in DATA_DESTINATIONS)) return fail(back, "Escolha o destino dos dados.");
  const { data, error } = await supabase
    .from("processing_activities")
    .update({
      status: "encerrada",
      close_reason: text(fd, "close_reason", 1000),
      data_destination,
      destination_note: text(fd, "destination_note", 500) || null,
    })
    .eq("id", id)
    .neq("status", "encerrada")
    .select("id");
  if (error) {
    console.error("[ropa] close", error.message);
    return fail(back, friendlyDbError(error.message));
  }
  if (!data?.length) return fail(back, "A operação já está encerrada, ou você não tem permissão para esta ação.");
  revalidatePath(back);
  revalidatePath(PATH);
  redirect(`${back}?ok=ropa_encerrada`);
}

/** Reabre uma operação encerrada. O encerramento sai da ficha e continua na trilha. */
export async function reopenActivity(id: string) {
  if (!UUID.test(id)) redirect(PATH);
  const back = `${PATH}/${id}`;
  const { supabase } = await requireEditor(back);
  const { data, error } = await supabase.from("processing_activities").update({ status: "ativa" }).eq("id", id).eq("status", "encerrada").select("id");
  if (error) {
    console.error("[ropa] reopen", error.message);
    return fail(back, friendlyDbError(error.message));
  }
  if (!data?.length) return fail(back, "A operação não está encerrada, ou você não tem permissão para esta ação.");
  revalidatePath(back);
  revalidatePath(PATH);
  redirect(`${back}?ok=ropa_reaberta`);
}

export async function linkVendor(id: string, fd: FormData) {
  if (!UUID.test(id)) redirect(PATH);
  const back = `${PATH}/${id}`;
  const { supabase } = await requireEditor(back);
  const vendor_id = text(fd, "vendor_id", 36);
  if (!UUID.test(vendor_id)) return fail(back, "Escolha o fornecedor.");
  const { error } = await supabase
    .from("processing_activity_vendors")
    .insert({ activity_id: id, vendor_id, shared_data: text(fd, "shared_data", 500) || null });
  if (error) {
    console.error("[ropa] link", error.message);
    return fail(back, error.message.includes("duplicate key") ? "Este fornecedor já está na operação." : friendlyDbError(error.message));
  }
  revalidatePath(back);
  redirect(`${back}?ok=ropa_fornecedor`);
}

/** Ends the vendor's participation with a reason (migration 037: no DELETE; the trail keeps who, when and why). */
export async function endVendorLink(id: string, vendorId: string, fd: FormData) {
  if (!UUID.test(id) || !UUID.test(vendorId)) redirect(PATH);
  const back = `${PATH}/${id}`;
  const { supabase } = await requireEditor(back);
  const reason = text(fd, "end_reason", 500);
  if (reason.length < 10) return fail(back, "Informe o motivo para retirar o fornecedor (mínimo 10 caracteres).");
  const { data, error } = await supabase
    .from("processing_activity_vendors")
    .update({ ended_at: new Date().toISOString(), end_reason: reason })
    .eq("activity_id", id)
    .eq("vendor_id", vendorId)
    .is("ended_at", null)
    .select("id");
  if (error) {
    console.error("[ropa] end link", error.message);
    return fail(back, friendlyDbError(error.message));
  }
  if (!data?.length) return fail(back, "Você não tem permissão para esta ação.");
  revalidatePath(back);
  redirect(`${back}?ok=ropa_fornecedor_removido`);
}
