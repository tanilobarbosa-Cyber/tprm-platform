/**
 * Catálogo dos indicadores (proposta em docs/propostas/indicadores-privacidade.md):
 * Privacidade (migração 043, privacy_indicators) e TPRM e Riscos do núcleo (migração 045,
 * tprm_risk_indicators). O cálculo, o escopo por papel e a faixa vêm do banco. Aqui só rótulos,
 * agrupamento e formatação. Esconder a lista na tela não é o controle: o banco recusa.
 */

export type IndicatorStatus = "verde" | "amarelo" | "vermelho" | "acompanhar" | "sem_dados";

export type IndicatorGroup = "privacidade" | "tprm" | "riscos";

export type IndicatorRow = {
  code: string;
  grp?: IndicatorGroup;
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
export const INDICATOR_DETAIL_READERS = ["admin", "analyst", "dpo", "risk_owner", "visitante", "auditor"] as const;

export const canSeeIndicatorDetail = (role: string | null | undefined) =>
  !!role && (INDICATOR_DETAIL_READERS as readonly string[]).includes(role);

/** Grupo pelo prefixo do código. */
export const groupOf = (code: string): IndicatorGroup =>
  code.startsWith("PRIV-") ? "privacidade" : code.startsWith("TPRM-") ? "tprm" : "riscos";

/** Código válido na URL do detalhe. */
export const INDICATOR_CODE = /^(PRIV|TPRM|RISK)-(0[1-9]|1[01])$/;

/**
 * Quem vê a lista de itens. Privacidade: só os papéis da 043. TPRM e Riscos: todo membro, porque
 * CISO e comitê já leem fornecedores e riscos (seção 6 da proposta; a 045 só exige is_member()).
 */
export const canSeeDetail = (code: string, role: string | null | undefined) =>
  groupOf(code) === "privacidade" ? canSeeIndicatorDetail(role) : !!role;

/** Blocos da seção 4 da proposta. */
export const PRIVACY_BLOCKS = [
  { id: "inventario", title: "Inventário", hint: "O ROPA está completo, coerente e atualizado?", codes: ["PRIV-01", "PRIV-04", "PRIV-05", "PRIV-06", "PRIV-07"] },
  { id: "risco-titular", title: "Risco ao titular", hint: "O alto risco é triado, relatado e mantido dentro do apetite?", codes: ["PRIV-02", "PRIV-03", "PRIV-08", "PRIV-10"] },
  { id: "terceiros", title: "Terceiros", hint: "Quem trata dado pessoal em nosso nome foi avaliado?", codes: ["PRIV-09"] },
] as const;

/** Blocos de TPRM (seção 5.2 da proposta). */
export const TPRM_BLOCKS = [
  { id: "tprm-cobertura", title: "Cobertura e dono", hint: "Quem pode parar o negócio foi avaliado, tem dono e é reavaliado no prazo?", codes: ["TPRM-01", "TPRM-02", "TPRM-04"] },
  { id: "tprm-exposicao", title: "Exposição", hint: "Algum terceiro carrega risco além do aceito ou sem saída?", codes: ["TPRM-03", "TPRM-05", "TPRM-06"] },
  { id: "tprm-ciclo", title: "Ciclo de vida e governança", hint: "Saída, exceções e prazo da decisão estão sob controle?", codes: ["TPRM-07", "TPRM-08", "TPRM-09", "TPRM-10", "TPRM-11"] },
] as const;

/** Blocos de Riscos do núcleo (seção 5.3 da proposta). */
export const RISK_BLOCKS = [
  { id: "riscos-avaliacao", title: "Avaliação e dono", hint: "Todo risco que importa é avaliado no ciclo e tem quem responda?", codes: ["RISK-01", "RISK-04", "RISK-05", "RISK-10"] },
  { id: "riscos-exposicao", title: "Exposição e tratamento", hint: "Quanto risco passa do apetite e o tratamento chega no prazo?", codes: ["RISK-03", "RISK-08", "RISK-02"] },
  { id: "riscos-aceite", title: "Aceite e controles", hint: "Os aceites respeitam a alçada e a validade, e os controles funcionam?", codes: ["RISK-06", "RISK-09", "RISK-07"] },
] as const;

/** Grupos da página, na ordem em que aparecem. */
export const INDICATOR_GROUPS = [
  { id: "privacidade", title: "Privacidade", blocks: PRIVACY_BLOCKS },
  { id: "tprm", title: "TPRM", blocks: TPRM_BLOCKS },
  { id: "riscos", title: "Riscos (núcleo)", blocks: RISK_BLOCKS },
] as const;

/** Pergunta que cada indicador responde (objetivo da ficha, ISO/IEC 27004). */
export const INDICATOR_OBJECTIVE: Record<string, string> = {
  "PRIV-01": "Operações com legítimo interesse sem referência ao teste de balanceamento, ou com consentimento sem registro de coleta e revogação (v2, meta 0).",
  "PRIV-02": "Operações vivas sem triagem de RIPD concluída, ou que mudaram depois dela.",
  "PRIV-03": "Triagens de alto risco com o risco aberto há mais de 90 dias, sem RIPD.",
  "PRIV-04": "Fornecedores operadores que não aparecem em nenhuma operação do ROPA.",
  "PRIV-05": "Fornecedores com dado pessoal e papel no tratamento não classificado.",
  "PRIV-06": "Fornecedores em operação com dado sensível, mas fora do tier de dado sensível.",
  "PRIV-07": "Operações sem revisão nos últimos 12 meses.",
  "PRIV-08": "Riscos de privacidade acima do apetite, sem aceite válido.",
  "PRIV-09": "Operadores no ROPA sem decisão vigente ou com reavaliação vencida.",
  "PRIV-10": "Mediana de dias entre abrir e concluir a triagem (últimos 90 dias).",
  "TPRM-01": "Fornecedores críticos ou Tier 1 com decisão vigente.",
  "TPRM-02": "Fornecedores ativos com a reavaliação dentro do prazo.",
  "TPRM-03": "Fornecedores com pelo menos um risco acima do apetite, sem aceite válido.",
  "TPRM-04": "Fornecedores críticos sem dono do negócio ativo.",
  "TPRM-05": "Críticos sem alternativa (ou difíceis de trocar) e sem plano de saída.",
  "TPRM-06": "Achados críticos e altos abertos com prazo vencido.",
  "TPRM-07": "Fornecedores em offboarding que ainda têm risco aberto.",
  "TPRM-08": "Sentinela: fornecedor encerrado com risco aberto (o app barra; só o SQL Editor passa).",
  "TPRM-09": "Aprovações por exceção vencidas sem nova decisão.",
  "TPRM-10": "Mediana de dias entre abrir a avaliação e a decisão entrar em vigor (últimos 90 dias).",
  "TPRM-11": "Modelo do scorecard vigente sem revisão do comitê (versão nova ou revisão sem mudança) há mais de 12 meses.",
  "RISK-01": "Riscos altos e críticos com a revisão em dia.",
  "RISK-02": "Ações concluídas dentro do prazo, contra as concluídas em 90 dias mais as vencidas em aberto.",
  "RISK-03": "Riscos abertos acima do apetite da categoria, sem aceite válido.",
  "RISK-04": "Riscos abertos há mais de 30 dias sem revisão nem alvo (aproximação).",
  "RISK-05": "Riscos abertos sem dono ativo.",
  "RISK-06": "Sentinela: aceite aprovado sem todas as assinaturas, sem alçada registrada ou autoaprovado.",
  "RISK-07": "Controles críticos com falha no teste. A fonte ainda não existe: pede o vínculo risco x controle e o teste de controle.",
  "RISK-08": "Riscos altos e críticos sem controle descrito e com residual igual ao inerente (aproximação).",
  "RISK-09": "Riscos ainda marcados como aceitos sem aceite válido hoje.",
  "RISK-10": "Áreas com operação, fornecedor ou triagem e sem gestor ativo.",
};

/** O que a amostra conta nos indicadores em dias. */
const DAYS_SAMPLE: Record<string, [string, string]> = { "PRIV-10": ["triagem", "triagens"], "TPRM-10": ["decisão", "decisões"] };
const sample = (code: string | undefined, n: number) => {
  const [one, many] = DAYS_SAMPLE[code ?? ""] ?? ["item", "itens"];
  return `${num(n)} ${n === 1 ? one : many}`;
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
export function formatValue(r: Pick<IndicatorRow, "unit" | "value" | "denominator"> & { code?: string }): { main: string; sub?: string } {
  if (r.value === null || r.value === undefined) return { main: "—" };
  if (r.unit === "percentual") {
    if (!r.denominator) return { main: "—", sub: "nada a medir" };
    return { main: `${num((100 * r.value) / r.denominator)}%`, sub: `${num(r.value)} de ${num(r.denominator)}` };
  }
  if (r.unit === "dias") return { main: `${num(r.value)} dias`, sub: r.denominator ? sample(r.code, r.denominator) : undefined };
  return { main: num(r.value), sub: r.denominator ? `de ${num(r.denominator)}` : undefined };
}

/**
 * Texto da meta, como na ficha. O recorte crítico sempre conta itens críticos fora da meta (043 e
 * 045), então o limite dele é sempre "≤", mesmo quando o indicador principal é "≥" (ex.: TPRM-01).
 */
export function formatTarget(r: Pick<IndicatorRow, "unit" | "direction" | "target" | "target_critical">): string {
  if (r.direction === "info") return "Informativo";
  const unit = r.unit === "percentual" ? "%" : r.unit === "dias" ? " dias" : "";
  const op = r.direction === "max" ? "≤" : "≥";
  const main = `${op} ${num(r.target ?? 0)}${unit}`;
  return r.target_critical === null || r.target_critical === undefined ? main : `${main}; crítico fora ≤ ${num(r.target_critical)}`;
}

/** CSV dos números (sem itens). Separador ";" e vírgula decimal, para abrir direto no Excel em pt-BR. */
export function indicatorsCsv(rows: IndicatorRow[]): string {
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? "" : typeof v === "number" ? String(v).replace(".", ",") : String(v);
    // Injeção de fórmula: texto que começa com = + - @ vira texto literal no Excel.
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ["grupo", "codigo", "indicador", "unidade", "valor", "denominador", "recorte_critico", "meta", "meta_critico", "faixa", "versao_formula", "data_referencia", "escopo"];
  const lines = rows.map((r) =>
    [groupOf(r.code), r.code, r.name, r.unit, r.value, r.denominator, r.critical_value, r.target, r.target_critical, r.status, r.formula_version, r.ref_date, r.scope].map(cell).join(";"),
  );
  return [head.join(";"), ...lines].join("\r\n") + "\r\n";
}

// ---------------------------------------------------------------------------------------------
// Redesenho aprovado em 16/12/2026 (docs/propostas/indicadores-redesenho.md): resumo, ordem por
// gravidade e tendência. Tudo aqui só reorganiza o que o banco já devolveu; nada recalcula faixa.

/** Medida comparável com a meta: percentual vira 0 a 100; contagem e dias ficam como estão. */
export function measure(r: Pick<IndicatorRow, "unit" | "value" | "denominator">): number | null {
  if (r.value === null || r.value === undefined) return null;
  if (r.unit === "percentual") return r.denominator ? (100 * r.value) / r.denominator : null;
  return r.value;
}

/** Quanto o indicador está além da meta (0 = dentro). Serve só para ordenar. */
export function distanceFromTarget(r: IndicatorRow): number {
  const m = measure(r);
  if (m === null || r.target === null || r.direction === "info") return 0;
  const gap = r.direction === "max" ? m - r.target : r.target - m;
  return Math.max(0, gap) / Math.max(Math.abs(r.target), 1);
}

const STATUS_RANK: Record<IndicatorStatus, number> = { vermelho: 0, amarelo: 1, sem_dados: 2, acompanhar: 3, verde: 4 };

/** Mais grave primeiro: faixa, depois itens críticos fora da meta, depois distância da meta. */
export function bySeverity(a: IndicatorRow, b: IndicatorRow): number {
  return (
    STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
    (b.critical_value ?? 0) - (a.critical_value ?? 0) ||
    distanceFromTarget(b) - distanceFromTarget(a) ||
    a.code.localeCompare(b.code)
  );
}

/** Fora da meta = amarelo ou vermelho. Medidos = tudo que não é informativo nem sem dados. */
export const isOff = (r: IndicatorRow) => r.status === "vermelho" || r.status === "amarelo";
export const isMeasured = (r: IndicatorRow) => r.status !== "acompanhar" && r.status !== "sem_dados";

export type GroupSummary = { red: number; amber: number; green: number; other: number };

export function summarize(rows: IndicatorRow[]): GroupSummary {
  return {
    red: rows.filter((r) => r.status === "vermelho").length,
    amber: rows.filter((r) => r.status === "amarelo").length,
    green: rows.filter((r) => r.status === "verde").length,
    other: rows.filter((r) => !isMeasured(r)).length,
  };
}

export type Snapshot = { code: string; ref_date: string; value: number | null; denominator: number | null; formula_version?: number };
export type Trend = { label: "Melhorando" | "Piorando" | "Estável" | "Poucos dias"; values: number[] };

/**
 * Tendência pela foto diária (append-only, 043). Compara a primeira e a última medida da janela;
 * "melhor" depende da direção da meta. Menos de 3 fotos: "Poucos dias", sem conclusão.
 */
export function trendOf(row: Pick<IndicatorRow, "unit" | "direction">, snaps: Snapshot[]): Trend {
  const values = [...snaps]
    .sort((a, b) => a.ref_date.localeCompare(b.ref_date))
    .map((s) => measure({ unit: row.unit, value: s.value, denominator: s.denominator }))
    .filter((v): v is number => v !== null);
  if (values.length < 3 || row.direction === "info") return { label: "Poucos dias", values };
  const delta = values[values.length - 1] - values[0];
  if (Math.abs(delta) < 1e-9) return { label: "Estável", values };
  const better = row.direction === "max" ? delta < 0 : delta > 0;
  return { label: better ? "Melhorando" : "Piorando", values };
}

/** Linha da meta em uma frase curta, para o card leve. */
export function metaLine(r: IndicatorRow): string {
  const base = `Meta ${formatTarget({ ...r, target_critical: null })}`;
  if (r.critical_value === null || r.critical_value === undefined || r.target_critical === null) return base;
  const n = r.critical_value;
  return `${base} · ${n} ${n === 1 ? "crítico fora" : "críticos fora"}`;
}

/** Linha da foto por área (048): mesma forma da foto da empresa, com a área. */
export type AreaSnapshot = Snapshot & { area_id: string };

/**
 * Junta a foto por área (048) numa série por indicador e dia, somando valor e denominador das
 * áreas que a pessoa enxerga (o RLS já filtra). Percentual vira soma dos numeradores sobre soma
 * dos denominadores, nunca média de percentuais. Um dia em que todas as áreas vieram sem valor
 * fica sem valor.
 */
export function sumAreaSnapshots(snaps: AreaSnapshot[]): Snapshot[] {
  const acc = new Map<string, Snapshot>();
  for (const s of snaps) {
    const key = `${s.code}|${s.ref_date}`;
    const cur = acc.get(key) ?? { code: s.code, ref_date: s.ref_date, value: null, denominator: null };
    if (s.value !== null) cur.value = (cur.value ?? 0) + Number(s.value);
    if (s.denominator !== null) cur.denominator = (cur.denominator ?? 0) + Number(s.denominator);
    acc.set(key, cur);
  }
  return [...acc.values()].sort((a, b) => a.code.localeCompare(b.code) || a.ref_date.localeCompare(b.ref_date));
}

/** A foto por área (048) não guarda indicadores em dias nem informativos: não há tendência deles. */
export function hasAreaTrend(row: Pick<IndicatorRow, "unit" | "direction">): boolean {
  return row.unit !== "dias" && row.direction !== "info";
}
