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
  medio: "Moderado",
  alto: "Alto",
  critico: "Crítico",
};

/** Chips: official risk color as a tint, with a dark text shade that keeps WCAG AA. */
export const LEVEL_CLASS: Record<RiskLevel, string> = {
  baixo: "bg-risk-baixo/15 text-green-800 dark:bg-risk-baixo/25 dark:text-green-200",
  medio: "bg-risk-moderado/15 text-yellow-800 dark:bg-risk-moderado/25 dark:text-yellow-200",
  alto: "bg-risk-alto/15 text-orange-800 dark:bg-risk-alto/25 dark:text-orange-200",
  critico: "bg-risk-critico/15 text-red-800 dark:bg-risk-critico/25 dark:text-red-200",
};

/** Heat-map cells: a slightly stronger tint of the same official colors. */
export const CELL_CLASS: Record<RiskLevel, string> = {
  baixo: "bg-risk-baixo/20 dark:bg-risk-baixo/25",
  medio: "bg-risk-moderado/25 dark:bg-risk-moderado/30",
  alto: "bg-risk-alto/25 dark:bg-risk-alto/30",
  critico: "bg-risk-critico/25 dark:bg-risk-critico/35",
};

export const TIER_LABEL: Record<number, string> = { 1: "Tier 1 · alto", 2: "Tier 2 · moderado", 3: "Tier 3 · baixo" };

export const TIER_CLASS: Record<number, string> = {
  1: LEVEL_CLASS.critico,
  2: LEVEL_CLASS.medio,
  3: LEVEL_CLASS.baixo,
};

export const ROLE_LABEL: Record<string, string> = {
  admin: "Administrador",
  analyst: "Analista de risco",
  risk_owner: "Dono de risco",
  ciso: "CISO",
  committee: "Comitê / diretoria",
};

export const APPROVAL_LEVEL: Record<string, string> = {
  owner: "Dono do risco",
  ciso: "CISO",
  committee: "Comitê / diretoria",
};

/** Mirrors the database rule (migration 003); the database is the one that enforces it. */
export function approvalRule(residual: number, vendorCritical: boolean): { levels: string[]; months: number } {
  if (residual >= 20 || vendorCritical) return { levels: ["owner", "committee"], months: 3 };
  if (residual >= 10) return { levels: ["owner", "ciso"], months: 6 };
  return { levels: ["owner"], months: 12 };
}

export const REQUEST_STATUS: Record<string, string> = {
  enviada: "Aguardando triagem",
  em_avaliacao: "Em avaliação",
  recusada: "Recusada",
};

export const REQUEST_STATUS_CLASS: Record<string, string> = {
  enviada: "bg-warning/15 text-warning",
  em_avaliacao: "bg-primary/10 text-primary",
  recusada: "bg-muted text-muted-foreground",
};

export const DOMAIN: Record<string, string> = {
  governanca: "Governança",
  pessoas: "Pessoas",
  acesso: "Identidade e acesso",
  dados: "Dados",
  criptografia: "Criptografia",
  operacao: "Operação",
  vulnerabilidades: "Vulnerabilidades",
  desenvolvimento: "Desenvolvimento",
  incidentes: "Incidentes",
  continuidade: "Continuidade",
  terceiros: "Terceiros do fornecedor",
  privacidade: "Privacidade",
  saida: "Saída do contrato",
  ia: "Inteligência artificial",
};

export const DEPTH: Record<string, string> = {
  essencial: "Essencial · todos os tiers",
  padrao: "Padrão · tiers 1 e 2",
  aprofundado: "Aprofundado · só tier 1",
};

export const FRAMEWORK_KIND: Record<string, string> = {
  norma: "Norma",
  regulacao: "Regulação",
  boa_pratica: "Boa prática",
};

export const ASSESSMENT_STATUS: Record<string, string> = {
  rascunho: "Não enviado",
  enviado: "Enviado",
  em_andamento: "Em andamento",
  vencido: "Vencido",
  respondido: "Respondido",
  em_revisao: "Em revisão",
  concluido: "Concluído",
  cancelado: "Cancelado",
};

export const ASSESSMENT_STATUS_CLASS: Record<string, string> = {
  rascunho: "bg-muted text-muted-foreground",
  enviado: "bg-primary/10 text-primary",
  em_andamento: "bg-primary/10 text-primary",
  vencido: "bg-destructive/10 text-destructive",
  respondido: "bg-warning/15 text-warning",
  em_revisao: "bg-warning/15 text-warning",
  concluido: "bg-primary text-primary-foreground",
  cancelado: "bg-muted text-muted-foreground",
};

export const ANSWER_LABEL: Record<string, string> = { sim: "Sim", parcial: "Parcial", nao: "Não", na: "N/A" };

/** "vencido" is computed: deadline passed and the vendor has not submitted yet. */
export function effectiveStatus(status: string, dueDate: string, today = new Date().toISOString().slice(0, 10)): string {
  return (status === "enviado" || status === "em_andamento") && dueDate < today ? "vencido" : status;
}
