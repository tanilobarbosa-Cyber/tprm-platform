import type { SupabaseClient } from "@supabase/supabase-js";
import { canSeeRipd } from "@/lib/privacy/ripd";
import { situacaoTriagem, transferenciaPendente, type OperacaoLista } from "@/lib/privacy/ropa-lista";
import type { LEGAL_BASES } from "@/lib/privacy/ropa";

export type LinhaRopa = OperacaoLista & {
  id: string;
  code: string;
  name: string;
  legal_basis: keyof typeof LEGAL_BASES;
  international_transfer: boolean | null;
  transfer_country_codes: string[] | null;
  transfer_mechanism: string | null;
  area: string | null;
  terceiros: { vendor_id: string; name: string }[];
};

type Row = Omit<LinhaRopa, "area" | "terceiros" | "triagem" | "transferenciaPendente"> & {
  material_changed_at: string | null;
  business_areas: { name: string } | null;
  processing_activity_vendors: { vendor_id: string; ended_at: string | null; vendors: { name: string } | null }[];
};

/**
 * Operações da lista (tela e CSV). A RLS decide as linhas (gestor de risco: só a área dele).
 * A situação da triagem só vem para quem lê triagens; para os demais fica null e a tela não
 * mostra "falta a triagem" que ela não pode conferir.
 */
export async function carregarOperacoes(supabase: SupabaseClient, role: string | null): Promise<LinhaRopa[]> {
  const [{ data }, { data: tri }] = await Promise.all([
    supabase
      .from("processing_activities")
      .select(
        "id, code, name, legal_basis, has_sensitive, has_children, international_transfer, transfer_country_codes, transfer_mechanism, material_changed_at, status, reviewed_at, business_areas(name), processing_activity_vendors(vendor_id, ended_at, vendors(name))",
      )
      .order("code"),
    canSeeRipd(role) ? supabase.from("ripd_screenings").select("activity_id, status, concluded_at") : Promise.resolve({ data: null }),
  ]);
  const triagens = new Map<string, { status: string; concluded_at: string | null }[]>();
  for (const t of (tri ?? []) as { activity_id: string; status: string; concluded_at: string | null }[]) {
    triagens.set(t.activity_id, [...(triagens.get(t.activity_id) ?? []), t]);
  }
  return ((data ?? []) as unknown as Row[]).map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    legal_basis: r.legal_basis,
    has_sensitive: r.has_sensitive,
    has_children: r.has_children,
    international_transfer: r.international_transfer,
    transfer_country_codes: r.transfer_country_codes,
    transfer_mechanism: r.transfer_mechanism,
    transferenciaPendente: transferenciaPendente(r),
    status: r.status,
    reviewed_at: r.reviewed_at,
    area: r.business_areas?.name ?? null,
    // Vínculo encerrado (037) fica no histórico da operação, não na lista.
    terceiros: r.processing_activity_vendors
      .filter((l) => !l.ended_at)
      .map((l) => ({ vendor_id: l.vendor_id, name: l.vendors?.name ?? "Fornecedor" })),
    triagem: tri ? situacaoTriagem(r.material_changed_at, triagens.get(r.id) ?? []) : null,
  }));
}
