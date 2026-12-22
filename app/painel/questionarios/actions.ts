"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { redirectWithError } from "@/lib/flash";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";
import { SOLUTION_TYPES } from "@/lib/vendors/labels";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Freezes the current preview as a questionnaire. The database recomputes the controls; nothing from the browser is trusted. */
export async function createQuestionnaire(fd: FormData) {
  const { supabase } = await requireStaff();
  const frameworks = fd.getAll("framework_id").map(String).filter((v) => UUID.test(v)).slice(0, 20);
  const tier = Number(fd.get("tier"));
  const sol = String(fd.get("solution_type") ?? "");
  const vendor = String(fd.get("vendor_id") ?? "");
  const profile = String(fd.get("profile_id") ?? "");
  const name = String(fd.get("name") ?? "").trim().slice(0, 150);
  const back = String(fd.get("back") ?? "/painel/questionarios").startsWith("/painel/questionarios")
    ? String(fd.get("back"))
    : "/painel/questionarios";
  const fail = (m: string): Promise<never> => redirectWithError(back, m);
  if (name.length < 3) return fail("Dê um nome ao questionário (mínimo 3 caracteres).");
  if (!frameworks.length) return fail("Escolha pelo menos um framework.");

  const { data, error } = await supabase.rpc("create_questionnaire", {
    p_name: name,
    p_frameworks: frameworks,
    p_tier: [1, 2, 3].includes(tier) ? tier : null,
    p_solution: sol in SOLUTION_TYPES ? sol : null,
    p_vendor: UUID.test(vendor) ? vendor : null,
    p_profile: UUID.test(profile) ? profile : null,
  });
  if (error || !data) {
    console.error("[questionnaire] create", error?.message);
    return fail(friendlyDbError(error?.message));
  }
  revalidatePath("/painel/questionarios");
  redirect(`/painel/questionarios/${data}?ok=questionario`);
}
