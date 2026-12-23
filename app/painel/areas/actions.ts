"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { redirectWithError } from "@/lib/flash";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PATH = "/painel/areas";

async function fail(message: string): Promise<never> {
  return redirectWithError(PATH, message);
}

function uuidOrNull(fd: FormData, key: string): string | null {
  const v = String(fd.get(key) ?? "");
  return UUID.test(v) ? v : null;
}

/** Every action here is admin only; the database checks it again (RLS / is_admin()). */
async function requireAdmin() {
  const ctx = await requireStaff();
  if (ctx.role !== "admin") return fail("Somente admin pode alterar áreas e pessoas.");
  return ctx;
}

export async function createArea(fd: FormData) {
  const { supabase } = await requireAdmin();
  const name = String(fd.get("name") ?? "").trim().slice(0, 100);
  if (name.length < 2) return fail("Informe o nome da área.");
  const { error } = await supabase.from("business_areas").insert({ name, manager_id: uuidOrNull(fd, "manager_id") });
  if (error) {
    console.error("[areas] create", error.message);
    return fail(friendlyDbError(error.message));
  }
  revalidatePath(PATH);
  redirect(`${PATH}?aba=areas&ok=area`);
}

export async function setAreaManager(areaId: string, fd: FormData) {
  if (!UUID.test(areaId)) redirect(PATH);
  const { supabase } = await requireAdmin();
  // 042: the manager grants visibility over the area, so the change goes through a function
  // (admin only, reason required); the reason is kept on the area and in the audit trail.
  const reason = String(fd.get("reason") ?? "").trim().slice(0, 500);
  const { error } = await supabase.rpc("set_area_manager", {
    p_area: areaId,
    p_manager: uuidOrNull(fd, "manager_id"),
    p_reason: reason,
  });
  if (error) {
    console.error("[areas] manager", error.message);
    return fail(friendlyDbError(error.message));
  }
  revalidatePath(PATH);
  redirect(`${PATH}?aba=areas&ok=gestor`);
}

export async function setMemberArea(userId: string, fd: FormData) {
  if (!UUID.test(userId)) redirect(PATH);
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc("set_member_area", { p_user: userId, p_area: uuidOrNull(fd, "area_id") });
  if (error) {
    console.error("[areas] member", error.message);
    return fail(friendlyDbError(error.message));
  }
  revalidatePath(PATH);
  redirect(`${PATH}?aba=pessoas&ok=pessoa`);
}

/** Offboarding: the database moves vendors and open risks to the area manager and flags them. */
export async function deactivateMember(userId: string, fd: FormData) {
  if (!UUID.test(userId)) redirect(PATH);
  if (fd.get("confirm") !== "on") return fail("Marque a confirmação para desativar.");
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc("deactivate_member", { p_user: userId });
  if (error) {
    console.error("[areas] deactivate", error.message);
    return fail(friendlyDbError(error.message));
  }
  revalidatePath(PATH);
  revalidatePath("/painel/fornecedores");
  redirect(`${PATH}?aba=pessoas&ok=desativada`);
}

/**
 * UX-15c (migração 085): libera um app autenticador novo para quem perdeu o celular e não tem reserva.
 * O banco confere de novo: só admin com MFA, nunca para si mesmo, motivo de 10 caracteres ou mais.
 */
export async function resetMemberMfa(userId: string, fd: FormData) {
  if (!UUID.test(userId)) redirect(PATH);
  if (fd.get("confirm") !== "on") return fail("Marque que confirmou quem é a pessoa.");
  const { supabase } = await requireAdmin();
  const reason = String(fd.get("reason") ?? "").trim().slice(0, 500);
  const { error } = await supabase.rpc("reset_member_mfa", { p_user: userId, p_reason: reason });
  if (error) {
    console.error("[areas] reset mfa", error.message);
    return fail(friendlyDbError(error.message));
  }
  revalidatePath(PATH);
  redirect(`${PATH}?aba=pessoas&ok=app_liberado`);
}
