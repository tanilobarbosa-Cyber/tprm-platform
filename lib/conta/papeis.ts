/**
 * "O que o seu papel pode fazer" na Minha conta (UX-15, item 36, página 39 do desenho).
 * Texto curto, em palavras do dia a dia. Quem decide de fato é o banco (RLS e as funções);
 * este quadro só explica, com base na matriz de docs/rbac.md. Ao mudar uma permissão, atualize aqui também.
 */
export type PapelResumo = { pode: string; precisa: string; naoPode: string };

export const PAPEL_RESUMO: Record<string, PapelResumo> = {
  admin: {
    pode: "Configurar a plataforma, cuidar das áreas, pessoas e visitantes, e ver e exportar a trilha",
    precisa: "Decisão, aceite e mudança do modelo, que passam por outros papéis",
    naoPode: "Registrar decisão de fornecedor e assinar aceite de risco",
  },
  analyst: {
    pode: "Cadastrar, avaliar e registrar decisão",
    precisa: "Exceção, aceite e mudança do modelo",
    naoPode: "Trocar papéis e ver a trilha completa",
  },
  risk_owner: {
    pode: "Pedir contratação, acompanhar fornecedores e riscos das suas áreas e assinar o aceite dos riscos que são seus",
    precisa: "CISO e comitê nos aceites acima do seu nível",
    naoPode: "Cadastrar fornecedor, revisar avaliação e ver a trilha",
  },
  ciso: {
    pode: "Propor apetite de risco e mudança do modelo, aprovar decisões e assinar aceites no nível do CISO",
    precisa: "Aprovação do comitê para o modelo e o apetite mudarem",
    naoPode: "Aprovar a própria proposta",
  },
  committee: {
    pode: "Aprovar o modelo, o apetite e decisões, e assinar aceites no nível do comitê",
    precisa: "Proposta do CISO antes de aprovar o modelo",
    naoPode: "Propor e aprovar a mesma mudança",
  },
  dpo: {
    pode: "Cuidar das operações (ROPA) e das triagens de RIPD e definir o papel do fornecedor no tratamento",
    precisa: "Analista para a avaliação dos fornecedores",
    naoPode: "Registrar decisão de fornecedor e ver a trilha",
  },
  auditor: {
    pode: "Ler as telas e a trilha, e exportar a trilha",
    precisa: "Nada: o acesso é só de leitura",
    naoPode: "Gravar ou mudar qualquer registro",
  },
  visitante: {
    pode: "Navegar pela demonstração com dados sintéticos",
    precisa: "Nada: o acesso é só de leitura",
    naoPode: "Gravar ou mudar qualquer registro",
  },
};

/** Visitante usa conta de demonstração cuidada pelo administrador: segurança só em leitura. */
export const podeMudarSeguranca = (role: string | null | undefined) => !!role && role !== "visitante";
