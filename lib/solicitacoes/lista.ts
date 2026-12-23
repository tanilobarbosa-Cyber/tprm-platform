/**
 * Solicitações (UX-17b, páginas 11 e 12 do desenho): abas, escolha da linha aberta e textos curtos.
 * Funções puras, testadas em tests/solicitacoes.test.mjs.
 */

export type AbaSolicitacao = "triar" | "minhas" | "aceitas" | "recusadas";

export type SolicitacaoBase = {
  id: string;
  requester_id: string | null;
  status: string;
  handles_personal_data: boolean | null;
};

/** Abas que a pessoa vê. Quem não é da equipe de risco não tria: começa em "Minhas". */
export function abasDe(staff: boolean): AbaSolicitacao[] {
  return staff ? ["triar", "minhas", "aceitas", "recusadas"] : ["minhas", "aceitas", "recusadas"];
}

export const ABA_LABEL: Record<AbaSolicitacao, string> = {
  triar: "Para triar",
  minhas: "Minhas",
  aceitas: "Aceitas",
  recusadas: "Recusadas",
};

/** Aba pedida na URL, se a pessoa pode ver; senão a primeira. */
export function abaInicial(pedida: string | undefined, staff: boolean): AbaSolicitacao {
  const abas = abasDe(staff);
  return abas.includes(pedida as AbaSolicitacao) ? (pedida as AbaSolicitacao) : abas[0];
}

/**
 * Linhas de cada aba. A RLS já limita: quem não é da equipe só recebe as próprias,
 * então "Aceitas" e "Recusadas" mostram só as dela.
 */
export function daAba<T extends SolicitacaoBase>(lista: T[], aba: AbaSolicitacao, userId: string): T[] {
  switch (aba) {
    case "triar":
      return lista.filter((r) => r.status === "enviada");
    case "minhas":
      return lista.filter((r) => r.requester_id === userId);
    case "aceitas":
      return lista.filter((r) => r.status === "em_avaliacao");
    case "recusadas":
      return lista.filter((r) => r.status === "recusada");
  }
}

/** Linha aberta no painel ao lado: a da URL, se está na aba; senão a primeira. */
export function aberta<T extends { id: string }>(linhas: T[], id: string | undefined): T | undefined {
  return linhas.find((r) => r.id === id) ?? linhas[0];
}

/** "Vai tratar dados pessoais?": nulo é "Não sei" (migração 088). */
export function dadosPessoais(v: boolean | null): "Sim" | "Não" | "Não sei" {
  return v === true ? "Sim" : v === false ? "Não" : "Não sei";
}

/** Do formulário (rádio sim / nao / nao_sei) para a coluna. */
export function dadosPessoaisDoForm(v: unknown): boolean | null {
  return v === "sim" ? true : v === "nao" ? false : null;
}
