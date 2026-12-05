"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";
import { FINDING_STATUS, LEVEL_LABEL, RISK_CATEGORIES } from "@/lib/vendors/labels";

// Findings (achados): the database computes the due date from the SLA, keeps
// origin and source fields immutable and writes every change to audit_log.
// These actions only validate shape; the rules live in migration 008.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function text(fd: FormData, key: string, max = 200): string {
  return String(fd.get(key) ?? "").trim().slice(0, max);
}

function int15(fd: FormData, key: string): number {
  const n = Number(fd.get(key));
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : 1;
}

function back(vendorId: string, kind: "erro" | "ok", msg: string): never {
  redirect(`/painel/fornecedores/${vendorId}?${kind}=${encodeURIComponent(msg)}#achados`);
}

function check(vendorId: string, findingId?: string) {
  if (!UUID.test(vendorId) || (findingId !== undefined && !UUID.test(findingId))) redirect("/painel/fornecedores");
}

function done(vendorId: string, ok: string): never {
  revalidatePath(`/painel/fornecedores/${vendorId}`);
  back(vendorId, "ok", ok);
}

export async function addFinding(vendorId: string, fd: FormData) {
  check(vendorId);
  const severity = text(fd, "severity", 10);
  if (!(severity in LEVEL_LABEL)) back(vendorId, "erro", "Escolha a severidade.");
  const { supabase } = await requireStaff();
  const { error } = await supabase.from("findings").insert({
    vendor_id: vendorId,
    title: text(fd, "title"),
    description: text(fd, "description", 2000) || null,
    severity,
  });
  if (error) {
    console.error("[findings] add", error.message);
    back(vendorId, "erro", friendlyDbError(error.message));
  }
  done(vendorId, "achado");
}

export async function setFindingStatus(vendorId: string, findingId: string, fd: FormData) {
  check(vendorId, findingId);
  const status = text(fd, "status", 20);
  if (!(status in FINDING_STATUS)) back(vendorId, "erro", "Status inválido.");
  const { supabase } = await requireStaff();
  const patch: Record<string, string> = { status };
  if (status === "encerrado") patch.closure_note = text(fd, "closure_note", 1000);
  const { error } = await supabase.from("findings").update(patch).eq("id", findingId).eq("vendor_id", vendorId);
  if (error) {
    console.error("[findings] status", error.message);
    back(vendorId, "erro", friendlyDbError(error.message));
  }
  done(vendorId, "achado_status");
}

export async function changeFindingSeverity(vendorId: string, findingId: string, fd: FormData) {
  check(vendorId, findingId);
  const severity = text(fd, "severity", 10);
  if (!(severity in LEVEL_LABEL)) back(vendorId, "erro", "Escolha a severidade.");
  const { supabase } = await requireStaff();
  const { error } = await supabase
    .from("findings")
    .update({ severity, severity_reason: text(fd, "reason", 500) })
    .eq("id", findingId)
    .eq("vendor_id", vendorId);
  if (error) {
    console.error("[findings] severity", error.message);
    back(vendorId, "erro", friendlyDbError(error.message));
  }
  done(vendorId, "severidade");
}

export async function extendFinding(vendorId: string, findingId: string, fd: FormData) {
  check(vendorId, findingId);
  const due = text(fd, "due_date", 10);
  if (!DATE.test(due)) back(vendorId, "erro", "Informe o novo prazo.");
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("extend_finding", { p_finding: findingId, p_due: due, p_reason: text(fd, "reason", 500) });
  if (error) {
    console.error("[findings] extend", error.message);
    back(vendorId, "erro", friendlyDbError(error.message));
  }
  done(vendorId, "achado_prorrogado");
}

export async function promoteFinding(vendorId: string, findingId: string, fd: FormData) {
  check(vendorId, findingId);
  const category = text(fd, "category", 20);
  if (!(category in RISK_CATEGORIES)) back(vendorId, "erro", "Escolha a categoria do risco.");
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("promote_finding", {
    p_finding: findingId,
    p_category: category,
    p_likelihood: int15(fd, "likelihood"),
    p_impact: int15(fd, "impact"),
  });
  if (error) {
    console.error("[findings] promote", error.message);
    back(vendorId, "erro", friendlyDbError(error.message));
  }
  done(vendorId, "promovido");
}

export async function linkFindingRisk(vendorId: string, findingId: string, fd: FormData) {
  check(vendorId, findingId);
  const riskId = text(fd, "risk_id", 36);
  if (!UUID.test(riskId)) back(vendorId, "erro", "Escolha o risco.");
  const { supabase } = await requireStaff();
  const { error } = await supabase.from("finding_risks").insert({ finding_id: findingId, risk_id: riskId });
  if (error) {
    console.error("[findings] link", error.message);
    back(vendorId, "erro", friendlyDbError(error.message));
  }
  done(vendorId, "vinculado");
}
