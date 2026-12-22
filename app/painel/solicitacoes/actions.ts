"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { redirectWithError } from "@/lib/flash";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";
import { SOLUTION_TYPES } from "@/lib/vendors/labels";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PATH = "/painel/solicitacoes";

function text(fd: FormData, key: string, max = 200): string | null {
  const v = String(fd.get(key) ?? "").trim();
  return v ? v.slice(0, max) : null;
}

async function fail(message: string): Promise<never> {
  return redirectWithError(PATH, message);
}

/** Any active member can ask for a new vendor. requester_id and status are forced by the database. */
export async function createRequest(fd: FormData) {
  const { supabase } = await requireStaff();
  const area = String(fd.get("area_id") ?? "");
  const solution = String(fd.get("solution_type") ?? "");
  const date = text(fd, "expected_start", 10);
  if (!UUID.test(area)) return fail("Escolha a área contratante.");
  const { error } = await supabase.from("vendor_requests").insert({
    area_id: area,
    vendor_name: text(fd, "vendor_name"),
    service_description: text(fd, "service_description", 2000),
    business_need: text(fd, "business_need", 2000),
    solution_type: solution in SOLUTION_TYPES ? solution : null,
    handles_personal_data: fd.get("handles_personal_data") === "on",
    expected_start: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
  });
  if (error) {
    console.error("[requests] create", error.message);
    return fail(friendlyDbError(error.message));
  }
  revalidatePath(PATH);
  redirect(`${PATH}?ok=solicitacao`);
}

/** Staff: one audited step creates the vendor (status "em due diligence") with the inherited owner. */
export async function startAssessment(requestId: string) {
  if (!UUID.test(requestId)) redirect(PATH);
  const { supabase } = await requireStaff();
  const { data, error } = await supabase.rpc("start_vendor_assessment", { p_request: requestId });
  if (error || !data) {
    console.error("[requests] start", error?.message);
    return fail(friendlyDbError(error?.message));
  }
  revalidatePath(PATH);
  revalidatePath("/painel/fornecedores");
  redirect(`/painel/fornecedores/${data}?ok=avaliacao`);
}

export async function refuseRequest(requestId: string, fd: FormData) {
  if (!UUID.test(requestId)) redirect(PATH);
  const { supabase } = await requireStaff();
  const { data, error } = await supabase
    .from("vendor_requests")
    .update({ status: "recusada", decision_note: text(fd, "decision_note", 1000) })
    .eq("id", requestId)
    .select("id");
  if (error || !data?.length) {
    console.error("[requests] refuse", error?.message);
    return fail(error ? friendlyDbError(error.message) : "Você não tem permissão para esta ação.");
  }
  revalidatePath(PATH);
  redirect(`${PATH}?ok=recusada`);
}
