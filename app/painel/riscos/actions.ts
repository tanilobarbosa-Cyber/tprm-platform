"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { redirectWithError } from "@/lib/flash";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";
import { ACTIVE_RISK_CATEGORIES } from "@/lib/vendors/labels";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE = "/painel/riscos/apetite";

async function fail(message: string): Promise<never> {
  return redirectWithError(PAGE, message);
}

/** Only the CISO proposes; the database checks the role, MFA and that no proposal is pending. */
export async function proposeAppetite(fd: FormData) {
  const category = String(fd.get("category") ?? "");
  if (!(category in ACTIVE_RISK_CATEGORIES)) return fail("Escolha a categoria.");
  const max = Number(fd.get("max_residual"));
  if (!Number.isInteger(max) || max < 1 || max > 25) return fail("O apetite é um residual de 1 a 25.");
  const statement = String(fd.get("statement") ?? "").trim().slice(0, 1000);
  const rationale = String(fd.get("rationale") ?? "").trim().slice(0, 1000);
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("propose_risk_appetite", { p_category: category, p_max: max, p_statement: statement, p_rationale: rationale });
  if (error) {
    console.error("[appetite] propose", error.message);
    return fail(friendlyDbError(error.message));
  }
  revalidatePath(PAGE);
  redirect(`${PAGE}?ok=apetite_proposto`);
}

/** Committee only, never the proposer (checked in the database). */
export async function decideAppetite(id: string, fd: FormData) {
  if (!UUID.test(id)) redirect(PAGE);
  const approve = fd.get("decision") === "aprovar";
  const note = String(fd.get("note") ?? "").trim().slice(0, 1000);
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("decide_risk_appetite", { p_id: id, p_approve: approve, p_note: note });
  if (error) {
    console.error("[appetite] decide", error.message);
    return fail(friendlyDbError(error.message));
  }
  revalidatePath(PAGE);
  revalidatePath("/painel/riscos");
  redirect(`${PAGE}?ok=apetite_decidido`);
}
