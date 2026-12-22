"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { redirectWithError } from "@/lib/flash";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";

const PATH = "/painel/visitantes";
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

async function fail(message: string): Promise<never> {
  return redirectWithError(PATH, message);
}

/** Admin only here; the database checks it again (invite_visitor / extend_visitor, migration 027). */
async function requireAdmin() {
  const ctx = await requireStaff();
  if (ctx.role !== "admin") return fail("Somente admin convida visitante.");
  return ctx;
}

async function days(fd: FormData, min: number): Promise<number> {
  const n = Number(fd.get("days"));
  if (!Number.isInteger(n) || n < min || n > 30) return fail(`Acesso de visitante: de ${min} a 30 dias.`);
  return n;
}

export async function inviteVisitor(fd: FormData) {
  const { supabase } = await requireAdmin();
  const n = await days(fd, 1);
  const email = String(fd.get("email") ?? "").trim().toLowerCase().slice(0, 200);
  const name = String(fd.get("name") ?? "").trim().slice(0, 60);
  if (!EMAIL.test(email)) return fail("Informe um e-mail válido.");
  if (name.length < 2) return fail("Informe o nome que vai aparecer na demo.");
  const { error } = await supabase.rpc("invite_visitor", { p_email: email, p_name: name, p_days: n });
  if (error) {
    console.error("[visitantes] invite", error.message);
    return fail(friendlyDbError(error.message));
  }
  revalidatePath(PATH);
  // Only the number of days goes in the URL (no e-mail or name), for the copy button.
  redirect(`${PATH}?ok=convite&dias=${n}`);
}

/** Renew (1-30 days) or end now (0). The change goes to the audit trail (profiles trigger). */
export async function setVisitorAccess(email: string, fd: FormData) {
  const { supabase } = await requireAdmin();
  if (!EMAIL.test(email)) redirect(PATH);
  const end = fd.get("end") === "on";
  const { error } = await supabase.rpc("extend_visitor", { p_email: email, p_days: end ? 0 : await days(fd, 1) });
  if (error) {
    console.error("[visitantes] access", error.message);
    return fail(friendlyDbError(error.message));
  }
  revalidatePath(PATH);
  redirect(`${PATH}?ok=${end ? "visitante_encerrado" : "visitante_renovado"}`);
}
