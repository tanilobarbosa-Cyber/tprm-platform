import type { SupabaseClient } from "@supabase/supabase-js";
import { TRAIL_SUBJECT, searchOr, trailRange, type TrailFilters } from "@/lib/audit/trail";

/** Linha de audit_log como a tela e o CSV leem. */
export type TrailRow = {
  id: number;
  at: string;
  actor_id: string | null;
  actor_role: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
};

const COLS = "id, at, actor_id, actor_role, action, entity, entity_id, before, after";

/**
 * Consulta da trilha com os filtros da URL (UX-12). A tela e o CSV usam a mesma, para exportar
 * exatamente o que a tela mostra. A RLS de audit_log decide quem lê (admin ou auditor, com MFA).
 */
export function trailQuery(supabase: SupabaseClient, f: TrailFilters, opts: { from: number; to: number; count?: boolean }) {
  const { gte, lt } = trailRange(f);
  let q = supabase
    .from("audit_log")
    .select(COLS, opts.count ? { count: "exact" } : undefined)
    .order("at", { ascending: false })
    .order("id", { ascending: false })
    .range(opts.from, opts.to);
  if (f.entity) q = q.eq("entity", f.entity);
  if (f.subject) q = q.in("entity", TRAIL_SUBJECT[f.subject].entities);
  if (f.record) q = q.eq("entity_id", f.record);
  if (f.action) q = q.eq("action", f.action);
  if (f.actor) q = q.eq("actor_id", f.actor);
  if (f.search) q = q.or(searchOr(f.search));
  if (gte) q = q.gte("at", gte);
  if (lt) q = q.lt("at", lt);
  return q;
}

/** Uma linha só, para o painel ao lado (mesmo que esteja fora da página atual). */
export async function trailRow(supabase: SupabaseClient, id: number): Promise<TrailRow | null> {
  const { data } = await supabase.from("audit_log").select(COLS).eq("id", id).maybeSingle();
  return (data as TrailRow | null) ?? null;
}

/**
 * Linhas da trilha em lotes de 1.000 (limite de linhas por consulta da API do Supabase), até `max`.
 * Sem isso o CSV parava em 1.000 linhas sem avisar (achado da homologação da UX-12).
 */
export async function trailAll(
  supabase: SupabaseClient,
  f: TrailFilters,
  max: number,
): Promise<{ rows: TrailRow[]; error: string | null; truncated: boolean }> {
  const LOTE = 1000;
  const rows: TrailRow[] = [];
  for (let from = 0; from < max; from += LOTE) {
    const to = Math.min(from + LOTE, max) - 1;
    const { data, error } = await trailQuery(supabase, f, { from, to });
    if (error) return { rows, error: error.message, truncated: false };
    const lote = (data ?? []) as TrailRow[];
    rows.push(...lote);
    if (lote.length < to - from + 1) return { rows, error: null, truncated: false };
  }
  // Chegou no máximo: confere se ainda havia linha depois dele.
  const { data: mais } = await trailQuery(supabase, f, { from: max, to: max });
  return { rows, error: null, truncated: (mais ?? []).length > 0 };
}

/** Nome dos contatos de fornecedor que agiram pelo portal (a RLS de vendor_contacts vale). */
export async function contactNames(supabase: SupabaseClient, ids: string[]): Promise<Map<string, string>> {
  const uniq = [...new Set(ids)].filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 500);
  if (uniq.length === 0) return new Map();
  const { data } = await supabase.from("vendor_contacts").select("user_id, name").in("user_id", uniq);
  return new Map(((data ?? []) as { user_id: string; name: string }[]).filter((c) => c.user_id).map((c) => [c.user_id, c.name]));
}

/** Nomes dos fornecedores das linhas (a RLS de vendors vale para quem lê). */
export async function vendorNames(supabase: SupabaseClient, ids: string[]): Promise<Map<string, string>> {
  const uniq = [...new Set(ids)].filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 500);
  if (uniq.length === 0) return new Map();
  const { data } = await supabase.from("vendors").select("id, name").in("id", uniq);
  return new Map(((data ?? []) as { id: string; name: string }[]).map((v) => [v.id, v.name]));
}
