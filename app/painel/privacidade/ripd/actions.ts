"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { redirectWithError } from "@/lib/flash";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";
import { RIPD_CRITERIA, canConcludeRipd, canFillRipd } from "@/lib/privacy/ripd";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PATH = "/painel/privacidade/ripd";
const ROPA = "/painel/privacidade/ropa";

async function fail(path: string, message: string, hash = ""): Promise<never> {
  return redirectWithError(`${path}${hash}`, message);
}

function readCriteria(fd: FormData) {
  const row: Record<string, boolean | string> = {};
  for (const k of RIPD_CRITERIA) row[k] = fd.get(k) === "on";
  row.justification = String(fd.get("justification") ?? "").trim().slice(0, 3000);
  return row;
}

/** New screening from the ROPA operation page. The database fills code and the operation snapshot. */
export async function createScreening(activityId: string, fd: FormData) {
  if (!UUID.test(activityId)) redirect(ROPA);
  const back = `${ROPA}/${activityId}`;
  const { supabase, role } = await requireStaff();
  if (!canFillRipd(role)) return fail(back, "Somente analista, Encarregado ou dono de risco da área preenche a triagem.", "#ripd");
  const { data, error } = await supabase
    .from("ripd_screenings")
    // code, activity_code, activity_name and area_id are overwritten by the trigger.
    .insert({ code: "novo", activity_id: activityId, activity_code: "-", activity_name: "-", area_id: activityId, ...readCriteria(fd) })
    .select("id")
    .single();
  if (error || !data) {
    console.error("[ripd] create", error?.message);
    const msg = error?.message?.includes("ripd_screenings_one_draft")
      ? "Já existe uma triagem em rascunho para esta operação: continue nela."
      : friendlyDbError(error?.message);
    return fail(back, msg, "#ripd");
  }
  revalidatePath(back);
  redirect(`${PATH}/${data.id}?ok=ripd_criada`);
}

export async function updateScreening(id: string, fd: FormData) {
  if (!UUID.test(id)) redirect(PATH);
  const back = `${PATH}/${id}`;
  const { supabase, role } = await requireStaff();
  if (!canFillRipd(role)) return fail(back, "Somente analista, Encarregado ou dono de risco da área edita a triagem.");
  const { data, error } = await supabase.from("ripd_screenings").update(readCriteria(fd)).eq("id", id).select("id");
  if (error) {
    console.error("[ripd] update", error.message);
    return fail(back, friendlyDbError(error.message));
  }
  // RLS hides the row (concluded, other area, wrong role): zero rows is a refusal, not a success.
  if (!data?.length) return fail(back, "Você não tem permissão para esta ação, ou a triagem já foi concluída.");
  revalidatePath(back);
  redirect(`${back}?ok=ripd_salva`);
}

/** Encarregado only (checked again by conclude_ripd_screening). High risk opens a risk in the register. */
export async function concludeScreening(id: string, fd: FormData) {
  if (!UUID.test(id)) redirect(PATH);
  const back = `${PATH}/${id}`;
  const { supabase, role } = await requireStaff();
  if (!canConcludeRipd(role)) return fail(back, "Só o Encarregado conclui a triagem.");
  const num = (k: string) => {
    const n = Number(fd.get(k));
    return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
  };
  const { data, error } = await supabase.rpc("conclude_ripd_screening", {
    p_id: id,
    p_opinion: String(fd.get("opinion") ?? "").trim().slice(0, 3000),
    p_likelihood: num("likelihood"),
    p_impact: num("impact"),
  });
  if (error) {
    console.error("[ripd] conclude", error.message);
    return fail(back, friendlyDbError(error.message));
  }
  revalidatePath(back);
  revalidatePath(PATH);
  revalidatePath("/painel/riscos");
  redirect(`${back}?ok=${data ? "ripd_concluida_risco" : "ripd_concluida"}`);
}
