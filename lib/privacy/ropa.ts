/**
 * ROPA (migração 036): vocabulário das operações de tratamento. Texto próprio, a partir da
 * LGPD (arts. 5º, 7º, 11 e 37). As regras de verdade ficam no banco; aqui só rótulos.
 */

export const LEGAL_BASES = {
  consentimento: "Consentimento (art. 7º I; art. 11 I)",
  obrigacao_legal: "Obrigação legal ou regulatória (art. 7º II; art. 11 II a)",
  politicas_publicas: "Políticas públicas, só administração pública (art. 7º III; art. 11 II b)",
  estudos_pesquisa: "Estudos por órgão de pesquisa (art. 7º IV; art. 11 II c)",
  execucao_contrato: "Execução de contrato com o titular (art. 7º V), não vale para dado sensível",
  exercicio_direitos: "Exercício regular de direitos (art. 7º VI; art. 11 II d)",
  protecao_vida: "Proteção da vida ou da incolumidade física (art. 7º VII; art. 11 II e)",
  tutela_saude: "Tutela da saúde, só por profissional ou serviço de saúde (art. 7º VIII; art. 11 II f)",
  legitimo_interesse: "Legítimo interesse (art. 7º IX), não vale para dado sensível",
  protecao_credito: "Proteção do crédito (art. 7º X), não vale para dado sensível",
  prevencao_fraude: "Prevenção à fraude na identificação em sistemas eletrônicos (art. 11 II g), só para dado sensível",
} as const;

/**
 * Quando usar cada base, em texto próprio a partir da LGPD (revisão de 09/12/2026).
 * Mostrado no formulário; o banco só barra as combinações que a lei proíbe de forma objetiva.
 */
export const LEGAL_BASIS_HINTS: Record<keyof typeof LEGAL_BASES, string> = {
  consentimento:
    "Manifestação livre, informada e inequívoca (art. 5º XII), que pode ser revogada (art. 8º §5º). Para dado sensível, específica e destacada. Evite em relação de emprego, onde a liberdade de recusar é discutível.",
  obrigacao_legal:
    "Uma lei ou norma obriga a empresa a tratar o dado (ex.: folha, eSocial, exames ocupacionais). Registre qual norma no campo de finalidade.",
  politicas_publicas: "Só para a administração pública executar política pública. Empresa privada, em regra, não usa.",
  estudos_pesquisa: "Só para órgão de pesquisa (art. 5º XVIII), com anonimização sempre que possível.",
  execucao_contrato:
    "Necessário para cumprir contrato do qual o titular é parte, ou etapas antes dele a pedido do titular. Para dado sensível a lei não prevê esta base: use exercício regular de direitos (art. 11 II d).",
  exercicio_direitos:
    "Art. 7º VI: defesa em processo judicial, administrativo ou arbitral. Art. 11 II d (dado sensível): também inclui contrato, por exemplo o contrato de trabalho e a convenção coletiva.",
  protecao_vida: "Emergência: proteger a vida ou a integridade física do titular ou de outra pessoa.",
  tutela_saude:
    "Só quando o tratamento é feito por profissional de saúde, serviço de saúde ou autoridade sanitária. Um RH que administra benefício não usa esta base.",
  legitimo_interesse:
    "Exige finalidade legítima, situação concreta, só o dado necessário e transparência (art. 10), com teste de balanceamento registrado. Não vale para dado sensível.",
  protecao_credito: "Análise e proteção de crédito, conforme a legislação do setor. Não vale para dado sensível.",
  prevencao_fraude:
    "Só para dado sensível, na identificação e autenticação de cadastro em sistemas eletrônicos (ex.: biometria no login), respeitando os direitos do titular.",
};

/** Art. 14: melhor interesse; o Enunciado CD/ANPD nº 1/2023 admite as bases dos arts. 7º e 11 também para crianças e adolescentes. */
export const CHILDREN_HINT =
  "Dado de criança ou adolescente: o tratamento deve ser no melhor interesse deles (art. 14). A ANPD admite as bases dos arts. 7º e 11 (Enunciado CD/ANPD nº 1/2023), mas o consentimento, quando usado para criança, vem de um dos pais ou do responsável (art. 14 §1º).";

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
  outros_sensiveis: "Outros sensíveis (origem racial ou étnica, religião, opinião política, filiação a sindicato ou a organização religiosa, filosófica ou política, vida sexual, genético)",
} as const;

/** Hipóteses do art. 33 da LGPD para enviar dado para fora (Resolução CD/ANPD nº 19/2024). Migração 105, R18. */
export const TRANSFER_MECHANISMS = {
  adequacao: "País com decisão de adequação da ANPD (art. 33 I)",
  clausulas_padrao: "Cláusulas-padrão contratuais da ANPD (art. 33 II b)",
  clausulas_equivalentes: "Cláusulas-padrão equivalentes, reconhecidas pela ANPD (art. 33 II)",
  clausulas_especificas: "Cláusulas contratuais específicas, aprovadas pela ANPD (art. 33 II a)",
  normas_corporativas: "Normas corporativas globais, aprovadas pela ANPD (art. 33 II c)",
  consentimento_especifico: "Consentimento específico e em destaque do titular (art. 33 VIII)",
  obrigacao_contrato_direitos: "Obrigação legal, contrato com o titular ou exercício de direitos (art. 33 IX)",
  protecao_vida: "Proteção da vida ou da integridade física (art. 33 IV)",
  cooperacao: "Cooperação jurídica ou acordo internacional (art. 33 III e VI)",
  politica_publica: "Política pública ou atribuição legal do serviço público (art. 33 VII)",
  autorizacao_anpd: "Autorização da ANPD para o caso (art. 33 V)",
  nao_sei: "Não sei ainda (fica como pendência)",
} as const;

/** Resposta de "Os dados saem do Brasil?". No banco: true, false ou nulo ("não sei" é pendência). */
export const TRANSFER_ANSWERS = { sim: "Sim", nao: "Não", nao_sei: "Não sei ainda" } as const;
export type TransferAnswer = keyof typeof TRANSFER_ANSWERS;

/** Destino dos dados ao encerrar a operação (LGPD arts. 15 e 16). Migração 105, R19. */
export const DATA_DESTINATIONS = {
  eliminados: "Eliminados",
  anonimizados: "Anonimizados",
  devolvidos: "Devolvidos ao titular ou à empresa",
  transferidos: "Transferidos para outra empresa ou operação",
  guardados: "Guardados porque uma norma obriga",
} as const;

export const ROPA_STATUS = {
  planejada: "Planejada",
  ativa: "Ativa",
  em_revisao: "Em revisão",
  encerrada: "Encerrada",
} as const;

/** Who sees which part, mirrored from the RLS of migration 036 (docs/rbac.md, section 4). Menu and buttons only. */
export const ROPA_READERS = ["admin", "analyst", "dpo", "risk_owner", "visitante", "auditor"] as const;
export const ROPA_EDITORS = ["analyst", "dpo"] as const;
export const canEditRopa = (role: string | null) => !!role && (ROPA_EDITORS as readonly string[]).includes(role);
export const canSeeRopa = (role: string | null) => !!role && (ROPA_READERS as readonly string[]).includes(role);

/** What the ROPA form sends and gets back (useActionState): values return on error so nothing is lost. */
export type RopaValues = {
  name: string;
  purpose: string;
  legal_basis: string;
  area_id: string;
  data_subjects: string[];
  data_categories: string[];
  retention: string;
  /** 105: nulo é "não sei ainda"; indefinido é pergunta sem resposta no formulário. */
  international_transfer: boolean | null | undefined;
  transfer_country_codes: string[];
  transfer_mechanism: string | null;
  transfer_countries: string | null;
  security_measures: string | null;
  /** 074: proof of the legal basis, only a reference to the document (never data subject data). */
  lia_ref: string | null;
  consent_evidence: string | null;
  status: string;
  /** 105: o que foi conferido. Preenchido, conta como revisão; vazio, só grava a edição. */
  review_note?: string | null;
  /** Só na criação em etapas (UX-17g3): fornecedores ligados logo depois do registro. */
  vendor_ids?: string[];
};
export type RopaFormState = { error?: string; values?: RopaValues };
