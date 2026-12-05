"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";
import { CRITICALITY, SOLUTION_TYPES, STATUS, TIERING } from "@/lib/vendors/labels";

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

function fail(path: string, message: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}erro=${encodeURIComponent(message)}`);
}

function vendorFields(fd: FormData) {
  const fields: Record<string, unknown> = {
    name: text(fd, "name"),
    synthetic_tax_id: text(fd, "synthetic_tax_id", 18),
    service_category: text(fd, "service_category", 100),
    solution_type: oneOf(fd, "solution_type", SOLUTION_TYPES),
    internal_owner: text(fd, "internal_owner", 120),
    contact_email: text(fd, "contact_email", 200),
    status: oneOf(fd, "status", STATUS) ?? "planejado",
  };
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
  if (!fields.name || !fields.service_category) fail("/painel/fornecedores/novo", "Nome e categoria são obrigatórios.");

  const { data, error } = await supabase
    .from("vendors")
    .insert({ ...fields, is_demo: fd.get("is_demo") === "on", created_by: userId })
    .select("id")
    .single();

  if (error || !data) {
    console.error("[vendors] create", error?.message);
    fail("/painel/fornecedores/novo", friendlyDbError(error?.message));
  }
  revalidatePath("/painel/fornecedores");
  redirect(`/painel/fornecedores/${data.id}?ok=criado`);
}

export async function updateVendor(id: string, fd: FormData) {
  if (!UUID.test(id)) redirect("/painel/fornecedores");
  const { supabase } = await requireStaff();
  const fields = vendorFields(fd);
  if (!fields.name || !fields.service_category) fail(`/painel/fornecedores/${id}/editar`, "Nome e categoria são obrigatórios.");

  const { error } = await supabase.from("vendors").update(fields).eq("id", id);
  if (error) {
    console.error("[vendors] update", error.message);
    fail(`/painel/fornecedores/${id}/editar`, friendlyDbError(error.message));
  }
  revalidatePath(`/painel/fornecedores/${id}`);
  redirect(`/painel/fornecedores/${id}?ok=salvo`);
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
    fail(`/painel/fornecedores/${id}`, friendlyDbError(error.message));
  }
  revalidatePath(`/painel/fornecedores/${id}`);
  redirect(`/painel/fornecedores/${id}?ok=criticidade`);
}

export async function addRisk(vendorId: string, fd: FormData) {
  if (!UUID.test(vendorId)) redirect("/painel/fornecedores");
  const { supabase, userId } = await requireStaff();
  const response = String(fd.get("response") ?? "tratar");
  const { error } = await supabase.from("vendor_risks").insert({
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
    owner_name: text(fd, "owner_name", 120),
    due_date: text(fd, "due_date", 10),
    created_by: userId,
  });
  if (error) {
    console.error("[risks] add", error.message);
    fail(`/painel/fornecedores/${vendorId}`, friendlyDbError(error.message));
  }
  revalidatePath(`/painel/fornecedores/${vendorId}`);
  redirect(`/painel/fornecedores/${vendorId}?ok=risco#riscos`);
}

export async function requestAcceptance(vendorId: string, riskId: string, fd: FormData) {
  if (!UUID.test(vendorId) || !UUID.test(riskId)) redirect("/painel/fornecedores");
  const { supabase } = await requireStaff();
  const { error } = await supabase.from("risk_acceptances").insert({
    risk_id: riskId,
    justification: text(fd, "justification", 2000),
    valid_until: text(fd, "valid_until", 10),
  });
  if (error) {
    console.error("[acceptance] request", error.message);
    fail(`/painel/fornecedores/${vendorId}`, friendlyDbError(error.message));
  }
  revalidatePath(`/painel/fornecedores/${vendorId}`);
  redirect(`/painel/fornecedores/${vendorId}?ok=aceite#riscos`);
}

export async function decideAcceptance(vendorId: string, acceptanceId: string, fd: FormData) {
  if (!UUID.test(vendorId) || !UUID.test(acceptanceId)) redirect("/painel/fornecedores");
  const { supabase } = await requireStaff();
  const decision = fd.get("decision") === "aprovado" ? "aprovado" : "rejeitado";
  const { data, error } = await supabase
    .from("risk_acceptances")
    .update({ status: decision, decision_note: text(fd, "decision_note", 1000) })
    .eq("id", acceptanceId)
    .select("id");
  if (error || !data?.length) {
    console.error("[acceptance] decide", error?.message);
    fail(`/painel/fornecedores/${vendorId}`, friendlyDbError(error?.message ?? "row-level security"));
  }
  revalidatePath(`/painel/fornecedores/${vendorId}`);
  redirect(`/painel/fornecedores/${vendorId}?ok=decisao#riscos`);
}

export async function purgeDemo() {
  const { supabase, role } = await requireStaff();
  if (role !== "admin") fail("/painel/fornecedores", "Somente admin pode limpar os dados de demonstração.");
  const { error } = await supabase.rpc("purge_demo_data");
  if (error) {
    console.error("[vendors] purge", error.message);
    fail("/painel/fornecedores", friendlyDbError(error.message));
  }
  revalidatePath("/painel/fornecedores");
  redirect("/painel/fornecedores?ok=limpo");
}
