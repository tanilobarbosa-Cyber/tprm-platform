/**
 * ROPA (migração 036): vocabulário das operações de tratamento. Texto próprio, a partir da
 * LGPD (arts. 5º, 7º, 11 e 37). As regras de verdade ficam no banco; aqui só rótulos.
 */

export const LEGAL_BASES = {
  consentimento: "Consentimento (art. 7º I; art. 11 I)",
  obrigacao_legal: "Obrigação legal ou regulatória (art. 7º II; art. 11 II a)",
  politicas_publicas: "Políticas públicas (art. 7º III; art. 11 II b)",
  estudos_pesquisa: "Estudos por órgão de pesquisa (art. 7º IV; art. 11 II c)",
  execucao_contrato: "Execução de contrato (art. 7º V), não vale para dado sensível",
  exercicio_direitos: "Exercício regular de direitos, inclusive em contrato (art. 7º VI; art. 11 II d)",
  protecao_vida: "Proteção da vida (art. 7º VII; art. 11 II e)",
  tutela_saude: "Tutela da saúde (art. 7º VIII; art. 11 II f)",
  legitimo_interesse: "Legítimo interesse (art. 7º IX), não vale para dado sensível",
  protecao_credito: "Proteção do crédito (art. 7º X), não vale para dado sensível",
  prevencao_fraude: "Prevenção à fraude (art. 11 II g), só para dado sensível",
} as const;

export const DATA_SUBJECTS = {
  colaboradores: "Colaboradores",
  candidatos: "Candidatos",
  clientes: "Clientes",
  prospects: "Potenciais clientes",
  fornecedores: "Contatos de fornecedores",
  visitantes: "Visitantes",
  criancas: "Crianças e adolescentes",
} as const;

export const DATA_CATEGORIES = {
  identificacao: "Identificação (nome, documento)",
  contato: "Contato (e-mail, telefone, endereço)",
  financeiro: "Financeiro (conta, salário, pagamento)",
  profissional: "Profissional (cargo, histórico)",
  navegacao: "Navegação e uso (logs, cookies)",
  localizacao: "Localização",
  saude: "Saúde (sensível)",
  biometria: "Biometria (sensível)",
  outros_sensiveis: "Outros sensíveis (origem racial, religião, opinião política, vida sexual, genético)",
} as const;

export const ROPA_STATUS = {
  ativa: "Ativa",
  em_revisao: "Em revisão",
  encerrada: "Encerrada",
} as const;

/** Who sees which part, mirrored from the RLS of migration 036 (docs/rbac.md, section 4). Menu and buttons only. */
export const ROPA_READERS = ["admin", "analyst", "dpo", "risk_owner", "visitante"] as const;
export const ROPA_EDITORS = ["analyst", "dpo"] as const;
export const canEditRopa = (role: string | null) => !!role && (ROPA_EDITORS as readonly string[]).includes(role);
export const canSeeRopa = (role: string | null) => !!role && (ROPA_READERS as readonly string[]).includes(role);
