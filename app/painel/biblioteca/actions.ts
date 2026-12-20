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

// SLA dos achados: sem ação de escrita desde a migração 051 (C0.3). O SLA é regra do modelo de
// avaliação e muda só pela versão aprovada do modelo (etapa 2 do ROADMAP), não pelo admin sozinho.

// ---------------------------------------------------------------------
// Controles obrigatórios da empresa (migration 031). The database checks
// role, MFA and segregation of duties; every change goes to the audit trail.
// ---------------------------------------------------------------------
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MANDATORY_BACK = "/painel/biblioteca";

function mandatoryGo(kind: "erro" | "ok", msg: string): never {
  redirect(`${MANDATORY_BACK}?sec=obrigatorios&${kind}=${encodeURIComponent(msg)}#obrigatorios`);
}

export async function proposeMandatory(fd: FormData) {
  const { supabase } = await requireStaff();
  const effect = String(fd.get("effect") ?? "");
  if (!["eliminatorio", "exige_aceite"].includes(effect)) mandatoryGo("erro", "Escolha o efeito.");
  const tiers = fd.getAll("tiers").map(Number).filter((n) => [1, 2, 3].includes(n));
  const { error } = await supabase.rpc("propose_mandatory_control", {
    p_control_code: String(fd.get("control_code") ?? "").trim().slice(0, 20),
    p_effect: effect,
    p_rationale: String(fd.get("rationale") ?? "").trim().slice(0, 500),
    p_solution_types: fd.getAll("solution_types").map(String).filter((s) => s.length <= 20),
    p_tiers: tiers,
    p_personal_data_only: fd.get("personal_data_only") === "on",
    p_integration_only: fd.get("integration_only") === "on",
  });
  if (error) {
    console.error("[mandatory]", error.message);
    mandatoryGo("erro", friendlyDbError(error.message));
  }
  revalidatePath(MANDATORY_BACK);
  mandatoryGo("ok", "obrigatorio_proposto");
}

export async function decideMandatory(id: string, approve: boolean, fd: FormData) {
  if (!UUID.test(id)) redirect(MANDATORY_BACK);
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("decide_mandatory_control", {
    p_id: id,
    p_approve: approve,
    p_note: String(fd.get("note") ?? "").trim().slice(0, 1000),
  });
  if (error) {
    console.error("[mandatory]", error.message);
    mandatoryGo("erro", friendlyDbError(error.message));
  }
  revalidatePath(MANDATORY_BACK);
  mandatoryGo("ok", "obrigatorio_decidido");
}

export async function deactivateMandatory(id: string, fd: FormData) {
  if (!UUID.test(id)) redirect(MANDATORY_BACK);
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("deactivate_mandatory_control", {
    p_id: id,
    p_note: String(fd.get("note") ?? "").trim().slice(0, 1000),
  });
  if (error) {
    console.error("[mandatory]", error.message);
    mandatoryGo("erro", friendlyDbError(error.message));
  }
  revalidatePath(MANDATORY_BACK);
  mandatoryGo("ok", "obrigatorio_retirado");
}

export async function declareNoMandatory(fd: FormData) {
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("declare_no_mandatory_controls", {
    p_note: String(fd.get("note") ?? "").trim().slice(0, 1000),
  });
  if (error) {
    console.error("[mandatory]", error.message);
    mandatoryGo("erro", friendlyDbError(error.message));
  }
  revalidatePath(MANDATORY_BACK);
  mandatoryGo("ok", "obrigatorio_nenhum");
}
