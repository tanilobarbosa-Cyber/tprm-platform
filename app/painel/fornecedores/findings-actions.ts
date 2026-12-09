"use server";

import { sendEmailsSoon } from "@/lib/email/outbox";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";
import { ACTIVE_RISK_CATEGORIES, FINDING_STATUS, LEVEL_LABEL } from "@/lib/vendors/labels";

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

function back(vendorId: string, kind: "erro" | "ok", msg: string, anchor = "achados"): never {
  redirect(`/painel/fornecedores/${vendorId}?${kind}=${encodeURIComponent(msg)}#${anchor}`);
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
  if (!category || !(category in ACTIVE_RISK_CATEGORIES)) back(vendorId, "erro", "Escolha a categoria do risco.");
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

// ---------------------------------------------------------------------
// Action plans (migration 009). Transitions and segregation of duties are
// enforced by remediation_actions_guard in the database.
// ---------------------------------------------------------------------
const ACTION_NEXT = ["em_andamento", "aguardando_validacao", "concluida", "cancelada"] as const;

export async function addAction(vendorId: string, fd: FormData) {
  sendEmailsSoon();
  check(vendorId);
  const target = text(fd, "target", 40);
  const [kind, targetId] = target.split(":");
  if (!["f", "r"].includes(kind) || !UUID.test(targetId ?? "")) back(vendorId, "erro", "Escolha o achado ou risco da ação.");
  const party = text(fd, "owner_party", 12) === "interno" ? "interno" : "fornecedor";
  const owner = text(fd, "owner_id", 36);
  const due = text(fd, "due_date", 10);
  const { supabase } = await requireStaff();
  const { error } = await supabase.from("remediation_actions").insert({
    finding_id: kind === "f" ? targetId : null,
    risk_id: kind === "r" ? targetId : null,
    title: text(fd, "title"),
    owner_party: party,
    owner_id: party === "interno" && UUID.test(owner) ? owner : null,
    // Empty: the database uses the finding's SLA date (or the risk's due date).
    due_date: DATE.test(due) ? due : null,
  });
  if (error) {
    console.error("[actions] add", error.message);
    back(vendorId, "erro", friendlyDbError(error.message));
  }
  done(vendorId, "acao");
}

export async function moveAction(vendorId: string, actionId: string, fd: FormData) {
  sendEmailsSoon();
  check(vendorId, actionId);
  const status = text(fd, "status", 25) as (typeof ACTION_NEXT)[number];
  if (!ACTION_NEXT.includes(status)) back(vendorId, "erro", "Status inválido.");
  const patch: Record<string, unknown> = { status };
  if (fd.has("evidence_note")) patch.evidence_note = text(fd, "evidence_note", 2000);
  if (fd.has("validation_note")) patch.validation_note = text(fd, "validation_note", 1000);
  if (status === "concluida") {
    // The database refuses the validation unless all three are checked (migration 016).
    patch.validation_checklist = {
      matches: fd.get("chk_matches") === "on",
      readable: fd.get("chk_readable") === "on",
      scope: fd.get("chk_scope") === "on",
    };
  }
  const { supabase } = await requireStaff();
  const { error } = await supabase.from("remediation_actions").update(patch).eq("id", actionId).eq("vendor_id", vendorId);
  if (error) {
    console.error("[actions] move", error.message);
    back(vendorId, "erro", friendlyDbError(error.message));
  }
  done(vendorId, "acao_status");
}

export async function reviewRisk(vendorId: string, riskId: string, fd: FormData) {
  check(vendorId, riskId);
  const tl = fd.get("target_likelihood") ? int15(fd, "target_likelihood") : null;
  const ti = fd.get("target_impact") ? int15(fd, "target_impact") : null;
  const tdate = text(fd, "target_date", 10);
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("review_risk", {
    p_risk: riskId,
    p_res_likelihood: int15(fd, "residual_likelihood"),
    p_res_impact: int15(fd, "residual_impact"),
    p_tgt_likelihood: tl,
    p_tgt_impact: ti,
    p_tgt_date: DATE.test(tdate) ? tdate : null,
    p_note: text(fd, "note", 1000),
  });
  if (error) {
    console.error("[risks] review", error.message);
    redirect(`/painel/fornecedores/${vendorId}?erro=${encodeURIComponent(friendlyDbError(error.message))}#riscos`);
  }
  revalidatePath(`/painel/fornecedores/${vendorId}`);
  redirect(`/painel/fornecedores/${vendorId}?ok=revisao_risco#riscos`);
}

// ---------------------------------------------------------------------
// Vendor portal for the action plan (migration 010)
// ---------------------------------------------------------------------

/** New link (the previous one stops working). Shown once through a short-lived httpOnly cookie, never in the URL. */
export async function sendActionLink(vendorId: string) {
  check(vendorId);
  const { supabase } = await requireStaff();
  const { data: token, error } = await supabase.rpc("send_action_link", { p_vendor: vendorId });
  if (error || typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) {
    console.error("[actions] link", error?.message);
    redirect(`/painel/fornecedores/${vendorId}?erro=${encodeURIComponent(friendlyDbError(error?.message))}#plano`);
  }
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  (await cookies()).set("plano_link", `${proto}://${host}/portal/plano/${token}`, {
    httpOnly: true,
    secure: proto === "https",
    sameSite: "strict",
    maxAge: 120,
    path: `/painel/fornecedores/${vendorId}`,
  });
  revalidatePath(`/painel/fornecedores/${vendorId}`);
  redirect(`/painel/fornecedores/${vendorId}?ok=plano_link#plano`);
}

export async function revokeActionLink(vendorId: string) {
  check(vendorId);
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("revoke_action_link", { p_vendor: vendorId });
  if (error) back(vendorId, "erro", friendlyDbError(error.message), "plano");
  done(vendorId, "plano_revogado");
}

export async function setActionVisibility(vendorId: string, actionId: string, visible: boolean) {
  sendEmailsSoon();
  check(vendorId, actionId);
  const { supabase } = await requireStaff();
  const { error } = await supabase
    .from("remediation_actions")
    .update({ visible_to_vendor: visible })
    .eq("id", actionId)
    .eq("vendor_id", vendorId);
  if (error) back(vendorId, "erro", friendlyDbError(error.message), "plano");
  done(vendorId, "acao_status");
}

// 041: closes a risk with reason and (in offboarding) evidence. Only the database function
// writes status "encerrado" and the closing record, so the trail always has who, when and why.
export async function closeRisk(vendorId: string, riskId: string, fd: FormData) {
  check(vendorId, riskId);
  const { supabase } = await requireStaff();
  const evidence = text(fd, "evidence", 500);
  const { error } = await supabase.rpc("close_vendor_risk", {
    p_risk: riskId,
    p_reason: text(fd, "reason", 1000),
    p_evidence: evidence || null,
  });
  if (error) {
    console.error("[risks] close", error.message);
    redirect(`/painel/fornecedores/${vendorId}?erro=${encodeURIComponent(friendlyDbError(error.message))}#riscos`);
  }
  revalidatePath(`/painel/fornecedores/${vendorId}`);
  redirect(`/painel/fornecedores/${vendorId}?ok=risco_encerrado#riscos`);
}
