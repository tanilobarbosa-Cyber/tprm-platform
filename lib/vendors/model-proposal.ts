// D1 2.4 (migração 067): proposta de versão nova do modelo do scorecard.
// Funções puras, usadas pela tela e pelos testes (npm test). O banco confere tudo de novo
// (private.scorecard_model_check): aqui é só para o CISO ver o erro antes de enviar.

/** Modelo canônico como a 065 grava (só o que a proposta mexe). */
export type ModelConfig = {
  domains: Record<string, { weight: number; dimension?: string; critical?: boolean }>;
  grades: Record<string, number>;
  verdicts: Record<string, { rank: number; min_score: number; requires_plan?: boolean }>;
  /** 070 (2.6): parâmetros da nota (056), também na versão. */
  params?: Record<string, number>;
};

/** Mudanças que a função propose_scorecard_model aceita. */
export type ModelChanges = {
  domains?: Record<string, number>;
  grades?: Record<string, number>;
  verdicts?: Record<string, number>;
  params?: Record<string, number>;
};

export type DiffRow = { section: "domains" | "grades" | "verdicts" | "params"; key: string; from: number; to: number };

export const GRADE_ORDER = ["A", "B", "C", "D", "E"] as const;
export const VERDICT_ORDER = ["aprovado", "condicional_b", "condicional_a", "vetado"] as const;

/** Campos editáveis: E e vetado ficam fixos em 0 (piso). */
export const EDITABLE_GRADES = ["A", "B", "C", "D"] as const;
export const EDITABLE_VERDICTS = ["aprovado", "condicional_b", "condicional_a"] as const;

/** 070 (2.6): parâmetros editáveis e os limites decididos em 21/12/2026 (o banco confere de novo). */
export const PARAMS = [
  { id: "sim_sem_evidencia_score", label: "Valor do \"Sim\" sem evidência", hint: "\"Sim\" com parecer só declara ou insuficiente; o \"Sim\" comprovado vale 100.", min: 0, max: 75 },
  { id: "evidence_min_pct", label: "Mínimo de evidência (%)", hint: "Parte das respostas \"Sim\" e \"Parcial\" comprovadas para a confiança ser alta.", min: 50, max: 100 },
  { id: "coverage_min_pct", label: "Cobertura mínima (%)", hint: "Parte do peso com resposta pontuável; abaixo disso a avaliação fica inconclusiva.", min: 50, max: 100 },
] as const;
export const PARAM_LABEL: Record<string, string> = Object.fromEntries(PARAMS.map((p) => [p.id, p.label]));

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
  for (const prm of PARAMS) if (current.params && prm.id in current.params) pick("params", prm.id, get(`p_${prm.id}`), current.params[prm.id]);
  return out;
}

/** Aplica as mudanças sobre o modelo (sem validar). */
export function applyChanges(base: ModelConfig, ch: ModelChanges): ModelConfig {
  const next: ModelConfig = structuredClone(base);
  for (const [k, w] of Object.entries(ch.domains ?? {})) if (next.domains[k]) next.domains[k].weight = w;
  for (const [k, s] of Object.entries(ch.grades ?? {})) if (k in next.grades) next.grades[k] = s;
  for (const [k, s] of Object.entries(ch.verdicts ?? {})) if (next.verdicts[k]) next.verdicts[k].min_score = s;
  for (const [k, s] of Object.entries(ch.params ?? {})) if (next.params && k in next.params) next.params[k] = s;
  return next;
}

/** Mesmas regras do banco, em português, para mostrar antes do envio. Lista vazia = pode enviar. */
export function proposalProblems(cfg: ModelConfig): string[] {
  const p: string[] = [];
  const doms = Object.entries(cfg.domains);
  const sum = doms.reduce((s, [, d]) => s + d.weight, 0);
  if (sum !== 100) p.push(`Os pesos dos assuntos precisam somar 100 (soma agora: ${sum}).`);
  if (doms.some(([, d]) => !Number.isInteger(d.weight) || d.weight < 0 || d.weight > 50)) p.push("Cada peso de assunto vai de 0 a 50, sem casas decimais.");
  const zeroCrit = doms.filter(([, d]) => d.critical && d.weight === 0).map(([k]) => k);
  if (zeroCrit.length) p.push(`Assunto crítico não pode ter peso 0 (${zeroCrit.join(", ")}).`);
  const g = GRADE_ORDER.map((k) => cfg.grades[k]);
  if (g[4] !== 0 || g.some((x, i) => i > 0 && !(g[i - 1] > x))) p.push("Faixas de conceito fora de ordem: A > B > C > D > E, e E começa em 0.");
  const v = VERDICT_ORDER.map((k) => cfg.verdicts[k]?.min_score);
  if (v[3] !== 0 || v.some((x, i) => i > 0 && !((v[i - 1] ?? 0) > (x ?? 0)))) p.push("Faixas de veredito fora de ordem: aprovado > condicional B > condicional A > vetado, e vetado começa em 0.");
  // 069 (2.4b): régua única, a letra começa na mesma nota do veredito.
  if (cfg.grades.A !== cfg.verdicts.aprovado?.min_score || cfg.grades.B !== cfg.verdicts.condicional_b?.min_score || cfg.grades.C !== cfg.verdicts.condicional_a?.min_score)
    p.push(`Régua única: conceito A começa no aprovado (${cfg.verdicts.aprovado?.min_score}), B no condicional B (${cfg.verdicts.condicional_b?.min_score}) e C no condicional A (${cfg.verdicts.condicional_a?.min_score}).`);
  for (const prm of PARAMS) {
    const x = cfg.params?.[prm.id];
    if (x !== undefined && (!Number.isInteger(x) || x < prm.min || x > prm.max)) p.push(`${prm.label} vai de ${prm.min} a ${prm.max}.`);
  }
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
  for (const prm of PARAMS) {
    const a = from.params?.[prm.id], b = to.params?.[prm.id];
    if (a !== undefined && b !== undefined && a !== b) rows.push({ section: "params", key: prm.id, from: a, to: b });
  }
  return rows;
}

export const PROPOSAL_STATUS: Record<string, string> = {
  pendente: "Aguardando o comitê",
  aprovada: "Aprovada",
  recusada: "Recusada",
  cancelada: "Cancelada pelo CISO",
};

/** UX-17h4 (página 35, migração 093): uma linha da simulação, um fornecedor com decisão vigente. */
export type SimRow = {
  vendor_id: string; vendor_name: string; assessment_id: string;
  score_now: number | null; score_new: number | null; verdict_now: string | null; verdict_new: string | null;
};

/** Conta o efeito da proposta. Compara a nota exata do banco: 85,9 para 86,0 é subida, mesmo sem mudar a nota exibida. */
export function resumoSimulacao(rows: SimRow[]): { total: number; mudam: number; sobem: number; caem: number } {
  const dif = (r: SimRow) => (r.score_now === null || r.score_new === null ? 0 : Number(r.score_new) - Number(r.score_now));
  return {
    total: rows.length,
    mudam: rows.filter((r) => r.verdict_now !== r.verdict_new).length,
    sobem: rows.filter((r) => dif(r) > 0).length,
    caem: rows.filter((r) => dif(r) < 0).length,
  };
}

/** "Nenhum de 15 fornecedores", "1 de 15 fornecedores". */
export function textoMudam(mudam: number, total: number): string {
  return `${mudam === 0 ? "Nenhum" : mudam} de ${total} ${total === 1 ? "fornecedor" : "fornecedores"}`;
}

/** Nota com até duas casas, como o banco calcula (sem arredondar para cima). */
export function notaExata(n: number | null): string {
  return n === null ? "sem nota" : Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}
