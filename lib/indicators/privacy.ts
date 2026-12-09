/**
 * Indicadores de Privacidade (migração 043; proposta em docs/propostas/indicadores-privacidade.md).
 * O cálculo, o escopo por papel e a faixa vêm do banco (privacy_indicators). Aqui só rótulos,
 * agrupamento e formatação. Esconder a lista na tela não é o controle: o banco recusa.
 */

export type IndicatorStatus = "verde" | "amarelo" | "vermelho" | "acompanhar" | "sem_dados";

export type IndicatorRow = {
  code: string;
  name: string;
  unit: "contagem" | "percentual" | "dias";
  direction: "max" | "min" | "info";
  value: number | null;
  denominator: number | null;
  critical_value: number | null;
  target: number | null;
  target_critical: number | null;
  status: IndicatorStatus;
  formula_version: number;
  ref_date: string;
  scope: "empresa" | "minhas_areas";
};

/** Migração 043, privacy_indicator_detail(): CISO e comitê veem só números (decisão de 09/12/2026). */
export const INDICATOR_DETAIL_READERS = ["admin", "analyst", "dpo", "risk_owner", "visitante"] as const;

export const canSeeIndicatorDetail = (role: string | null | undefined) =>
  !!role && (INDICATOR_DETAIL_READERS as readonly string[]).includes(role);

/** Blocos da seção 4 da proposta. */
export const PRIVACY_BLOCKS = [
  { id: "inventario", title: "Inventário", hint: "O ROPA está completo, coerente e atualizado?", codes: ["PRIV-01", "PRIV-04", "PRIV-05", "PRIV-06", "PRIV-07"] },
  { id: "risco-titular", title: "Risco ao titular", hint: "O alto risco é triado, relatado e mantido dentro do apetite?", codes: ["PRIV-02", "PRIV-03", "PRIV-08", "PRIV-10"] },
  { id: "terceiros", title: "Terceiros", hint: "Quem trata dado pessoal em nosso nome foi avaliado?", codes: ["PRIV-09"] },
] as const;

/** Pergunta que cada indicador responde (objetivo da ficha, ISO/IEC 27004). */
export const PRIVACY_OBJECTIVE: Record<string, string> = {
  "PRIV-01": "Operações com base que depende de prova fora do ROPA (legítimo interesse, consentimento).",
  "PRIV-02": "Operações vivas sem triagem de RIPD concluída.",
  "PRIV-03": "Triagens de alto risco com o risco aberto há mais de 90 dias, sem RIPD.",
  "PRIV-04": "Fornecedores operadores que não aparecem em nenhuma operação do ROPA.",
  "PRIV-05": "Fornecedores com dado pessoal e papel no tratamento não classificado.",
  "PRIV-06": "Fornecedores em operação com dado sensível, mas fora do tier de dado sensível.",
  "PRIV-07": "Operações sem revisão nos últimos 12 meses.",
  "PRIV-08": "Riscos de privacidade acima do apetite, sem aceite válido.",
  "PRIV-09": "Operadores no ROPA sem decisão vigente ou com reavaliação vencida.",
  "PRIV-10": "Mediana de dias entre abrir e concluir a triagem (últimos 90 dias).",
};

export const STATUS_LABEL: Record<IndicatorStatus, { label: string; tone: "success" | "warning" | "danger" | "outline" }> = {
  verde: { label: "Dentro da meta", tone: "success" },
  amarelo: { label: "Fora da meta", tone: "warning" },
  vermelho: { label: "Crítico fora da meta", tone: "danger" },
  acompanhar: { label: "Acompanhar", tone: "outline" },
  sem_dados: { label: "Sem dados", tone: "outline" },
};

const num = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

/** Valor principal do cartão. Percentual mostra também "x de y". */
export function formatValue(r: Pick<IndicatorRow, "unit" | "value" | "denominator">): { main: string; sub?: string } {
  if (r.value === null || r.value === undefined) return { main: "—" };
  if (r.unit === "percentual") {
    if (!r.denominator) return { main: "—", sub: "nada a medir" };
    return { main: `${num((100 * r.value) / r.denominator)}%`, sub: `${num(r.value)} de ${num(r.denominator)}` };
  }
  if (r.unit === "dias") return { main: `${num(r.value)} dias`, sub: r.denominator ? `${num(r.denominator)} triagens` : undefined };
  return { main: num(r.value), sub: r.denominator ? `de ${num(r.denominator)}` : undefined };
}

/** Texto da meta, como na ficha. */
export function formatTarget(r: Pick<IndicatorRow, "unit" | "direction" | "target" | "target_critical">): string {
  if (r.direction === "info") return "Informativo";
  const unit = r.unit === "percentual" ? "%" : r.unit === "dias" ? " dias" : "";
  const op = r.direction === "max" ? "≤" : "≥";
  const main = `${op} ${num(r.target ?? 0)}${unit}`;
  return r.target_critical === null || r.target_critical === undefined ? main : `${main}; crítico ${op} ${num(r.target_critical)}`;
}

/** CSV dos números (sem itens). Separador ";" e vírgula decimal, para abrir direto no Excel em pt-BR. */
export function indicatorsCsv(rows: IndicatorRow[]): string {
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? "" : typeof v === "number" ? String(v).replace(".", ",") : String(v);
    // Injeção de fórmula: texto que começa com = + - @ vira texto literal no Excel.
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ["codigo", "indicador", "unidade", "valor", "denominador", "recorte_critico", "meta", "meta_critico", "faixa", "versao_formula", "data_referencia", "escopo"];
  const lines = rows.map((r) =>
    [r.code, r.name, r.unit, r.value, r.denominator, r.critical_value, r.target, r.target_critical, r.status, r.formula_version, r.ref_date, r.scope].map(cell).join(";"),
  );
  return [head.join(";"), ...lines].join("\r\n") + "\r\n";
}
