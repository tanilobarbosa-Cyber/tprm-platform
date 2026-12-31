import type { SupabaseClient } from "@supabase/supabase-js";
import { faltaRisco, montar, type AcaoDoAchado, type AchadoAberto, type LinhaAchado } from "@/lib/vendors/achados";

type Um<T> = T | T[] | null;
type Row = Omit<AchadoAberto, "vendor_name" | "sem_risco"> & {
  vendors: Um<{ name: string }>;
  risk_waiver_reason: string | null;
  finding_risks: { vendor_risks: Um<{ status: string }> }[] | null;
};
const um = <T,>(x: Um<T>): T | null => (Array.isArray(x) ? (x[0] ?? null) : x);

/**
 * Carrega os achados abertos e as ações ligadas a eles com a sessão da pessoa (a RLS limita ao
 * escopo dela) e monta as linhas da tela e do CSV. Até 1.000 achados: acima disso a tela avisa.
 */
export async function carregarAchados(
  supabase: SupabaseClient,
  ctx: { userId: string; role: string | null; hoje: string },
): Promise<{ linhas: LinhaAchado[]; truncado: boolean; erro: boolean }> {
  const LIMITE = 1000;
  const { data, error } = await supabase
    .from("findings")
    .select("id, vendor_id, title, severity, status, due_date, owner_id, risk_waiver_reason, vendors(name), finding_risks(vendor_risks(status))")
    .in("status", ["aberto", "em_tratamento"])
    .order("due_date", { ascending: true })
    .limit(LIMITE);
  if (error) console.error("[achados] list", error.message);
  const achados = ((data ?? []) as unknown as Row[]).map(({ vendors, finding_risks, risk_waiver_reason, ...f }) => ({
    ...f,
    vendor_name: um(vendors)?.name ?? "Fornecedor",
    sem_risco: faltaRisco({ severity: f.severity, risk_waiver_reason, riscos: (finding_risks ?? []).map((x) => um(x.vendor_risks)?.status) }),
  }));

  const ids = achados.map((f) => f.id);
  const [{ data: aData, error: aErr }, { data: members }] = await Promise.all([
    ids.length
      ? supabase
          .from("remediation_actions")
          .select("id, finding_id, owner_party, owner_id, status, due_date, submitted_by")
          .in("finding_id", ids)
          .in("status", ["aberta", "em_andamento", "aguardando_validacao"])
      : Promise.resolve({ data: [], error: null }),
    supabase.rpc("list_members"),
  ]);
  if (aErr) console.error("[achados] actions", aErr.message);
  const nomes = new Map(((members ?? []) as { user_id: string; display_name: string }[]).map((m) => [m.user_id, m.display_name]));

  return {
    linhas: montar(achados, (aData ?? []) as AcaoDoAchado[], { ...ctx, nome: (id) => (id ? (nomes.get(id) ?? null) : null) }),
    truncado: achados.length >= LIMITE,
    erro: !!error || !!aErr,
  };
}
