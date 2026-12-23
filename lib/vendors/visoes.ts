// Visões da lista de fornecedores (UX-16b, item 40, página 13 do desenho).
//
// Uma visão é só um conjunto de filtros na URL. As prontas valem para todo mundo; as salvas
// são da própria pessoa (tabela saved_views, migração 087) e guardam só o texto dos filtros,
// nunca dado de fornecedor. Quem abre a visão continua vendo só o que a RLS deixa.

export const FILTROS = ["q", "tier", "area", "status", "critico", "dono", "reavaliar"] as const;
export type Filtro = (typeof FILTROS)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALIDOS: Record<Exclude<Filtro, "q" | "status">, (v: string) => boolean> = {
  tier: (v) => ["1", "2", "3"].includes(v),
  area: (v) => v === "sem" || UUID.test(v),
  critico: (v) => v === "1",
  dono: (v) => v === "pendente",
  reavaliar: (v) => v === "60",
};

export type Visao = { id: string; nome: string; query: string; salva: boolean };

/** Visões prontas do desenho: as mesmas para toda a equipe. */
export const VISOES_PRONTAS: Visao[] = [
  { id: "todos", nome: "Todos", query: "", salva: false },
  { id: "criticos", nome: "Críticos", query: "critico=1", salva: false },
  { id: "reavaliar", nome: "Reavaliar em 60 dias", query: "reavaliar=60", salva: false },
];

/**
 * Filtros da URL em forma canônica (ordem fixa, só chaves e valores conhecidos), para comparar
 * visões e para gravar. Bate com a check saved_views_query_check do banco.
 */
export function filtrosCanonicos(sp: Record<string, string | string[] | undefined>, status: readonly string[]): string {
  const partes: string[] = [];
  for (const k of FILTROS) {
    const bruto = sp[k];
    const v = (Array.isArray(bruto) ? bruto[0] : bruto ?? "").trim();
    if (!v) continue;
    if (k === "q") {
      // Sem os caracteres que o encodeURIComponent deixa passar e a check do banco recusa.
      const limpo = v.replace(/[!*'()]/g, "").slice(0, 40).trim();
      if (limpo) partes.push(`q=${encodeURIComponent(limpo)}`);
    } else if (k === "status") {
      if (status.includes(v)) partes.push(`status=${v}`);
    } else if (VALIDOS[k](v)) {
      partes.push(`${k}=${v}`);
    }
  }
  return partes.join("&");
}

/** Qual aba fica marcada: a visão cujos filtros são exatamente os da URL. */
export function visaoAtiva(query: string, visoes: Visao[]): Visao | undefined {
  return visoes.find((v) => v.query === query);
}

/** Ações em lote aceitam no máximo este número de fornecedores por vez. */
export const LOTE_MAX = 25;

/** Ids marcados no formulário do lote: só UUID, sem repetição. A ação recusa mais que LOTE_MAX. */
export function idsDoLote(valores: unknown[]): string[] {
  return Array.from(new Set(valores.map(String).filter((v) => UUID.test(v))));
}
