"use server";

import { sendEmailsSoon } from "@/lib/email/outbox";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { redirectWithError } from "@/lib/flash";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";
import { ACTIVE_RISK_CATEGORIES, FINDING_STATUS, LEVEL_LABEL } from "@/lib/vendors/labels";
import { createHash } from "node:crypto";
import { EVIDENCE_BUCKET, EVIDENCE_MAX_BYTES, RISK_FILE_PATH, sniffType } from "@/lib/evidence/rules";
import { evidenceReceipt, RECEIPT_MISSING } from "@/lib/evidence/receipt";
import { registerActionFile } from "@/lib/evidence/register";
import type { Volta } from "@/components/risk/propostas";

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

async function back(vendorId: string, kind: "erro" | "ok", msg: string, anchor = "achados"): Promise<never> {
  if (kind === "erro") return redirectWithError(`/painel/fornecedores/${vendorId}#${anchor}`, msg);
  redirect(`/painel/fornecedores/${vendorId}?ok=${encodeURIComponent(msg)}#${anchor}`);
}

function check(vendorId: string, findingId?: string) {
  if (!UUID.test(vendorId) || (findingId !== undefined && !UUID.test(findingId))) redirect("/painel/fornecedores");
}

async function done(vendorId: string, ok: string): Promise<never> {
  revalidatePath(`/painel/fornecedores/${vendorId}`);
  return back(vendorId, "ok", ok);
}

export async function addFinding(vendorId: string, fd: FormData) {
  check(vendorId);
  const severity = text(fd, "severity", 10);
  if (!(severity in LEVEL_LABEL)) return back(vendorId, "erro", "Escolha a severidade.");
  const { supabase } = await requireStaff();
  const { error } = await supabase.from("findings").insert({
    vendor_id: vendorId,
    title: text(fd, "title"),
    description: text(fd, "description", 2000) || null,
    severity,
  });
  if (error) {
    console.error("[findings] add", error.message);
    return back(vendorId, "erro", friendlyDbError(error.message));
  }
  return done(vendorId, "achado");
}

export async function setFindingStatus(vendorId: string, findingId: string, fd: FormData) {
  check(vendorId, findingId);
  const status = text(fd, "status", 20);
  if (!(status in FINDING_STATUS)) return back(vendorId, "erro", "Status inválido.");
  const { supabase } = await requireStaff();
  const patch: Record<string, string> = { status };
  // Encerrar e descartar pedem o motivo (o banco recusa sem ele).
  if (status === "encerrado" || status === "descartado") patch.closure_note = text(fd, "closure_note", 1000);
  const { error } = await supabase.from("findings").update(patch).eq("id", findingId).eq("vendor_id", vendorId);
  if (error) {
    console.error("[findings] status", error.message);
    return back(vendorId, "erro", friendlyDbError(error.message));
  }
  return done(vendorId, "achado_status");
}

/** 098: closed findings only come back through this function, which keeps the previous closing record. */
export async function reopenFinding(vendorId: string, findingId: string, fd: FormData) {
  check(vendorId, findingId);
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("reopen_finding", { p_finding: findingId, p_reason: text(fd, "reason", 1000) });
  if (error) {
    console.error("[findings] reopen", error.message);
    return back(vendorId, "erro", friendlyDbError(error.message));
  }
  return done(vendorId, "achado_reaberto");
}

/** 098 (R6): written reason for a high or critical finding without a linked risk. */
export async function waiveFindingRisk(vendorId: string, findingId: string, fd: FormData) {
  check(vendorId, findingId);
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("waive_finding_risk", { p_finding: findingId, p_reason: text(fd, "reason", 1000) });
  if (error) {
    console.error("[findings] waive", error.message);
    return back(vendorId, "erro", friendlyDbError(error.message));
  }
  return done(vendorId, "achado_sem_risco");
}

/** 098 (R4): the CISO decides from the second extension on. The database checks role, MFA and requester. */
export async function decideFindingExtension(vendorId: string, requestId: string, fd: FormData) {
  check(vendorId, requestId);
  const approve = text(fd, "decisao", 10) === "aprovar";
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("decide_finding_extension", {
    p_request: requestId,
    p_approve: approve,
    p_note: text(fd, "note", 1000) || null,
  });
  if (error) {
    console.error("[findings] decide extension", error.message);
    return back(vendorId, "erro", friendlyDbError(error.message));
  }
  return done(vendorId, approve ? "prorrogacao_aprovada" : "prorrogacao_recusada");
}

/** Due date now, to tell the person whether the severity change really moved it. */
async function dueOf(supabase: Awaited<ReturnType<typeof requireStaff>>["supabase"], findingId: string) {
  const { data } = await supabase.from("findings").select("due_date").eq("id", findingId).maybeSingle();
  return data?.due_date as string | undefined;
}

export async function changeFindingSeverity(vendorId: string, findingId: string, fd: FormData) {
  check(vendorId, findingId);
  const severity = text(fd, "severity", 10);
  if (!(severity in LEVEL_LABEL)) return back(vendorId, "erro", "Escolha a severidade.");
  const { supabase } = await requireStaff();
  const antes = await dueOf(supabase, findingId);
  const { error } = await supabase
    .from("findings")
    .update({ severity, severity_reason: text(fd, "reason", 500) })
    .eq("id", findingId)
    .eq("vendor_id", vendorId);
  if (error) {
    console.error("[findings] severity", error.message);
    return back(vendorId, "erro", friendlyDbError(error.message));
  }
  return done(vendorId, (await dueOf(supabase, findingId)) === antes ? "severidade_mesmo_prazo" : "severidade");
}

/** 060 (C2.3): CISO or committee lowers or discards a finding beyond the analyst's limits (blocker, or more than one level). */
export async function decideFindingException(vendorId: string, findingId: string, fd: FormData) {
  check(vendorId, findingId);
  const discard = fd.get("discard") === "on";
  const severity = text(fd, "severity", 10);
  if (!discard && !(severity in LEVEL_LABEL)) return back(vendorId, "erro", "Escolha a severidade.");
  const { supabase } = await requireStaff();
  const antes = await dueOf(supabase, findingId);
  const { error } = await supabase.rpc("decide_finding_exception", {
    p_finding: findingId,
    p_severity: discard ? null : severity,
    p_discard: discard,
    p_note: text(fd, "note", 1000),
  });
  if (error) {
    console.error("[findings] exception", error.message);
    return back(vendorId, "erro", friendlyDbError(error.message));
  }
  if (discard) return done(vendorId, "achado_status");
  return done(vendorId, (await dueOf(supabase, findingId)) === antes ? "severidade_mesmo_prazo" : "severidade");
}

export async function extendFinding(vendorId: string, findingId: string, fd: FormData) {
  check(vendorId, findingId);
  const due = text(fd, "due_date", 10);
  if (!DATE.test(due)) return back(vendorId, "erro", "Informe o novo prazo.");
  const { supabase } = await requireStaff();
  sendEmailsSoon();
  const { data, error } = await supabase.rpc("extend_finding", { p_finding: findingId, p_due: due, p_reason: text(fd, "reason", 500) });
  if (error) {
    console.error("[findings] extend", error.message);
    return back(vendorId, "erro", friendlyDbError(error.message));
  }
  return done(vendorId, data === "pendente" ? "prorrogacao_pedida" : "achado_prorrogado");
}

export async function promoteFinding(vendorId: string, findingId: string, fd: FormData) {
  check(vendorId, findingId);
  const category = text(fd, "category", 20);
  if (!category || !(category in ACTIVE_RISK_CATEGORIES)) return back(vendorId, "erro", "Escolha a categoria do risco.");
  const { supabase } = await requireStaff();
  const { data: riskId, error } = await supabase.rpc("promote_finding", {
    p_finding: findingId,
    p_category: category,
    p_likelihood: int15(fd, "likelihood"),
    p_impact: int15(fd, "impact"),
    p_note: text(fd, "note", 900) || null,
  });
  if (error) {
    console.error("[findings] promote", error.message);
    return back(vendorId, "erro", friendlyDbError(error.message));
  }
  // 097: abaixo da gravidade do achado, o risco nasce na faixa do achado e a nota menor espera decisão.
  const { data: pedido } = await supabase.from("risk_review_requests").select("id").eq("risk_id", riskId).eq("status", "pendente").maybeSingle();
  return done(vendorId, pedido ? "promovido_pendente" : "promovido");
}

export async function linkFindingRisk(vendorId: string, findingId: string, fd: FormData) {
  check(vendorId, findingId);
  const riskId = text(fd, "risk_id", 36);
  if (!UUID.test(riskId)) return back(vendorId, "erro", "Escolha o risco.");
  const { supabase } = await requireStaff();
  const { error } = await supabase.from("finding_risks").insert({ finding_id: findingId, risk_id: riskId });
  if (error) {
    console.error("[findings] link", error.message);
    return back(vendorId, "erro", friendlyDbError(error.message));
  }
  return done(vendorId, "vinculado");
}

// ---------------------------------------------------------------------
// Action plans (migration 009). Transitions and segregation of duties are
// enforced by remediation_actions_guard in the database.
// ---------------------------------------------------------------------
const ACTION_NEXT = ["em_andamento", "aguardando_validacao", "concluida", "cancelada"] as const;

/** Where an action lives on screen: the vendor's plan or, for a risk without a vendor (106), the risk sheet. */
async function planBack(vendorId: string | null, riskId: string | null, kind: "erro" | "ok", msg: string): Promise<never> {
  if (vendorId) return kind === "ok" ? done(vendorId, msg) : back(vendorId, kind, msg);
  const path = `/painel/riscos/${riskId}`;
  if (kind === "erro") return redirectWithError(`${path}#plano`, msg);
  revalidatePath(path);
  redirect(`${path}?ok=${encodeURIComponent(msg)}#plano`);
}

/** 106: internal action on a risk without a vendor (e.g. privacy). Empty owner or date: the database uses the risk's. */
export async function addRiskAction(riskId: string, fd: FormData) {
  sendEmailsSoon();
  if (!UUID.test(riskId)) redirect("/painel/riscos");
  const owner = text(fd, "owner_id", 36);
  const due = text(fd, "due_date", 10);
  const { supabase } = await requireStaff();
  const { error } = await supabase.from("remediation_actions").insert({
    risk_id: riskId,
    title: text(fd, "title"),
    owner_party: "interno",
    owner_id: UUID.test(owner) ? owner : null,
    due_date: DATE.test(due) ? due : null,
  });
  if (error) {
    console.error("[actions] add risk", error.message);
    return planBack(null, riskId, "erro", friendlyDbError(error.message));
  }
  return planBack(null, riskId, "ok", "acao_risco");
}

export async function moveRiskAction(riskId: string, actionId: string, fd: FormData) {
  if (!UUID.test(riskId) || !UUID.test(actionId)) redirect("/painel/riscos");
  return changeAction(null, riskId, actionId, fd);
}

export async function addAction(vendorId: string, fd: FormData) {
  sendEmailsSoon();
  check(vendorId);
  const target = text(fd, "target", 40);
  const [kind, targetId] = target.split(":");
  if (!["f", "r"].includes(kind) || !UUID.test(targetId ?? "")) return back(vendorId, "erro", "Escolha o achado ou risco da ação.");
  const party = text(fd, "owner_party", 12) === "interno" ? "interno" : "fornecedor";
  const owner = text(fd, "owner_id", 36);
  const due = text(fd, "due_date", 10);
  const brief = party === "fornecedor" ? text(fd, "vendor_brief", 1000).trim() : "";
  const { supabase } = await requireStaff();
  if (party === "fornecedor" && brief.length < 10) {
    // 109 (item 78): sem pergunta de questionário, o portal só teria um motivo genérico para mostrar.
    const { data: f } = kind === "f" ? await supabase.from("findings").select("item_position").eq("id", targetId).maybeSingle() : { data: null };
    if (brief || f?.item_position == null) return back(vendorId, "erro", "Escreva o que o fornecedor precisa fazer, com pelo menos 10 caracteres.");
  }
  const { error } = await supabase.from("remediation_actions").insert({
    vendor_brief: brief || null,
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
    return back(vendorId, "erro", friendlyDbError(error.message));
  }
  return done(vendorId, "acao");
}

export async function moveAction(vendorId: string, actionId: string, fd: FormData) {
  check(vendorId, actionId);
  return changeAction(vendorId, null, actionId, fd);
}

// ---------------------------------------------------------------------
// 107 (R15 e R17): evidence sent by the team, partial delivery and the owner's proposals.
// Who may do each step is decided by the database functions, never here.
// ---------------------------------------------------------------------

/** File of an internal action, already uploaded with the person's own session. */
export async function registerInternalFile(path: string, fileName: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { supabase } = await requireStaff();
  return registerActionFile(supabase, String(path), String(fileName), friendlyDbError);
}

/** Sends the evidence of an action. Returns the error, so the form keeps what was typed; on success it redirects. */
export async function submitAction(vendorId: string | null, riskId: string | null, actionId: string, evidence: string, remaining: string): Promise<{ error: string } | void> {
  if (!UUID.test(actionId) || !UUID.test(vendorId ?? riskId ?? "")) return { error: "Ação inexistente." };
  const falta = String(remaining ?? "").trim().slice(0, 180);
  if (falta && falta.length < 10) return { error: "Descreva o que falta com pelo menos 10 caracteres, ou deixe em branco." };
  sendEmailsSoon();
  const { supabase } = await requireStaff();
  const change = supabase
    .from("remediation_actions")
    .update({ status: "aguardando_validacao", evidence_note: String(evidence ?? "").trim().slice(0, 2000), remaining_note: falta || null })
    .eq("id", actionId);
  const { data, error } = await (vendorId ? change.eq("vendor_id", vendorId) : change.eq("risk_id", riskId!).is("vendor_id", null)).select("id");
  if (error) {
    console.error("[actions] submit", error.message);
    return { error: friendlyDbError(error.message) };
  }
  if (!data?.length) return { error: "Você não tem permissão para esta ação." };
  return planBack(vendorId, riskId, "ok", "acao_enviada");
}

/** R17: accepts what was delivered and opens a new action for the rest, in one database step. */
export async function validatePartial(vendorId: string | null, riskId: string | null, actionId: string, fd: FormData) {
  if (!UUID.test(actionId) || !UUID.test(vendorId ?? riskId ?? "")) redirect("/painel/riscos");
  sendEmailsSoon();
  const due = text(fd, "rest_due", 10);
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("validate_action_partial", {
    p_action: actionId,
    p_checklist: { matches: fd.get("chk_matches") === "on", readable: fd.get("chk_readable") === "on", scope: fd.get("chk_scope") === "on" },
    p_note: text(fd, "validation_note", 1000),
    p_rest: text(fd, "rest", 180),
    p_rest_due: DATE.test(due) ? due : null, // empty: same deadline
    p_no_file: text(fd, "no_file_reason", 500) || null,
  });
  if (error) {
    console.error("[actions] partial", error.message);
    return planBack(vendorId, riskId, "erro", friendlyDbError(error.message));
  }
  return planBack(vendorId, riskId, "ok", "acao_parcial");
}

async function voltar(v: Volta, kind: "erro" | "ok", msg: string): Promise<never> {
  if (!UUID.test(v.vendorId ?? v.riskId ?? "")) redirect("/painel/riscos");
  if (v.anchor !== "propostas") return planBack(v.vendorId, v.riskId, kind, msg);
  const path = `/painel/riscos/${v.riskId}`;
  if (kind === "erro") return redirectWithError(`${path}#propostas`, msg);
  revalidatePath(path);
  redirect(`${path}?ok=${encodeURIComponent(msg)}#propostas`);
}

export async function proposeAction(riskId: string, fd: FormData) {
  const v: Volta = { vendorId: null, riskId, anchor: "propostas" };
  const due = text(fd, "due_date", 10);
  sendEmailsSoon();
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("propose_action", { p_risk: riskId, p_title: text(fd, "title"), p_due: DATE.test(due) ? due : null, p_reason: text(fd, "reason", 1000) });
  if (error) {
    console.error("[proposals] action", error.message);
    return voltar(v, "erro", friendlyDbError(error.message));
  }
  return voltar(v, "ok", "acao_proposta");
}

export async function proposeActionDue(v: Volta, actionId: string, fd: FormData) {
  const due = text(fd, "due_date", 10);
  sendEmailsSoon();
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("propose_action_due", { p_action: actionId, p_due: DATE.test(due) ? due : null, p_reason: text(fd, "reason", 1000) });
  if (error) {
    console.error("[proposals] due", error.message);
    return voltar(v, "erro", friendlyDbError(error.message));
  }
  return voltar(v, "ok", "acao_proposta");
}

export async function decideProposal(v: Volta, proposalId: string, fd: FormData) {
  const decision = text(fd, "decision", 10);
  if (decision !== "aprovar" && decision !== "recusar") return voltar(v, "erro", "Escolha aprovar ou recusar.");
  sendEmailsSoon();
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("decide_action_proposal", { p_id: proposalId, p_approve: decision === "aprovar", p_note: text(fd, "note", 1000) });
  if (error) {
    console.error("[proposals] decide", error.message);
    return voltar(v, "erro", friendlyDbError(error.message));
  }
  return voltar(v, "ok", decision === "aprovar" ? "proposta_aprovada" : "proposta_recusada");
}

/** 109 (R16): resposta à contestação do fornecedor. O banco confere que é o analista. */
export async function decideDispute(vendorId: string, disputeId: string, fd: FormData) {
  check(vendorId, disputeId);
  const decision = text(fd, "decision", 10);
  if (decision !== "aceitar" && decision !== "manter") return back(vendorId, "erro", "Escolha manter a correção ou aceitar a contestação.");
  sendEmailsSoon();
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("decide_action_dispute", { p_id: disputeId, p_accept: decision === "aceitar", p_note: text(fd, "note", 900) });
  if (error) {
    console.error("[disputes] decide", error.message);
    return back(vendorId, "erro", friendlyDbError(error.message));
  }
  return done(vendorId, decision === "aceitar" ? "contestacao_aceita" : "contestacao_mantida");
}

export async function withdrawProposal(v: Volta, proposalId: string) {
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("withdraw_action_proposal", { p_id: proposalId });
  if (error) {
    console.error("[proposals] withdraw", error.message);
    return voltar(v, "erro", friendlyDbError(error.message));
  }
  return voltar(v, "ok", "proposta_retirada");
}

async function changeAction(vendorId: string | null, riskId: string | null, actionId: string, fd: FormData): Promise<never> {
  sendEmailsSoon();
  const status = text(fd, "status", 25) as (typeof ACTION_NEXT)[number];
  if (!ACTION_NEXT.includes(status)) return planBack(vendorId, riskId, "erro", "Status inválido.");
  const patch: Record<string, unknown> = { status };
  if (fd.has("evidence_note")) patch.evidence_note = text(fd, "evidence_note", 2000);
  if (fd.has("validation_note")) patch.validation_note = text(fd, "validation_note", 1000);
  if (status === "concluida") {
    if (fd.has("no_file_reason")) patch.no_file_reason = text(fd, "no_file_reason", 500); // 108 (R8)
    // The database refuses the validation unless all three are checked (migration 016).
    patch.validation_checklist = {
      matches: fd.get("chk_matches") === "on",
      readable: fd.get("chk_readable") === "on",
      scope: fd.get("chk_scope") === "on",
    };
  }
  const { supabase } = await requireStaff();
  const change = supabase.from("remediation_actions").update(patch).eq("id", actionId);
  const { error } = await (vendorId ? change.eq("vendor_id", vendorId) : change.eq("risk_id", riskId!).is("vendor_id", null));
  if (error) {
    console.error("[actions] move", error.message);
    return planBack(vendorId, riskId, "erro", friendlyDbError(error.message));
  }
  return planBack(vendorId, riskId, "ok", "acao_status");
}

export async function reviewRisk(vendorId: string, riskId: string, fd: FormData) {
  check(vendorId, riskId);
  return reviewRiskTo(riskId, fd, `/painel/fornecedores/${vendorId}`, "#riscos");
}

/**
 * UX-17g7: a ficha do risco (página 27) revisa qualquer risco, com ou sem fornecedor (risco de
 * privacidade vem da triagem de RIPD e não tem ficha de fornecedor). O banco (review_risk, 072)
 * confere papel, escopo, MFA e a queda grande; aqui só se escolhe para onde voltar.
 */
export async function reviewRiskFromSheet(riskId: string, fd: FormData) {
  if (!UUID.test(riskId)) redirect("/painel/riscos");
  return reviewRiskTo(riskId, fd, `/painel/riscos/${riskId}`, "");
}

const SHEET_RESPONSES = new Set(["tratar", "evitar", "transferir"]); // aceitar só pelo fluxo de aceite (alçada)

async function reviewRiskTo(riskId: string, fd: FormData, path: string, hash: string): Promise<never> {
  const tl = fd.get("target_likelihood") ? int15(fd, "target_likelihood") : null;
  const ti = fd.get("target_impact") ? int15(fd, "target_impact") : null;
  const tdate = text(fd, "target_date", 10);
  // 058 (C2.1): inherent and category also change only here. Empty = keep the current value.
  const il = fd.get("likelihood") ? int15(fd, "likelihood") : null;
  const ii = fd.get("impact") ? int15(fd, "impact") : null;
  const cat = text(fd, "category", 40);
  const rsp = text(fd, "response", 20);
  const { supabase } = await requireStaff();
  const { data, error } = await supabase.rpc("review_risk", {
    p_risk: riskId,
    p_res_likelihood: int15(fd, "residual_likelihood"),
    p_res_impact: int15(fd, "residual_impact"),
    p_tgt_likelihood: tl,
    p_tgt_impact: ti,
    p_tgt_date: DATE.test(tdate) ? tdate : null,
    p_note: text(fd, "note", 1000),
    p_likelihood: il,
    p_impact: ii,
    p_category: Object.hasOwn(ACTIVE_RISK_CATEGORIES, cat) ? cat : null,
    p_response: SHEET_RESPONSES.has(rsp) ? rsp : null,
  });
  if (error) {
    console.error("[risks] review", error.message);
    return redirectWithError(`${path}${hash}`, friendlyDbError(error.message));
  }
  revalidatePath(path);
  revalidatePath(`/painel/riscos/${riskId}`);
  // null = big drop: the database saved a pending request and changed nothing (CISO or committee decides).
  redirect(`${path}?ok=${data == null ? "revisao_risco_pendente" : "revisao_risco"}${hash}`);
}

/** CISO or committee decides a big-drop review (058). The database checks role, MFA, scope and that the approver is not the requester. */
export async function approveRiskReview(vendorId: string, requestId: string, approve: boolean, fd: FormData) {
  check(vendorId, requestId);
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("approve_risk_review", {
    p_request: requestId,
    p_approve: approve,
    p_note: text(fd, "note", 1000),
  });
  if (error) {
    console.error("[risks] approve review", error.message);
    return redirectWithError(`/painel/fornecedores/${vendorId}#quedas`, friendlyDbError(error.message));
  }
  revalidatePath(`/painel/fornecedores/${vendorId}`);
  revalidatePath("/painel/riscos/aceites");
  redirect(`/painel/fornecedores/${vendorId}?ok=${approve ? "queda_aprovada" : "queda_recusada"}#riscos`);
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
    return redirectWithError(`/painel/fornecedores/${vendorId}#plano`, friendlyDbError(error?.message));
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
  if (error) return back(vendorId, "erro", friendlyDbError(error.message), "plano");
  return done(vendorId, "plano_revogado");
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
  if (error) return back(vendorId, "erro", friendlyDbError(error.message), "plano");
  return done(vendorId, "acao_status");
}

// 041 + 046 + 097: asks to close a risk, with reason and proof (text reference and/or one file).
// The risk only closes when every required level signs (decide_risk_closure). Only the database
// functions write status "encerrado", the closing record and the file row, so
// the trail always has who, when, why and the file hash. The browser uploads the file to the
// private bucket with the analyst's own session (Storage policy: staff, open risk, r/<risk>/);
// here the server reads it back, checks the real type from its first bytes and computes SHA-256.
export async function closeRisk(
  vendorId: string | null,
  riskId: string,
  input: { reason: string; evidence: string; filePath: string | null; fileName: string | null },
  fromSheet = false,
): Promise<{ ok: false; error: string } | void> {
  // UX-17g7: null = risco sem fornecedor (privacidade), encerrado pela ficha do risco.
  if (vendorId === null) {
    if (!UUID.test(riskId)) redirect("/painel/riscos");
  } else check(vendorId, riskId);
  sendEmailsSoon();
  const { supabase } = await requireStaff();
  let sha256: string | null = null;
  let receipt: string | null = null;
  if (input.filePath) {
    if (!RISK_FILE_PATH.test(input.filePath) || input.filePath.split("/")[1] !== riskId) return { ok: false, error: "Arquivo de evidência inválido." };
    const { data: blob, error } = await supabase.storage.from(EVIDENCE_BUCKET).download(input.filePath);
    if (error || !blob) return { ok: false, error: "Arquivo não encontrado após o envio. Tente de novo." };
    if (blob.size < 1 || blob.size > EVIDENCE_MAX_BYTES) return { ok: false, error: "Arquivo acima de 5 MB." };
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const type = sniffType(bytes);
    if (!type || type !== input.filePath.split(".").pop()) return { ok: false, error: "O arquivo não é um PDF, PNG ou JPG válido." };
    sha256 = createHash("sha256").update(bytes).digest("hex");
    receipt = evidenceReceipt(input.filePath, sha256, type); // 073: the database only accepts what the server signed
    if (!receipt) return { ok: false, error: RECEIPT_MISSING };
  }
  const { error } = await supabase.rpc("close_vendor_risk", {
    p_risk: riskId,
    p_reason: String(input.reason ?? "").trim().slice(0, 1000),
    p_evidence: String(input.evidence ?? "").trim().slice(0, 500) || null,
    p_file_path: input.filePath,
    p_file_name: input.fileName ? String(input.fileName).slice(0, 200) : null,
    p_sha256: sha256,
    p_receipt: receipt,
  });
  if (error) {
    console.error("[risks] close", error.message);
    return { ok: false, error: friendlyDbError(error.message) };
  }
  revalidatePath(`/painel/riscos/${riskId}`);
  if (vendorId) revalidatePath(`/painel/fornecedores/${vendorId}`);
  if (fromSheet || !vendorId) redirect(`/painel/riscos/${riskId}?ok=encerramento_pedido#decidir`);
  redirect(`/painel/fornecedores/${vendorId}?ok=encerramento_pedido#riscos`);
}
