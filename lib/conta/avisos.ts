/**
 * Minha conta > Avisos por e-mail (UX-15b, migração 084).
 * Grupos de avisos da equipe, em palavras simples. Desligar um grupo só tira o e-mail:
 * o aviso continua no sino. Os tipos batem com a check de public.email_preferences.
 */
export type GrupoAviso = { id: string; titulo: string; detalhe: string; kinds: string[] };

export const GRUPOS_AVISO: GrupoAviso[] = [
  {
    id: "aprovacoes",
    titulo: "Pedidos de aprovação",
    detalhe: "Exceção, aceite de risco, apetite, modelo do scorecard ou proposta do dono do risco esperando você",
    kinds: ["aprovacao_pendente", "proposta_acao"],
  },
  {
    id: "fornecedores",
    titulo: "Respostas de fornecedores",
    detalhe: "Questionário respondido e evidência recebida",
    kinds: ["questionario_respondido", "evidencia_recebida"],
  },
  {
    id: "acoes",
    titulo: "Ações e prazos",
    detalhe: "Ação de correção nova, devolvida ou validada, resposta à sua proposta e prazo chegando",
    kinds: ["acao_nova", "acao_devolvida", "acao_validada", "prazo_proximo", "proposta_decidida"],
  },
  {
    id: "riscos",
    titulo: "Seus riscos",
    detalhe: "Risco novo em seu nome, e plano de ação concluído: hora de revisar o risco",
    kinds: ["risco_novo", "revisar_risco"],
  },
  {
    id: "validades",
    titulo: "Validades chegando",
    detalhe: "Decisão, exceção ou aceite de risco perto de vencer (60 e 15 dias; aceite: 30 e 7)",
    kinds: ["validade_proxima"],
  },
];

export const KINDS_EQUIPE = GRUPOS_AVISO.flatMap((g) => g.kinds);

/** Do formulário (grupos marcados = ligados) para a lista de tipos desligados que o banco guarda. */
export function desligadosDoForm(ligados: string[]): string[] {
  return GRUPOS_AVISO.filter((g) => !ligados.includes(g.id)).flatMap((g) => g.kinds);
}

/** Um grupo está ligado quando nenhum dos seus tipos está desligado. */
export const grupoLigado = (g: GrupoAviso, off: string[]) => !g.kinds.some((k) => off.includes(k));
