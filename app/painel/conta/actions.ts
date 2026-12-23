"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { redirectWithError } from "@/lib/flash";
import { desligadosDoForm, GRUPOS_AVISO } from "@/lib/conta/avisos";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";

const PATH = "/painel/conta";

/** UX-15b: grupos marcados = e-mail ligado. O banco confere MFA, papel e os tipos (set_email_preferences, 084). */
export async function salvarAvisosEmail(fd: FormData) {
  const { supabase } = await requireStaff();
  const ids = new Set(GRUPOS_AVISO.map((g) => g.id));
  const ligados = fd.getAll("grupo").map(String).filter((g) => ids.has(g));
  const { error } = await supabase.rpc("set_email_preferences", { p_off: desligadosDoForm(ligados) });
  if (error) {
    console.error("[conta] avisos", error.message);
    return redirectWithError(`${PATH}?aba=avisos`, friendlyDbError(error.message));
  }
  revalidatePath(PATH);
  redirect(`${PATH}?aba=avisos&ok=avisos_email`);
}
