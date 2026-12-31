/**
 * Perfil de risco (UX-7b, item 22; página 15 do desenho): a conclusão vem primeiro.
 *
 * Bloco do topo com o veredito (calculado ou decidido), a frase que explica e o botão da ação
 * para quem pode fazê-la. Regra pura, sem banco, para o teste (tests/perfil-conclusao.test.mjs)
 * ler direto no Node. Quem pode decidir ou aprovar continua sendo o banco (decide_vendor só
 * analista; approve_vendor_decision CISO/comitê, nunca quem decidiu); aqui só se escolhe o texto.
 */

export type EntradaConclusao = {
  /** Rótulo curto do veredito calculado ("Condicional B"). */
  calculado: string;
  nota: number | null;
  conceito: string | null;
  /** Regras de bloqueio e controles eliminatórios que forçam o veto. */
  bloqueios: number;
  achadosAbertos: number;
  /** Avaliação concluída (a decisão só é liberada depois de concluir a revisão). */
  concluida: boolean;
  avaliacaoHref: string;
  /** Decisão do ciclo (vigente ou pendente), com datas já formatadas para a tela. */
  decisao: {
    veredito: string;
    status: "vigente" | "pendente";
    excecao: boolean;
    valeAte: string | null;
    fichaHref: string;
    /** Quem decidiu é quem está vendo (segregação de funções na aprovação). */
    minha: boolean;
  } | null;
  /** Quem aprova a exceção: "do comitê" (fornecedor crítico) ou "do CISO ou do comitê". */
  quemAprova: string;
  decide: boolean;
  aprova: boolean;
  /** Só admin e analista revisam a avaliação. */
  revisa: boolean;
};

export type Conclusao = { rotulo: string; titulo: string; texto: string; acao: { label: string; href: string } | null };

function qtd(n: number, um: string, varios: string, nenhum: string): string {
  if (n === 0) return nenhum;
  return `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;
}

export function resumoNota(e: Pick<EntradaConclusao, "nota" | "conceito" | "bloqueios" | "achadosAbertos">): string {
  const nota = e.nota == null ? "Sem nota" : `Nota ${e.nota} de 100${e.conceito ? `, conceito ${e.conceito}` : ""}`;
  const bloq = qtd(e.bloqueios, "bloqueio", "bloqueios", "Nenhum bloqueio");
  const achados = qtd(e.achadosAbertos, "achado aberto", "achados abertos", "nenhum achado aberto");
  return `${nota}. ${bloq}. ${achados.charAt(0).toUpperCase()}${achados.slice(1)}.`;
}

export function conclusao(e: EntradaConclusao): Conclusao {
  const resumo = resumoNota(e);
  const d = e.decisao;
  if (d?.status === "vigente") {
    return {
      rotulo: d.excecao ? "Decisão vigente, por exceção" : "Decisão vigente",
      titulo: d.veredito,
      texto: `Calculado pela regra: ${e.calculado}. ${resumo}${d.valeAte ? ` Vale até ${d.valeAte}.` : ""}`,
      acao: { label: "Ver a ficha da decisão", href: d.fichaHref },
    };
  }
  if (d?.status === "pendente") {
    return {
      rotulo: d.excecao ? "Exceção aguardando aprovação" : "Decisão aguardando assinatura",
      titulo: d.veredito,
      texto: `Calculado pela regra: ${e.calculado}. ${resumo} Só entra em vigor com a assinatura ${e.quemAprova}.`,
      acao: e.aprova && !d.minha ? { label: d.excecao ? "Aprovar ou recusar" : "Assinar ou recusar", href: "#decisao" } : null,
    };
  }
  if (!e.concluida) {
    return {
      rotulo: "Prévia do cálculo",
      titulo: e.calculado,
      texto: `${resumo} A decisão só é liberada depois de concluir a revisão.`,
      acao: e.revisa ? { label: "Concluir a revisão", href: e.avaliacaoHref } : null,
    };
  }
  return {
    rotulo: "Calculado pela regra",
    titulo: e.calculado,
    texto: resumo,
    acao: e.decide ? { label: "Registrar decisão", href: "#decisao" } : null,
  };
}

/** Rank do veredito: menor = mais brando. Inconclusivo (sem rank) conta como o mais restrito, igual ao decide_vendor. */
export function viraExcecao(escolhido: number | undefined, calculado: number | undefined, maxRank: number): boolean {
  if (escolhido == null) return false;
  return escolhido < (calculado ?? maxRank);
}
