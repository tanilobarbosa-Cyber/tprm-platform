/**
 * Início por papel (UX-6, item 17 da revisão de UX, página 3 do desenho).
 *
 * Regras puras da tela, sem banco: texto do prazo, ordem das tarefas e a frase do topo.
 * Quem busca as tarefas é lib/inicio/carregar.ts, sempre com a sessão da pessoa, então o RLS
 * decide o que aparece. Esta lista só organiza; esconder não é controle.
 */
// Mesma regra de lib/plural.ts, repetida aqui porque o teste (node --test) importa este arquivo
// sem o atalho "@/" do Next.
function plural(n: number, um: string, varios: string): string {
  return `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;
}

export type Modulo = "vendors" | "privacy" | "risk";

export const MODULO_LABEL: Record<Modulo, string> = {
  vendors: "Terceiros",
  privacy: "Privacidade",
  risk: "Riscos",
};

export type Tarefa = {
  /** Chave estável para a lista (tipo + id do registro). */
  key: string;
  titulo: string;
  /** Linha de baixo: fornecedor, código, contagem. */
  detalhe: string;
  modulo: Modulo;
  /** Data do calendário (AAAA-MM-DD) ou null quando o fluxo não tem prazo. */
  prazo: string | null;
  /** Verbo do botão: Validar, Revisar, Decidir, Continuar, Assinar. */
  acao: string;
  href: string;
};

export type Aguardando = {
  key: string;
  titulo: string;
  /** "Com o CISO desde ontem", "Com o fornecedor, vence em 6 dias". */
  situacao: string;
  href: string;
};

/** Diferença em dias entre duas datas do calendário (AAAA-MM-DD), sem fuso. */
export function diasEntre(de: string, ate: string): number {
  const a = Date.UTC(+de.slice(0, 4), +de.slice(5, 7) - 1, +de.slice(8, 10));
  const b = Date.UTC(+ate.slice(0, 4), +ate.slice(5, 7) - 1, +ate.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

/** "Venceu há 3 dias", "Venceu ontem", "Hoje", "Amanhã", "Em 5 dias", "Sem prazo". */
export function prazoTexto(prazo: string | null, hoje: string): string {
  if (!prazo) return "Sem prazo";
  const d = diasEntre(hoje, prazo);
  if (d === 0) return "Hoje";
  if (d === 1) return "Amanhã";
  if (d === -1) return "Venceu ontem";
  if (d < 0) return `Venceu há ${plural(-d, "dia", "dias")}`;
  return `Em ${plural(d, "dia", "dias")}`;
}

export const vencida = (t: Pick<Tarefa, "prazo">, hoje: string) => !!t.prazo && t.prazo < hoje;

/** Prazo mais perto primeiro (vencidas no topo); sem prazo no fim; empate pelo título. */
export function ordenar(tarefas: Tarefa[]): Tarefa[] {
  return [...tarefas].sort((a, b) => {
    if (a.prazo !== b.prazo) {
      if (!a.prazo) return 1;
      if (!b.prazo) return -1;
      return a.prazo < b.prazo ? -1 : 1;
    }
    return a.titulo.localeCompare(b.titulo, "pt-BR");
  });
}

/** Frase do topo: "Você tem 5 tarefas. Uma está vencida." */
export function resumo(tarefas: Tarefa[], hoje: string): string {
  if (tarefas.length === 0) return "Nenhuma tarefa com você agora.";
  const v = tarefas.filter((t) => vencida(t, hoje)).length;
  const total = `Você tem ${plural(tarefas.length, "tarefa", "tarefas")}.`;
  if (v === 0) return total;
  if (v === 1) return `${total} Uma está vencida.`;
  return `${total} ${v.toLocaleString("pt-BR")} estão vencidas.`;
}

/** "desde hoje", "desde ontem", "há 4 dias" para o que espera outra pessoa. */
export function desde(dia: string, hoje: string): string {
  const d = diasEntre(dia, hoje);
  if (d <= 0) return "desde hoje";
  if (d === 1) return "desde ontem";
  return `há ${plural(d, "dia", "dias")}`;
}
