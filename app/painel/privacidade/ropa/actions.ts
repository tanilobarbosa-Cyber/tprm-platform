"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";
import { DATA_CATEGORIES, DATA_SUBJECTS, LEGAL_BASES, ROPA_STATUS, canEditRopa } from "@/lib/privacy/ropa";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PATH = "/painel/privacidade/ropa";

function fail(path: string, message: string): never {
  redirect(`${path}?erro=${encodeURIComponent(message)}`);
}

const text = (fd: FormData, key: string, max: number) => String(fd.get(key) ?? "").trim().slice(0, max);
const pick = <T extends Record<string, string>>(fd: FormData, key: string, allowed: T) =>
  fd.getAll(key).map(String).filter((v) => v in allowed);

/** Analyst or Encarregado only. The database repeats it (can_edit_ropa(), RLS of migration 036). */
async function requireEditor(back: string) {
  const ctx = await requireStaff();
  if (!canEditRopa(ctx.role)) fail(back, "Somente analista ou Encarregado edita o inventário (ROPA).");
  return ctx;
}

/** Reads the form; the database is the one that enforces the LGPD rules (guard of migration 036). */
function readForm(fd: FormData, back: string) {
  const legal_basis = text(fd, "legal_basis", 40);
  if (!(legal_basis in LEGAL_BASES)) fail(back, "Escolha a base legal.");
  const area_id = text(fd, "area_id", 36);
  if (!UUID.test(area_id)) fail(back, "Escolha a área responsável.");
  const international_transfer = fd.get("international_transfer") === "on";
  return {
    name: text(fd, "name", 200),
    purpose: text(fd, "purpose", 2000),
    legal_basis,
    area_id,
    data_subjects: pick(fd, "data_subjects", DATA_SUBJECTS),
    data_categories: pick(fd, "data_categories", DATA_CATEGORIES),
    retention: text(fd, "retention", 500),
    international_transfer,
    transfer_countries: international_transfer ? text(fd, "transfer_countries", 300) || null : null,
    security_measures: text(fd, "security_measures", 2000) || null,
  };
}

export async function createActivity(fd: FormData) {
  const back = `${PATH}/nova`;
  const { supabase } = await requireEditor(back);
  // code, created_by and the sensitive/children flags come from the database trigger.
  const { data, error } = await supabase
    .from("processing_activities")
    .insert({ code: "novo", ...readForm(fd, back) })
    .select("id")
    .single();
  if (error || !data) {
    console.error("[ropa] create", error?.message);
    fail(back, friendlyDbError(error?.message));
  }
  revalidatePath(PATH);
  redirect(`${PATH}/${data.id}?ok=ropa_criada`);
}

export async function updateActivity(id: string, fd: FormData) {
  if (!UUID.test(id)) redirect(PATH);
  const back = `${PATH}/${id}`;
  const { supabase } = await requireEditor(back);
  const status = text(fd, "status", 20);
  if (!(status in ROPA_STATUS)) fail(back, "Status inválido.");
  const { data, error } = await supabase
    .from("processing_activities")
    .update({ ...readForm(fd, back), status, reviewed_at: new Date().toISOString().slice(0, 10) })
    .eq("id", id)
    .select("id");
  if (error) {
    console.error("[ropa] update", error.message);
    fail(back, friendlyDbError(error.message));
  }
  // RLS hides the row instead of raising: zero rows means "not allowed", never a silent success.
  if (!data?.length) fail(back, "Você não tem permissão para esta ação.");
  revalidatePath(back);
  revalidatePath(PATH);
  redirect(`${back}?ok=ropa_salva`);
}

export async function linkVendor(id: string, fd: FormData) {
  if (!UUID.test(id)) redirect(PATH);
  const back = `${PATH}/${id}`;
  const { supabase } = await requireEditor(back);
  const vendor_id = text(fd, "vendor_id", 36);
  if (!UUID.test(vendor_id)) fail(back, "Escolha o fornecedor.");
  const { error } = await supabase
    .from("processing_activity_vendors")
    .insert({ activity_id: id, vendor_id, shared_data: text(fd, "shared_data", 500) || null });
  if (error) {
    console.error("[ropa] link", error.message);
    fail(back, error.message.includes("duplicate key") ? "Este fornecedor já está na operação." : friendlyDbError(error.message));
  }
  revalidatePath(back);
  redirect(`${back}?ok=ropa_fornecedor`);
}

export async function unlinkVendor(id: string, vendorId: string) {
  if (!UUID.test(id) || !UUID.test(vendorId)) redirect(PATH);
  const back = `${PATH}/${id}`;
  const { supabase } = await requireEditor(back);
  const { data, error } = await supabase
    .from("processing_activity_vendors")
    .delete()
    .eq("activity_id", id)
    .eq("vendor_id", vendorId)
    .select("id");
  if (error) {
    console.error("[ropa] unlink", error.message);
    fail(back, friendlyDbError(error.message));
  }
  if (!data?.length) fail(back, "Você não tem permissão para esta ação.");
  revalidatePath(back);
  redirect(`${back}?ok=ropa_fornecedor_removido`);
}
