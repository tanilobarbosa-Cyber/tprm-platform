// Lista de fornecedores (UX-16b): os filtros valem igual na tela e no CSV, para o arquivo
// trazer exatamente o que a pessoa está vendo. A RLS continua limitando ao escopo dela.

import { padraoSemAcento } from "../texto.ts";

/** Data limite da visão "Reavaliar em 60 dias" (inclui as vencidas). */
export function limiteReavaliacao(hojeISO: string, dias = 60): string {
  const d = new Date(`${hojeISO}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** O mínimo do construtor de consulta do Supabase que os filtros usam. */
interface Filtravel {
  filter(col: string, op: string, v: string): Filtravel;
  eq(col: string, v: unknown): Filtravel;
  is(col: string, v: null): Filtravel;
  or(f: string): Filtravel;
  lte(col: string, v: string): Filtravel;
}

export const VENDOR_SELECT =
  "id, name, service_category, tier, status, is_critical, critical_suggested, next_review_at, is_demo, business_owner_id, owner_transferred_at, area_id, business_areas(name), vendor_risks(residual_score, status), vendor_contacts(email, active)";

// Genérico sem restrição de propósito: o tipo do construtor do Supabase é fundo demais para o
// TypeScript conferir contra a interface; a função devolve o mesmo construtor que recebeu.
export function aplicarFiltros<T>(query: T, sp: Record<string, string | undefined>, status: readonly string[], hoje: string): T {
  let q = query as unknown as Filtravel;
  const busca = (sp.q ?? "").trim().slice(0, 100);
  if (busca) q = q.filter("name", "imatch", padraoSemAcento(busca)); // sem acento (item 105)
  if (sp.tier && ["1", "2", "3"].includes(sp.tier)) q = q.eq("tier", Number(sp.tier));
  if (sp.status && status.includes(sp.status)) q = q.eq("status", sp.status);
  if (sp.critico === "1") q = q.eq("is_critical", true);
  if (sp.area && UUID.test(sp.area)) q = q.eq("area_id", sp.area);
  if (sp.area === "sem") q = q.is("area_id", null);
  if (sp.dono === "pendente") q = q.or("business_owner_id.is.null,owner_transferred_at.not.is.null");
  // "Reavaliar em 60 dias" inclui as já vencidas: as duas pedem ação agora.
  if (sp.reavaliar === "60") q = q.lte("next_review_at", limiteReavaliacao(hoje));
  return q as unknown as T;
}

/** Ids marcados para exportar (?ids=a,b,c): só UUID, até 200. */
export function idsDaUrl(v: string | undefined): string[] {
  return Array.from(new Set((v ?? "").split(",").filter((x) => UUID.test(x)))).slice(0, 200);
}

export type LinhaCsv = {
  name: string;
  service_category: string;
  area: string | null;
  tier: number | null;
  status: string;
  is_critical: boolean;
  maior_risco: number;
  riscos_abertos: number;
  next_review_at: string | null;
  dono: string | null;
};

/** CSV com ";" (o BOM fica com a rota). Texto livre que começa com = + - @ vira texto literal (injeção de CSV). */
export function fornecedoresCsv(linhas: LinhaCsv[], statusLabel: Record<string, string>, fmtDia: (d: string) => string): string {
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ["fornecedor", "categoria", "area", "tier", "situacao", "critico", "riscos_abertos", "maior_risco_residual", "reavaliacao", "dono_de_negocio"];
  const rows = linhas.map((l) =>
    [
      l.name,
      l.service_category,
      l.area ?? "",
      l.tier ? `Tier ${l.tier}` : "sem tiering",
      statusLabel[l.status] ?? l.status,
      l.is_critical ? "sim" : "não",
      l.riscos_abertos,
      l.maior_risco || "",
      l.next_review_at ? fmtDia(l.next_review_at) : "",
      l.dono ?? "",
    ]
      .map(cell)
      .join(";"),
  );
  return [head.join(";"), ...rows].join("\r\n") + "\r\n";
}
