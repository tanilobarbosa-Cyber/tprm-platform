import type { SupabaseClient } from "@supabase/supabase-js";
import type { AreaSnapshot } from "./catalog";

/** Teto de linhas por resposta da API (max_rows em supabase/config.jsonc). */
const LOTE = 1000;
const MAX_LOTES = 20;

/**
 * Medidas diárias desde `desde`, em lotes. Com uma medida por dia garantida (110), a série por área passa
 * de 1.000 linhas, e a API cortaria sem avisar os dias mais recentes. A RLS decide quais áreas a pessoa lê.
 */
export async function lerFotos(supabase: SupabaseClient, porArea: boolean, desde: string, code?: string): Promise<AreaSnapshot[]> {
  const out: AreaSnapshot[] = [];
  for (let i = 0; i < MAX_LOTES; i++) {
    let q = supabase
      .from(porArea ? "indicator_area_snapshots" : "indicator_snapshots")
      .select(`code, ref_date, value, denominator, formula_version${porArea ? ", area_id" : ""}`)
      .gte("ref_date", desde);
    if (code) q = q.eq("code", code);
    const { data, error } = await q.order("ref_date", { ascending: false }).order("id").range(i * LOTE, (i + 1) * LOTE - 1);
    if (error) break;
    out.push(...((data ?? []) as unknown as AreaSnapshot[]));
    if ((data ?? []).length < LOTE) break;
  }
  return out;
}
