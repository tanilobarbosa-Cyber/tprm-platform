export const STATUS = {
  planejado: "Planejado",
  em_due_diligence: "Em due diligence",
  em_contratacao: "Em contratação",
  ativo: "Ativo",
  em_offboarding: "Em offboarding",
  encerrado: "Encerrado",
} as const;

export const SOLUTION_TYPES = {
  saas: "SaaS",
  api: "Integração via API",
  conector: "Conector de mercado / iPaaS",
  addon: "Add-on ou plugin",
  arquivo: "Troca de arquivos",
  on_premise: "On-premise / agente",
  servico: "Prestação de serviço",
  ia: "Solução de IA",
} as const;

export const TIERING = {
  t_data_type: {
    label: "Tipo de dado tratado",
    options: { nenhum: "Nenhum dado pessoal", pessoal: "Pessoal comum", sensivel: "Pessoal sensível ou de crianças" },
  },
  t_access_level: {
    label: "Nível de acesso",
    options: { nenhum: "Nenhum", dados: "Dados via API ou arquivo", logico: "Acesso lógico ou privilegiado a sistemas" },
  },
  t_business_crit: {
    label: "Criticidade para o negócio",
    options: { baixa: "Baixa", media: "Média", alta: "Alta: parada afeta a operação" },
  },
  t_volume: {
    label: "Volume de titulares",
    options: { baixo: "Menos de 1 mil", medio: "1 mil a 100 mil", alto: "Mais de 100 mil" },
  },
} as const;

export const CRITICALITY = {
  c_essential_process: "Suporta um processo essencial do negócio",
  c_hard_to_replace: "Difícil de substituir em até 90 dias",
  c_no_alternative: "Sem alternativa ou plano de saída",
  c_downtime_over_limit: "Parada passaria do tempo tolerável",
  c_sensitive_at_scale: "Trata dado sensível em escala",
  c_regulatory: "Exigência regulatória (ex.: serviço relevante)",
} as const;

export const RISK_CATEGORIES = {
  seguranca: "Segurança",
  privacidade: "Privacidade",
  continuidade: "Continuidade",
  concentracao: "Concentração",
  financeiro: "Financeiro",
  regulatorio: "Regulatório",
  reputacao: "Reputação",
} as const;

export const RESPONSES = {
  tratar: "Tratar",
  aceitar: "Aceitar",
  evitar: "Evitar",
  transferir: "Transferir",
} as const;

export const RISK_STATUS = {
  aberto: "Aberto",
  em_tratamento: "Em tratamento",
  aceito: "Aceito",
  encerrado: "Encerrado",
} as const;

export type RiskLevel = "baixo" | "medio" | "alto" | "critico";

export function riskLevel(score: number): RiskLevel {
  if (score >= 20) return "critico";
  if (score >= 10) return "alto";
  if (score >= 5) return "medio";
  return "baixo";
}

export const LEVEL_LABEL: Record<RiskLevel, string> = {
  baixo: "Baixo",
  medio: "Médio",
  alto: "Alto",
  critico: "Crítico",
};

/** Cell / chip colors. Text colors keep WCAG AA contrast on the tinted background. */
export const LEVEL_CLASS: Record<RiskLevel, string> = {
  baixo: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  medio: "bg-yellow-100 text-yellow-900 dark:bg-yellow-950 dark:text-yellow-200",
  alto: "bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200",
  critico: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
};

export const TIER_LABEL: Record<number, string> = { 1: "Tier 1 · alto", 2: "Tier 2 · médio", 3: "Tier 3 · baixo" };

export const TIER_CLASS: Record<number, string> = {
  1: LEVEL_CLASS.critico,
  2: LEVEL_CLASS.medio,
  3: LEVEL_CLASS.baixo,
};
