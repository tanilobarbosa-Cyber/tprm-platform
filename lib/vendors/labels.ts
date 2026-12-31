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
  api: "Serviço via API",
  conector: "Conector de mercado / iPaaS",
  addon: "Add-on ou plugin",
  arquivo: "Troca de arquivos",
  on_premise: "On-premise / agente",
  servico: "Prestação de serviço",
  ia: "Solução de IA",
} as const;

/** Integração entre sistemas (migração 030): o sistema do fornecedor ligado aos sistemas internos. */
export const INTEGRATION_ANSWERS = {
  sim: "Sim, vai se integrar",
  nao: "Não, sem integração entre sistemas",
  nao_sei: "Ainda não sei",
} as const;

export const INTEGRATION_SCENARIOS = {
  api: "API (o fornecedor lê ou envia dados por API)",
  conector: "Conector com ERP/SAP ou iPaaS",
  saas: "SaaS integrado (SSO, webhook, sincronização)",
  addon: "Add-on ou plugin instalado em sistema nosso",
  arquivo: "Troca de arquivos (SFTP, bucket)",
  rede_vpn: "VPN ou acesso remoto à nossa rede",
  agente: "Agente instalado no nosso ambiente",
  banco_dados: "Acesso direto a banco de dados",
} as const;

/** Controles obrigatórios da empresa (migração 031). */
export const MANDATORY_EFFECTS = {
  eliminatorio: "Eliminatório",
  exige_aceite: "Exige aceite formal",
} as const;

export const MANDATORY_EFFECT_HINT = {
  eliminatorio: "Não aprova sem correção. Use só para exigência legal, regulatória ou contratual.",
  exige_aceite: "Só aprova com aceite de risco pela alçada, com controle compensatório e validade.",
} as const;

export const MANDATORY_RESULTS = {
  atende: "Atende",
  pendente: "Pendente",
  aceito: "Aceito formalmente",
  nao_atende: "Não atende",
  nao_perguntado: "Não perguntado", // 100: obrigatório aprovado depois do questionário
} as const;

export const TIERING = {
  t_data_type: {
    label: "Tipo de dado tratado",
    options: { nenhum: "Nenhum dado pessoal", pessoal: "Pessoal comum", sensivel: "Pessoal sensível ou de crianças" },
  },
  t_access_level: {
    label: "Nível de acesso (marcado pelo analista)",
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

/**
 * Categories that accept NEW risks in the IT risk core (migration 025, TPCRM scope).
 * "financeiro" and "reputacao" stay in RISK_CATEGORIES only to display old risks.
 */
export const ACTIVE_RISK_CATEGORIES = {
  seguranca: "Segurança",
  privacidade: "Privacidade",
  continuidade: "Continuidade",
  concentracao: "Concentração em terceiro",
  regulatorio: "Regulatório",
} as const;

/** Module that sent the risk to the core register (migration 020). */
export const RISK_SOURCES = {
  tprm: "Terceiros (TPRM)",
  privacidade: "Privacidade",
  ia: "Governança de IA",
  vulnerabilidades: "Vulnerabilidades",
  acessos: "Acessos",
  manual: "Registro manual",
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
  baixo: "bg-risk-baixo/15 text-risk-baixo-text dark:bg-risk-baixo/25",
  medio: "bg-risk-moderado/15 text-risk-moderado-text dark:bg-risk-moderado/25",
  alto: "bg-risk-alto/15 text-risk-alto-text dark:bg-risk-alto/25",
  critico: "bg-risk-critico/15 text-risk-critico-text dark:bg-risk-critico/25",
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
  dpo: "Encarregado (DPO)",
  visitante: "Visitante (só leitura)",
  auditor: "Auditor (só leitura)",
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
  enviada: "bg-warning/15 text-warning-text",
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
  respondido: "bg-warning/15 text-warning-text",
  em_revisao: "bg-warning/15 text-warning-text",
  concluido: "bg-primary text-primary-foreground",
  cancelado: "bg-muted text-muted-foreground",
};

export const ANSWER_LABEL: Record<string, string> = { sim: "Sim", parcial: "Parcial", nao: "Não", na: "N/A" };

/** "vencido" is computed: deadline passed and the vendor has not submitted yet. */
export function effectiveStatus(status: string, dueDate: string, today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })): string {
  return (status === "enviado" || status === "em_andamento") && dueDate < today ? "vencido" : status;
}

/** Sector of the contracting company (migration 007): turns on a regulation pack. */
export const SECTORS = {
  geral: "Geral (sem regulação setorial)",
  financeiro: "Financeiro (bancos, BACEN)",
  pagamentos: "Pagamentos (instituições de pagamento)",
  energia: "Energia (ANEEL e ONS)",
  saude: "Saúde",
  seguros: "Seguros (SUSEP)",
  telecom: "Telecom (ANATEL)",
} as const;

/** What the vendor touches; each mark pulls in the matching norms. */
export const REG_FLAGS = {
  cartao: "Armazena, processa ou transmite dados de cartão",
  ot: "Acessa rede de operação ou automação (OT/SCADA)",
  saude: "Trata dados de saúde ou prontuário",
  nuvem_relevante: "Serviço relevante de processamento, armazenamento ou nuvem",
} as const;

/** Papel do fornecedor no tratamento de dados pessoais (LGPD art. 5º; migração 035). */
export const PRIVACY_ROLES = {
  nao_trata: { label: "Não trata dado pessoal", hint: "O fornecedor não recebe nem acessa dado pessoal da empresa." },
  operador: { label: "Operador", hint: "Trata em nome da empresa, que decide a finalidade (LGPD art. 5º VII)." },
  suboperador: { label: "Suboperador", hint: "Contratado por um operador da empresa para fazer parte do tratamento." },
  controlador: { label: "Controlador independente", hint: "Recebe o dado e decide a finalidade por conta própria." },
  controlador_conjunto: { label: "Controlador conjunto", hint: "Decide a finalidade junto com a empresa." },
} as const;

export const REG_FLAG_SHORT: Record<string, string> = {
  cartao: "dados de cartão",
  ot: "rede de operação (OT)",
  saude: "dados de saúde",
  nuvem_relevante: "nuvem relevante",
};

/** Frameworks suggested by the company sector and the vendor marks, with the reason. */
export function suggestFrameworks<F extends { code: string; sectors?: string[] | null; vendor_flags?: string[] | null }>(
  frameworks: F[],
  sector: string,
  flags: string[],
): { framework: F; reason: string }[] {
  const out: { framework: F; reason: string }[] = [];
  for (const f of frameworks) {
    const bySector = sector !== "geral" && (f.sectors ?? []).includes(sector);
    const byFlags = (f.vendor_flags ?? []).filter((x) => flags.includes(x));
    if (!bySector && !byFlags.length) continue;
    const parts = [
      ...(bySector ? [`setor ${SECTORS[sector as keyof typeof SECTORS]?.split(" (")[0].toLowerCase() ?? sector}`] : []),
      ...byFlags.map((x) => REG_FLAG_SHORT[x] ?? x),
    ];
    out.push({ framework: f, reason: parts.join(" + ") });
  }
  return out;
}

export const FINDING_STATUS = {
  aberto: "Aberto",
  em_tratamento: "Em tratamento",
  encerrado: "Encerrado",
  descartado: "Descartado (falso positivo)",
} as const;

export const ACTION_STATUS = {
  aberta: "Aberta",
  em_andamento: "Em andamento",
  aguardando_validacao: "Aguardando validação",
  concluida: "Concluída",
  cancelada: "Cancelada",
} as const;

export const ACTION_PARTY = { interno: "Interno", fornecedor: "Fornecedor" } as const;

export const FINDING_ORIGIN = {
  regra: "Gerado pela resposta",
  manual: "Manual",
} as const;

/** Evidence review (migration 018): qualitative dimension of the scorecard. */
export const EVIDENCE_REVIEW: Record<string, { label: string; cls: string }> = {
  comprova: { label: "Comprova", cls: "bg-success/12 text-success-text" },
  so_declara: { label: "Só declara", cls: "bg-warning/15 text-warning-text" },
  insuficiente: { label: "Insuficiente", cls: "bg-destructive/10 text-destructive" },
  contradiz: { label: "Contradiz", cls: "bg-destructive/10 text-destructive" },
};

/** Parecer de N/A (migração 053): N/A recusado vale "Não" na nota e nos bloqueios. */
export const NA_REVIEW: Record<string, { label: string; cls: string }> = {
  na_aceito: { label: "N/A aceito", cls: "bg-success/12 text-success-text" },
  na_recusado: { label: "N/A recusado", cls: "bg-destructive/10 text-destructive" },
};

/** Todos os pareceres, para exibir o selo. */
export const ANY_REVIEW: Record<string, { label: string; cls: string }> = { ...EVIDENCE_REVIEW, ...NA_REVIEW };

export const VERDICT_CLASS: Record<string, string> = {
  aprovado: "bg-success/12 text-success-text",
  condicional_b: "bg-warning/15 text-warning-text",
  condicional_a: "bg-warning/15 text-warning-text",
  vetado: "bg-destructive/10 text-destructive",
  inconclusivo: "bg-muted text-foreground",
};

/** Vereditos calculados que não são faixa de nota (migração 056): não estão em score_verdicts. */
export const VERDICT_EXTRA_LABEL: Record<string, string> = {
  inconclusivo: "Inconclusivo (faltam respostas que pontuam)",
};

export const DECISION_STATUS: Record<string, string> = {
  pendente: "Aguardando assinatura",
  vigente: "Vigente",
  recusada: "Recusada",
  substituida: "Substituída",
  vencida: "Vencida",
};

export const GRADE_CLASS: Record<string, string> = {
  A: "bg-success/12 text-success-text",
  B: "bg-success/12 text-success-text",
  C: "bg-warning/15 text-warning-text",
  D: "bg-destructive/10 text-destructive",
  E: "bg-destructive/10 text-destructive",
};

/** 101 (R14): o que o dono de negócio fez com o fornecedor vetado (vendor_veto_tasks.outcome). */
/** 103 (R10): posição do parecer do CISO no aceite. Orienta o comitê, sem veto. */
export const PARECER_CISO: Record<string, string> = {
  favoravel: "Favorável",
  com_ressalvas: "Favorável com ressalvas",
  contrario: "Contrário",
};

export const VETO_FEITO: Record<string, string> = {
  uso_restrito: "Uso restrito",
  saida: "Saída iniciada",
  sem_uso: "Não era usado e não será contratado",
};
