"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { redirectWithError } from "@/lib/flash";
import { collectExternalFacts } from "@/lib/external/scan";
import { normalizeDomain } from "@/lib/external/rules";
import { isDemoMode } from "@/lib/demo-mode";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function go(path: string, kind: "erro" | "ok", msg: string): Promise<never> {
  if (kind === "erro") return redirectWithError(path, msg);
  redirect(`${path}?ok=${encodeURIComponent(msg)}`);
}

export async function setVendorDomain(vendorId: string, fd: FormData) {
  if (!UUID.test(vendorId)) redirect("/painel/fornecedores");
  const back = `/painel/fornecedores/${vendorId}/rating-externo`;
  const raw = String(fd.get("domain") ?? "").slice(0, 300);
  const domain = raw.trim() ? normalizeDomain(raw) : null;
  if (raw.trim() && !domain) return go(back, "erro", "Domínio inválido. Use só o nome, por exemplo fornecedor.com.br.");
  const { supabase } = await requireStaff();
  const { error } = await supabase.from("vendors").update({ domain }).eq("id", vendorId);
  if (error) return go(back, "erro", friendlyDbError(error.message));
  revalidatePath(back);
  return go(back, "ok", "dominio");
}

/** Collects public facts and stores them; the database computes the score. */
export async function runExternalScan(vendorId: string) {
  if (!UUID.test(vendorId)) redirect("/painel/fornecedores");
  const back = `/painel/fornecedores/${vendorId}/rating-externo`;
  const { supabase, role } = await requireStaff();
  // Checked BEFORE any outbound call: the database would refuse the write anyway,
  // but the scan (DNS, TLS, crt.sh) would already have run, with no rate limit.
  // Same roles as record_external_scan (migration 017): only analyst and admin (5.0a, G-06).
  if (isDemoMode() || role === "visitante") {
    return go(back, "erro", "Rating externo desativado na demo (somente leitura)");
  }
  if (role !== "analyst" && role !== "admin") {
    return go(back, "erro", "Somente analista ou admin roda a nota externa");
  }
  const { data: v } = await supabase.from("vendors").select("domain").eq("id", vendorId).maybeSingle();
  if (!v?.domain) return go(back, "erro", "Cadastre o domínio do fornecedor antes de rodar o rating externo");
  // Fail fast on the rate limit before calling third-party services.
  const { data: recent } = await supabase
    .from("external_scans")
    .select("id")
    .eq("vendor_id", vendorId)
    .gt("scanned_at", new Date(Date.now() - 10 * 60_000).toISOString())
    .limit(1);
  if (recent?.length) return go(back, "erro", "Aguarde 10 minutos entre duas análises do mesmo fornecedor");
  const facts = await collectExternalFacts(v.domain);
  const { error } = await supabase.rpc("record_external_scan", { p_vendor: vendorId, p_domain: v.domain, p_facts: facts });
  if (error) {
    console.error("[external] record", error.message);
    return go(back, "erro", friendlyDbError(error.message));
  }
  revalidatePath(back);
  return go(back, "ok", "nota_externa");
}
