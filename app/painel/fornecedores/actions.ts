"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { redirectWithError } from "@/lib/flash";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";
import { CRITICALITY, INTEGRATION_ANSWERS, PRIVACY_ROLES, INTEGRATION_SCENARIOS, REG_FLAGS, SOLUTION_TYPES, STATUS, TIERING } from "@/lib/vendors/labels";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function text(fd: FormData, key: string, max = 200): string | null {
  const v = String(fd.get(key) ?? "").trim();
  return v ? v.slice(0, max) : null;
}

function oneOf<T extends Record<string, unknown>>(fd: FormData, key: string, allowed: T): keyof T | null {
  const v = String(fd.get(key) ?? "");
  return v in allowed ? (v as keyof T) : null;
}

function int15(fd: FormData, key: string): number {
  const n = Number(fd.get(key));
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : 1;
}

async function fail(path: string, message: string): Promise<never> {
  return redirectWithError(path, message);
}

function vendorFields(fd: FormData) {
  const fields: Record<string, unknown> = {
    name: text(fd, "name"),
    synthetic_tax_id: text(fd, "synthetic_tax_id", 18),
    service_category: text(fd, "service_category", 100),
    solution_type: oneOf(fd, "solution_type", SOLUTION_TYPES),
    area_id: UUID.test(String(fd.get("area_id") ?? "")) ? String(fd.get("area_id")) : null,
    contact_email: text(fd, "contact_email", 200),
    status: oneOf(fd, "status", STATUS) ?? "planejado",
    reg_flags: fd.getAll("reg_flags").map(String).filter((f) => f in REG_FLAGS),
    // Integração entre sistemas (030). The database computes the effective answer and the tier.
    integration_answer_analyst: oneOf(fd, "integration_answer_analyst", INTEGRATION_ANSWERS),
    integration_scenarios: fd.getAll("integration_scenarios").map(String).filter((f) => f in INTEGRATION_SCENARIOS),
    integration_essential: fd.get("integration_essential") === "on",
  };
  if (fd.has("integration_override_reason")) fields.integration_override_reason = text(fd, "integration_override_reason", 1000);
  for (const key of Object.keys(TIERING) as (keyof typeof TIERING)[]) {
    fields[key] = oneOf(fd, key, TIERING[key].options);
  }
  for (const key of Object.keys(CRITICALITY)) {
    fields[key] = fd.get(key) === "on";
  }
  return fields;
}

export async function createVendor(fd: FormData) {
  const { supabase, userId } = await requireStaff();
  const fields = vendorFields(fd);
  if (!fields.name || !fields.service_category) return fail("/painel/fornecedores/novo", "Nome e categoria são obrigatórios.");

  // 102: dono obrigatório. Vazio, o banco usa o gestor da área; sem gestor, ele recusa o cadastro.
  const dono = String(fd.get("business_owner_id") ?? "");
  if (UUID.test(dono)) fields.business_owner_id = dono;

  const { data, error } = await supabase
    .from("vendors")
    .insert({ ...fields, is_demo: fd.get("is_demo") === "on", created_by: userId })
    .select("id")
    .single();

  if (error || !data) {
    console.error("[vendors] create", error?.message);
    return fail("/painel/fornecedores/novo", friendlyDbError(error?.message));
  }
  revalidatePath("/painel/fornecedores");
  redirect(`/painel/fornecedores/${data.id}?ok=criado`);
}

export async function updateVendor(id: string, fd: FormData) {
  if (!UUID.test(id)) redirect("/painel/fornecedores");
  const { supabase } = await requireStaff();
  const fields = vendorFields(fd);
  if (!fields.name || !fields.service_category) return fail(`/painel/fornecedores/${id}/editar`, "Nome e categoria são obrigatórios.");
  // UX-17d (090): o motivo vai junto só quando foi escrito. Se a edição mudar o tier, o banco exige
  // um motivo novo (vendors_zz_tier_reason) e ele fica na trilha com o tier antigo e o novo.
  const reason = text(fd, "change_reason", 500);
  if (reason) fields.change_reason = reason;

  // Desde a migração 075 o banco não grava na trilha nem mexe no updated_at quando nada mudou;
  // comparar o updated_at antes e depois diz à pessoa se houve mudança.
  // UX-2, item 12: o tier é recalculado pelo banco; se mudar, a tela avisa o que isso muda.
  const { data: before } = await supabase.from("vendors").select("updated_at, tier").eq("id", id).maybeSingle();
  const { data: after, error } = await supabase.from("vendors").update(fields).eq("id", id).select("updated_at, tier").maybeSingle();
  // R3 (100): quem decide se a edição reduz o tier é o banco. Se reduz, as respostas que definem o
  // tier viram pedido ao CISO e o resto da edição é salvo agora.
  if (error?.message.startsWith("Queda de tier espera o CISO")) return requestTierDrop(supabase, id, fields, reason);
  if (error) {
    console.error("[vendors] update", error.message);
    return fail(`/painel/fornecedores/${id}/editar`, friendlyDbError(error.message));
  }
  revalidatePath(`/painel/fornecedores/${id}`);
  const unchanged = before?.updated_at && after?.updated_at === before.updated_at;
  const tierMoved = before?.tier != null && after?.tier != null && after.tier !== before.tier;
  // Tier 1 é o mais exigente: número menor = tier subiu.
  const ok = unchanged ? "sem_mudanca" : tierMoved ? (after.tier < before.tier ? "tier_subiu" : "tier_desceu") : "salvo";
  redirect(`/painel/fornecedores/${id}?ok=${ok}`);
}

/** Respostas que definem o tier: as mesmas chaves de private.vendor_tier_fields (100). */
const TIER_FIELDS = [
  "t_data_type",
  "t_access_level",
  "t_business_crit",
  "t_volume",
  "integration_answer_analyst",
  "integration_scenarios",
  "integration_essential",
  "integration_override_reason",
  "c_sensitive_at_scale",
];

async function requestTierDrop(
  supabase: Awaited<ReturnType<typeof requireStaff>>["supabase"],
  id: string,
  fields: Record<string, unknown>,
  reason: string | null,
) {
  const editar = `/painel/fornecedores/${id}/editar`;
  const doTier = Object.fromEntries(TIER_FIELDS.filter((k) => k in fields).map((k) => [k, fields[k]]));
  const resto = Object.fromEntries(Object.entries(fields).filter(([k]) => !TIER_FIELDS.includes(k) && k !== "change_reason"));
  const { data: request, error } = await supabase.rpc("request_tier_drop", { p_vendor: id, p_fields: doTier, p_reason: reason });
  if (error) {
    console.error("[vendors] tier drop", error.message);
    return fail(editar, friendlyDbError(error.message));
  }
  const { error: restError } = await supabase.from("vendors").update(resto).eq("id", id);
  if (restError) {
    // Tudo ou nada para quem edita: sem o resto salvo, o pedido também sai da fila do CISO.
    console.error("[vendors] tier drop, rest", restError.message);
    const { error: cancelError } = await supabase.rpc("cancel_tier_drop", { p_request: request });
    if (cancelError) console.error("[vendors] tier drop, cancel", cancelError.message);
    return fail(editar, friendlyDbError(restError.message));
  }
  revalidatePath(`/painel/fornecedores/${id}`);
  redirect(`/painel/fornecedores/${id}?ok=tier_pedido#queda-de-tier`);
}

/** R3 (100): só o CISO decide a queda de tier. O banco confere papel, MFA e quem pediu. */
export async function decideTierDrop(id: string, requestId: string, fd: FormData) {
  if (!UUID.test(id) || !UUID.test(requestId)) redirect("/painel/fornecedores");
  const { supabase } = await requireStaff();
  const approve = fd.get("decisao") === "aprovar";
  const { error } = await supabase.rpc("decide_tier_drop", { p_request: requestId, p_approve: approve, p_note: text(fd, "note", 1000) });
  if (error) {
    console.error("[vendors] decide tier drop", error.message);
    return fail(`/painel/fornecedores/${id}`, friendlyDbError(error.message));
  }
  revalidatePath(`/painel/fornecedores/${id}`);
  redirect(`/painel/fornecedores/${id}?ok=${approve ? "tier_aprovado" : "tier_recusado"}`);
}

export async function cancelTierDrop(id: string, requestId: string) {
  if (!UUID.test(id) || !UUID.test(requestId)) redirect("/painel/fornecedores");
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("cancel_tier_drop", { p_request: requestId });
  if (error) {
    console.error("[vendors] cancel tier drop", error.message);
    return fail(`/painel/fornecedores/${id}`, friendlyDbError(error.message));
  }
  revalidatePath(`/painel/fornecedores/${id}`);
  redirect(`/painel/fornecedores/${id}?ok=tier_cancelado`);
}

/** R14 (101): o dono de negócio registra o que fez com o fornecedor vetado. Quem pode, o banco decide. */
export async function closeVetoTask(id: string, taskId: string, fd: FormData) {
  if (!UUID.test(id) || !UUID.test(taskId)) redirect("/painel/fornecedores");
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("close_veto_task", { p_task: taskId, p_outcome: text(fd, "outcome", 20), p_note: text(fd, "note", 1000) });
  if (error) {
    console.error("[vendors] close veto task", error.message);
    return fail(`/painel/fornecedores/${id}`, friendlyDbError(error.message));
  }
  revalidatePath(`/painel/fornecedores/${id}`);
  redirect(`/painel/fornecedores/${id}?ok=veto_feito`);
}

export async function setCritical(id: string, fd: FormData) {
  if (!UUID.test(id)) redirect("/painel/fornecedores");
  const { supabase } = await requireStaff();
  const { error } = await supabase
    .from("vendors")
    .update({
      is_critical: fd.get("is_critical") === "on",
      critical_justification: text(fd, "critical_justification", 1000),
      exit_plan: text(fd, "exit_plan", 2000),
      executive_owner: text(fd, "executive_owner", 120),
    })
    .eq("id", id);
  if (error) {
    console.error("[vendors] critical", error.message);
    return fail(`/painel/fornecedores/${id}`, friendlyDbError(error.message));
  }
  revalidatePath(`/painel/fornecedores/${id}`);
  redirect(`/painel/fornecedores/${id}?ok=criticidade`);
}

/** R3 (100): only the committee removes the critical flag. The database checks role, MFA and scope. */
export async function uncheckCritical(id: string, fd: FormData) {
  if (!UUID.test(id)) redirect("/painel/fornecedores");
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("uncheck_vendor_critical", {
    p_vendor: id,
    p_justification: text(fd, "justification", 1000),
  });
  if (error) {
    console.error("[vendors] uncheck critical", error.message);
    return fail(`/painel/fornecedores/${id}`, friendlyDbError(error.message));
  }
  revalidatePath(`/painel/fornecedores/${id}`);
  redirect(`/painel/fornecedores/${id}?ok=critico_desmarcado`);
}

/** Papel no tratamento (035). Goes through set_vendor_privacy_role, the only path for the Encarregado. */
export async function setPrivacyRole(id: string, fd: FormData) {
  if (!UUID.test(id)) redirect("/painel/fornecedores");
  const { supabase } = await requireStaff();
  const parent = String(fd.get("privacy_role_parent_id") ?? "");
  const { error } = await supabase.rpc("set_vendor_privacy_role", {
    p_vendor: id,
    p_role: oneOf(fd, "privacy_role", PRIVACY_ROLES),
    p_parent: UUID.test(parent) ? parent : null,
    p_note: text(fd, "privacy_role_note", 1000),
  });
  if (error) {
    console.error("[vendors] privacy role", error.message);
    // Error shown inside the card (sec=tratamento) and the page lands on it, not on the top banner.
    return redirectWithError(`/painel/fornecedores/${id}?sec=tratamento#tratamento`, friendlyDbError(error.message));
  }
  revalidatePath(`/painel/fornecedores/${id}`);
  redirect(`/painel/fornecedores/${id}?ok=papel_tratamento#tratamento`);
}

export async function addRisk(vendorId: string, fd: FormData) {
  if (!UUID.test(vendorId)) redirect("/painel/fornecedores");
  const { supabase, userId } = await requireStaff();
  const response = String(fd.get("response") ?? "tratar");
  const { data: novo, error } = await supabase.from("vendor_risks").insert({
    vendor_id: vendorId,
    title: text(fd, "title"),
    category: String(fd.get("category") ?? ""),
    likelihood: int15(fd, "likelihood"),
    impact: int15(fd, "impact"),
    existing_controls: text(fd, "existing_controls", 2000),
    residual_likelihood: int15(fd, "residual_likelihood"),
    residual_impact: int15(fd, "residual_impact"),
    // "aceitar" is only reached through a formal acceptance; a new risk starts as "tratar".
    response: ["tratar", "evitar", "transferir"].includes(response) ? response : "tratar",
    // Empty owner: the database inherits the vendor's business owner.
    risk_owner_id: UUID.test(String(fd.get("risk_owner_id") ?? "")) ? String(fd.get("risk_owner_id")) : null,
    due_date: text(fd, "due_date", 10),
    created_by: userId,
  }).select("id").single();
  if (error) {
    console.error("[risks] add", error.message);
    return fail(`/painel/fornecedores/${vendorId}`, friendlyDbError(error.message));
  }
  revalidatePath(`/painel/fornecedores/${vendorId}`);
  // 097: o residual baixo demais para uma pessoa só vira pedido, criado pelo banco junto com o risco.
  const { data: pedido } = await supabase.from("risk_review_requests").select("id").eq("risk_id", novo.id).eq("status", "pendente").maybeSingle();
  redirect(`/painel/fornecedores/${vendorId}?ok=${pedido ? "risco_nota_pendente" : "risco"}#riscos`);
}

export async function requestAcceptance(vendorId: string, riskId: string, fd: FormData) {
  if (!UUID.test(vendorId) || !UUID.test(riskId)) redirect("/painel/fornecedores");
  const { supabase } = await requireStaff();
  const { error } = await supabase.from("risk_acceptances").insert({
    risk_id: riskId,
    justification: text(fd, "justification", 2000),
    compensating_controls: text(fd, "compensating_controls", 2000),
    valid_until: text(fd, "valid_until", 10),
  });
  if (error) {
    console.error("[acceptance] request", error.message);
    return fail(`/painel/fornecedores/${vendorId}`, friendlyDbError(error.message));
  }
  revalidatePath(`/painel/fornecedores/${vendorId}`);
  redirect(`/painel/fornecedores/${vendorId}?ok=aceite#riscos`);
}

export async function setRiskOwner(vendorId: string, riskId: string, fd: FormData) {
  if (!UUID.test(vendorId) || !UUID.test(riskId)) redirect("/painel/fornecedores");
  const owner = String(fd.get("risk_owner_id") ?? "");
  if (!UUID.test(owner)) return fail(`/painel/fornecedores/${vendorId}`, "Escolha o dono do risco.");
  const { supabase } = await requireStaff();
  // Reason is required by the database when an existing owner is replaced; it goes to the audit trail.
  const { error } = await supabase
    .from("vendor_risks")
    .update({ risk_owner_id: owner, owner_change_reason: text(fd, "reason", 500) })
    .eq("id", riskId);
  if (error) {
    console.error("[risks] owner", error.message);
    return fail(`/painel/fornecedores/${vendorId}`, friendlyDbError(error.message));
  }
  revalidatePath(`/painel/fornecedores/${vendorId}`);
  redirect(`/painel/fornecedores/${vendorId}?ok=dono#riscos`);
}

export async function setBusinessOwner(vendorId: string, fd: FormData) {
  if (!UUID.test(vendorId)) redirect("/painel/fornecedores");
  const owner = String(fd.get("business_owner_id") ?? "");
  if (!UUID.test(owner)) return fail(`/painel/fornecedores/${vendorId}`, "Escolha o dono de negócio.");
  const { supabase } = await requireStaff();
  const { error } = await supabase
    .from("vendors")
    .update({ business_owner_id: owner, owner_change_reason: text(fd, "reason", 500) })
    .eq("id", vendorId);
  if (error) {
    console.error("[vendors] owner", error.message);
    return fail(`/painel/fornecedores/${vendorId}`, friendlyDbError(error.message));
  }
  revalidatePath(`/painel/fornecedores/${vendorId}`);
  redirect(`/painel/fornecedores/${vendorId}?ok=dono`);
}

/** One signature for one approval level. The database checks role, ownership and segregation of duties. */
export async function signApproval(vendorId: string, acceptanceId: string, level: string, fd: FormData) {
  if (!UUID.test(vendorId) || !UUID.test(acceptanceId) || !["owner", "ciso", "committee"].includes(level)) {
    redirect("/painel/fornecedores");
  }
  const { supabase } = await requireStaff();
  const decision = fd.get("decision") === "aprovado" ? "aprovado" : "rejeitado";
  const { error } = await supabase.from("acceptance_approvals").insert({
    acceptance_id: acceptanceId,
    level,
    decision,
    note: text(fd, "note", 1000),
  });
  if (error) {
    console.error("[acceptance] sign", error.message);
    return fail(`/painel/fornecedores/${vendorId}`, friendlyDbError(error.message));
  }
  revalidatePath(`/painel/fornecedores/${vendorId}`);
  revalidatePath("/painel/aprovacoes");
  redirect(`/painel/fornecedores/${vendorId}?ok=decisao#aceites`);
}

export async function purgeDemo() {
  const { supabase, role } = await requireStaff();
  if (role !== "admin") return fail("/painel/fornecedores", "Somente admin pode limpar os dados de demonstração.");
  const { error } = await supabase.rpc("purge_demo_data");
  if (error) {
    console.error("[vendors] purge", error.message);
    return fail("/painel/fornecedores", friendlyDbError(error.message));
  }
  revalidatePath("/painel/fornecedores");
  redirect("/painel/fornecedores?ok=limpo");
}
