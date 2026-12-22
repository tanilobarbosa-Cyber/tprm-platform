// D1 2.4 (migração 067): proposta de versão nova do modelo do scorecard.
// Funções puras, usadas pela tela e pelos testes (npm test). O banco confere tudo de novo
// (private.scorecard_model_check): aqui é só para o CISO ver o erro antes de enviar.

/** Modelo canônico como a 065 grava (só o que a proposta mexe). */
export type ModelConfig = {
  domains: Record<string, { weight: number; dimension?: string; critical?: boolean }>;
  grades: Record<string, number>;
  verdicts: Record<string, { rank: number; min_score: number; requires_plan?: boolean }>;
};

/** Mudanças que a função propose_scorecard_model aceita. */
export type ModelChanges = {
  domains?: Record<string, number>;
  grades?: Record<string, number>;
  verdicts?: Record<string, number>;
};

export type DiffRow = { section: "domains" | "grades" | "verdicts"; key: string; from: number; to: number };

export const GRADE_ORDER = ["A", "B", "C", "D", "E"] as const;
export const VERDICT_ORDER = ["aprovado", "condicional_b", "condicional_a", "vetado"] as const;

/** Campos editáveis: E e vetado ficam fixos em 0 (piso). */
export const EDITABLE_GRADES = ["A", "B", "C", "D"] as const;
export const EDITABLE_VERDICTS = ["aprovado", "condicional_b", "condicional_a"] as const;

/** Lê o formulário (w_<domínio>, g_<conceito>, v_<veredito>) e devolve só o que mudou. */
export function changesFromForm(current: ModelConfig, get: (name: string) => string | null): ModelChanges {
  const out: ModelChanges = {};
  const pick = (section: keyof ModelChanges, key: string, raw: string | null, now: number) => {
    if (raw === null || raw.trim() === "") return;
    const n = Number(raw);
    if (!Number.isFinite(n) || n === now) return;
    (out[section] ??= {})[key] = n;
  };
  for (const [id, d] of Object.entries(current.domains)) pick("domains", id, get(`w_${id}`), d.weight);
  for (const g of EDITABLE_GRADES) if (g in current.grades) pick("grades", g, get(`g_${g}`), current.grades[g]);
  for (const v of EDITABLE_VERDICTS) if (current.verdicts[v]) pick("verdicts", v, get(`v_${v}`), current.verdicts[v].min_score);
  return out;
}

/** Aplica as mudanças sobre o modelo (sem validar). */
export function applyChanges(base: ModelConfig, ch: ModelChanges): ModelConfig {
  const next: ModelConfig = structuredClone(base);
  for (const [k, w] of Object.entries(ch.domains ?? {})) if (next.domains[k]) next.domains[k].weight = w;
  for (const [k, s] of Object.entries(ch.grades ?? {})) if (k in next.grades) next.grades[k] = s;
  for (const [k, s] of Object.entries(ch.verdicts ?? {})) if (next.verdicts[k]) next.verdicts[k].min_score = s;
  return next;
}

/** Mesmas regras do banco, em português, para mostrar antes do envio. Lista vazia = pode enviar. */
export function proposalProblems(cfg: ModelConfig): string[] {
  const p: string[] = [];
  const doms = Object.entries(cfg.domains);
  const sum = doms.reduce((s, [, d]) => s + d.weight, 0);
  if (sum !== 100) p.push(`Os pesos dos domínios precisam somar 100 (soma agora: ${sum}).`);
  if (doms.some(([, d]) => !Number.isInteger(d.weight) || d.weight < 0 || d.weight > 50)) p.push("Cada peso de domínio vai de 0 a 50, sem casas decimais.");
  const zeroCrit = doms.filter(([, d]) => d.critical && d.weight === 0).map(([k]) => k);
  if (zeroCrit.length) p.push(`Domínio crítico não pode ter peso 0 (${zeroCrit.join(", ")}).`);
  const g = GRADE_ORDER.map((k) => cfg.grades[k]);
  if (g[4] !== 0 || g.some((x, i) => i > 0 && !(g[i - 1] > x))) p.push("Faixas de conceito fora de ordem: A > B > C > D > E, e E começa em 0.");
  const v = VERDICT_ORDER.map((k) => cfg.verdicts[k]?.min_score);
  if (v[3] !== 0 || v.some((x, i) => i > 0 && !((v[i - 1] ?? 0) > (x ?? 0)))) p.push("Faixas de veredito fora de ordem: aprovado > condicional B > condicional A > vetado, e vetado começa em 0.");
  // 069 (2.4b): régua única, a letra começa na mesma nota do veredito.
  if (cfg.grades.A !== cfg.verdicts.aprovado?.min_score || cfg.grades.B !== cfg.verdicts.condicional_b?.min_score || cfg.grades.C !== cfg.verdicts.condicional_a?.min_score)
    p.push(`Régua única: conceito A começa no aprovado (${cfg.verdicts.aprovado?.min_score}), B no condicional B (${cfg.verdicts.condicional_b?.min_score}) e C no condicional A (${cfg.verdicts.condicional_a?.min_score}).`);
  return p;
}

/** O que muda entre duas versões (para a proposta pendente e o histórico). */
export function modelDiff(from: ModelConfig, to: ModelConfig): DiffRow[] {
  const rows: DiffRow[] = [];
  for (const k of Object.keys(to.domains).sort()) {
    const a = from.domains[k]?.weight, b = to.domains[k].weight;
    if (a !== b) rows.push({ section: "domains", key: k, from: a ?? 0, to: b });
  }
  for (const k of GRADE_ORDER) if (from.grades[k] !== to.grades[k]) rows.push({ section: "grades", key: k, from: from.grades[k], to: to.grades[k] });
  for (const k of VERDICT_ORDER) {
    const a = from.verdicts[k]?.min_score, b = to.verdicts[k]?.min_score;
    if (a !== b) rows.push({ section: "verdicts", key: k, from: a ?? 0, to: b ?? 0 });
  }
  return rows;
}

export const PROPOSAL_STATUS: Record<string, string> = {
  pendente: "Aguardando o comitê",
  aprovada: "Aprovada",
  recusada: "Recusada",
  cancelada: "Cancelada pelo CISO",
};
