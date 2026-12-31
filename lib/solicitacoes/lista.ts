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

/**
 * Abas que a pessoa vê. Quem não é da equipe de risco não tria: começa em "Minhas".
 * O auditor (só leitura) vê todas as solicitações pela RLS e não faz pedidos: no lugar de
 * "Minhas", a aba das que ainda esperam resposta (item 106).
 */
export function abasDe(staff: boolean, leitura = false): AbaSolicitacao[] {
  if (leitura) return ["triar", "aceitas", "recusadas"];
  return staff ? ["triar", "minhas", "aceitas", "recusadas"] : ["minhas", "aceitas", "recusadas"];
}

export const ABA_LABEL: Record<AbaSolicitacao, string> = {
  triar: "Para triar",
  minhas: "Minhas",
  aceitas: "Aceitas",
  recusadas: "Recusadas",
};

/** Nome da aba: quem só lê não tria, então vê "Sem resposta". */
export function abaLabel(aba: AbaSolicitacao, leitura = false): string {
  return aba === "triar" && leitura ? "Sem resposta" : ABA_LABEL[aba];
}

/** Aba pedida na URL, se a pessoa pode ver; senão a primeira. */
export function abaInicial(pedida: string | undefined, staff: boolean, leitura = false): AbaSolicitacao {
  const abas = abasDe(staff, leitura);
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

/** Perguntas da migração 102, nas palavras de quem pede. Vazio é "Não sei" (nulo no banco). */
export const ACESSO: Record<string, string> = {
  nenhum: "Não vai acessar nada",
  dados: "Só recebe dados nossos",
  logico: "Entra nos nossos sistemas",
};
export const DEPENDENCIA: Record<string, string> = {
  baixa: "Pouco",
  media: "Médio",
  alta: "Muito: parada afeta a operação",
};

/** Resposta de lista fechada: só passa valor conhecido; o resto vira "Não sei" (nulo). */
export function daLista(v: unknown, lista: Record<string, string>): string | null {
  return typeof v === "string" && Object.hasOwn(lista, v) ? v : null;
}

/** Por que a pessoa não pode triar este pedido (R9 e R3), ou null se pode. O banco também recusa. */
export function motivoSemTriagem(papel: string | null, requesterId: string | null, userId: string): string | null {
  if (papel !== "analyst") return "Quem aceita ou recusa a solicitação é o analista.";
  if (requesterId === userId) return "Você fez este pedido. Outro analista precisa fazer a triagem.";
  return null;
}

/**
 * Palavras que costumam indicar dado pessoal no texto do pedido (item 52). Só aviso: a pessoa
 * confere a resposta, e a classificação que vale é a do analista no cadastro do fornecedor.
 */
const SINAIS: [string, RegExp][] = [
  ["CPF", /\bcpfs?\b/],
  ["RG", /\brg\b/],
  ["CNH", /\bcnhs?\b/],
  ["holerite", /\b(holerites?|contracheques?)\b/],
  ["folha de pagamento", /\bfolhas? de pagamento\b/],
  ["salário", /\bsalari(o|os|al|ais)\b/],
  ["currículo", /\bcurriculos?\b/],
  ["prontuário", /\bprontuarios?\b/],
  ["dados de saúde", /\b(dados? de saude|atestados?|exames? medicos?)\b/],
  ["biometria", /\bbiometri(a|as|co|cos|ca|cas)\b/],
  ["data de nascimento", /\bdatas? de nascimento\b/],
  ["dados pessoais", /\bdados? pessoa(l|is)\b/],
  ["dados de clientes ou colaboradores", /\b(dados?|cadastros?|lista) d(e|os|as) (clientes?|colaborador(es)?|funcionarios?|empregados?|candidatos?|pacientes?|titulares)\b/],
];

export function sinaisDeDadoPessoal(...textos: (string | null | undefined)[]): string[] {
  const t = textos
    .filter(Boolean)
    .join(" \n ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return SINAIS.filter(([, re]) => re.test(t)).map(([nome]) => nome);
}
