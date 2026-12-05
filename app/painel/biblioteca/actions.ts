"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";
import { SECTORS } from "@/lib/vendors/labels";

/** Admin only (the database enforces it too): change the company sector, with a reason that goes to the audit trail. */
export async function setOrgSector(fd: FormData) {
  const { supabase, role } = await requireStaff();
  const fail = (m: string): never => redirect(`/painel/biblioteca?erro=${encodeURIComponent(m)}#setor`);
  if (role !== "admin") fail("Somente admin altera o setor da empresa.");
  const sector = String(fd.get("sector") ?? "");
  const reason = String(fd.get("reason") ?? "").trim().slice(0, 500);
  if (!(sector in SECTORS)) fail("Escolha um setor válido.");
  if (reason.length < 10) fail("Informe o motivo da troca de setor (mínimo 10 caracteres).");

  const { data, error } = await supabase
    .from("org_settings")
    .update({ sector, change_reason: reason })
    .eq("id", true)
    .select("sector");
  if (error || !data?.length) {
    console.error("[org] sector", error?.message);
    fail(friendlyDbError(error?.message));
  }
  revalidatePath("/painel/biblioteca");
  revalidatePath("/painel/questionarios");
  redirect("/painel/biblioteca?ok=setor#setor");
}
