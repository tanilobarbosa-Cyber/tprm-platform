/**
 * Início do fornecedor (UX-17i1, página 40): questionário e plano de ação na mesma lista, em ordem de prazo,
 * com o próximo passo no topo. Só arruma o que o banco devolve (vendor_dashboard, migrações 023, 081 e 083).
 */
export type Questionario = {
  id: string;
  name: string;
  status: string;
  due_date: string;
  submitted_at: string | null;
  answered: number;
  total: number;
  /** Devolvido pelo analista (migração 083; vem de 076). */
  returned?: boolean;
  /** Perguntas do complemento aberto (migração 083; vem de 081/082). */
  complement_positions?: number[] | null;
};
export type Acao = {
  id: string;
  title: string;
  due_date: string;
  status: "aberta" | "em_andamento" | "aguardando_validacao" | "concluida";
  evidence_note: string | null;
  submitted_at: string | null;
  validated_at: string | null;
  return_note: string | null;
};
export type Painel = { vendor: string; contact: string; questionnaires: Questionario[]; actions: Acao[] };

export type Pedido = {
  key: string;
  titulo: string;
  detalhe: string;
  prazo: string;
  vencido: boolean;
  /** Voltou do analista (devolvido ou com complemento): ganha selo. */
  voltou: boolean;
  href: string;
  acao: string;
  /** Questionário vencido não aceita resposta: só o analista prorroga. */
  travado: boolean;
  passo: { titulo: string; texto: string };
};
export type Entregue = { key: string; titulo: string; detalhe: string; href: string; acao: string };

const br = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
/** Um espaço só depois de "Corrigir:", venha o título como vier. */
export const tituloAcao = (t: string) => t.replace(/^Corrigir:\s*/i, "Corrigir: ");

/** "em 6 dias", "amanhã", "hoje", "venceu há 2 dias". Datas de calendário (AAAA-MM-DD). */
export function quando(prazo: string, hoje: string): string {
  const n = Math.round((Date.parse(prazo) - Date.parse(hoje)) / 86_400_000);
  if (n === 0) return "hoje";
  if (n === 1) return "amanhã";
  if (n > 1) return `em ${n} dias`;
  return n === -1 ? "venceu ontem" : `venceu há ${-n} dias`;
}

const frasePrazo = (prazo: string, hoje: string) =>
  prazo < hoje ? `O prazo era ${br(prazo)} e ${quando(prazo, hoje)}.` : `O prazo é ${br(prazo)}, ${quando(prazo, hoje)}.`;

export function pedidos(d: Painel, hoje: string): Pedido[] {
  const q = d.questionnaires
    .filter((x) => x.status === "enviado" || x.status === "em_andamento")
    .map((x): Pedido => {
      const n = x.complement_positions?.length ?? 0;
      const vencido = x.due_date < hoje;
      const feito = `${x.answered} de ${x.total} respondidas`;
      const base = { key: `q-${x.id}`, titulo: x.name, prazo: x.due_date, vencido, travado: vencido, href: `/fornecedor/questionario/${x.id}` };
      if (vencido)
        return { ...base, voltou: false, detalhe: `${feito}. O prazo venceu: peça outro ao analista`, acao: "Ver respostas",
          passo: { titulo: `Pedir outro prazo: ${x.name}`, texto: `${frasePrazo(x.due_date, hoje)} Para responder, fale com o analista pelo e-mail do convite.` } };
      if (n > 0) {
        const p = n === 1 ? "1 pergunta" : `${n} perguntas`;
        return { ...base, voltou: true, detalhe: `O analista pediu complemento em ${p}`, acao: "Complementar",
          passo: { titulo: `Complementar ${p}`, texto: `${x.name}. ${frasePrazo(x.due_date, hoje)}` } };
      }
      if (x.returned)
        return { ...base, voltou: true, detalhe: "O analista devolveu para correção", acao: "Corrigir",
          passo: { titulo: "Corrigir o questionário", texto: `${x.name}. ${frasePrazo(x.due_date, hoje)}` } };
      const comecou = x.answered > 0;
      return { ...base, voltou: false, detalhe: feito, acao: comecou ? "Continuar" : "Responder",
        passo: { titulo: comecou ? "Continuar o questionário" : "Responder o questionário",
          texto: `${x.name}. ${comecou ? `Você respondeu ${x.answered} de ${x.total} perguntas` : `São ${x.total} perguntas, e cada resposta é salva sozinha`}. ${frasePrazo(x.due_date, hoje)}` } };
    });
  const a = d.actions
    .filter((x) => x.status === "aberta" || x.status === "em_andamento")
    .map((x): Pedido => ({
      key: `a-${x.id}`, titulo: tituloAcao(x.title), prazo: x.due_date, vencido: x.due_date < hoje, travado: false,
      voltou: Boolean(x.return_note), href: `/fornecedor/acao/${x.id}`, acao: "Enviar evidência",
      detalhe: x.return_note ? "Plano de ação, o analista devolveu a evidência" : "Plano de ação, falta enviar a evidência",
      passo: { titulo: x.return_note ? "Enviar a evidência de novo" : "Enviar a evidência da correção", texto: `${tituloAcao(x.title)}. ${frasePrazo(x.due_date, hoje)}` },
    }));
  return [...q, ...a].sort((x, y) => x.prazo.localeCompare(y.prazo) || x.titulo.localeCompare(y.titulo, "pt-BR"));
}

/** O próximo passo é o que a pessoa consegue fazer com o prazo mais perto; o travado só se não houver outro. */
export function proximo(lista: Pedido[]): Pedido | null {
  return lista.find((p) => !p.travado) ?? lista[0] ?? null;
}

const SITUACAO_Q: Record<string, string> = { respondido: "aguardando a análise", em_revisao: "em análise", concluido: "análise concluída" };

/** O que já foi entregue, do mais novo para o mais antigo. `dia` formata o carimbo no horário de Brasília. */
export function entregues(d: Painel, dia: (v: string) => string): Entregue[] {
  const q = d.questionnaires
    .filter((x) => SITUACAO_Q[x.status])
    .map((x) => ({ em: x.submitted_at ?? "", key: `q-${x.id}`, titulo: x.name, href: `/fornecedor/questionario/${x.id}`, acao: "Ver respostas",
      detalhe: x.submitted_at ? `Enviado em ${dia(x.submitted_at)}, ${SITUACAO_Q[x.status]}` : SITUACAO_Q[x.status].replace(/^./, (c) => c.toUpperCase()) }));
  const a = d.actions
    .filter((x) => x.status === "aguardando_validacao" || x.status === "concluida")
    .map((x) => ({ em: x.validated_at ?? x.submitted_at ?? "", key: `a-${x.id}`, titulo: tituloAcao(x.title), href: `/fornecedor/acao/${x.id}`, acao: "Ver correção",
      detalhe: x.status === "concluida"
        ? `Plano de ação, aprovado${x.validated_at ? ` em ${dia(x.validated_at)}` : ""}`
        : `Plano de ação, evidência enviada${x.submitted_at ? ` em ${dia(x.submitted_at)}` : ""}, em análise. Prazo: ${br(x.due_date)}` }));
  return [...q, ...a].sort((x, y) => y.em.localeCompare(x.em)).map(({ em: _em, ...r }) => r);
}
