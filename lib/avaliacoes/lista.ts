/**
 * Avaliações (UX-17c, página 17 do desenho): "primeiro o que espera por você".
 * Abas, filtros, a ação de cada linha e o CSV. Funções puras, testadas em tests/avaliacoes-lista.test.mjs.
 */

export type AbaAvaliacao = "comigo" | "fornecedor" | "concluidas" | "canceladas";

export const ABAS_AVALIACAO: { id: AbaAvaliacao; label: string }[] = [
  { id: "comigo", label: "Com você" },
  { id: "fornecedor", label: "Com o fornecedor" },
  { id: "concluidas", label: "Concluídas" },
  { id: "canceladas", label: "Canceladas" },
];

/** Status efetivo (com "vencido") para a aba. Rascunho espera a equipe enviar. */
export function abaDaAvaliacao(eff: string): AbaAvaliacao {
  if (eff === "concluido") return "concluidas";
  if (eff === "cancelado") return "canceladas";
  if (eff === "enviado" || eff === "em_andamento" || eff === "vencido") return "fornecedor";
  return "comigo"; // rascunho, respondido, em_revisao
}

export function abaInicialAvaliacao(pedida: string | undefined): AbaAvaliacao {
  return ABAS_AVALIACAO.some((a) => a.id === pedida) ? (pedida as AbaAvaliacao) : "comigo";
}

export type AcaoLinha =
  | { tipo: "link"; label: string; destaque?: boolean }
  | { tipo: "cobrar"; label: "Cobrar" }
  | { tipo: "reenviar"; label: "Reenviar" };

/**
 * Ação da linha. Quem não é da equipe só abre a avaliação.
 * Com o fornecedor: ainda não abriu = Reenviar (convite novo); abriu = Cobrar (lembrete com registro);
 * vencido = Prorrogar (o portal não abre questionário vencido).
 */
export function acaoDaLinha(eff: string, abriu: boolean, staff: boolean): AcaoLinha {
  if (!staff) return { tipo: "link", label: eff === "concluido" ? "Ver resultado" : "Ver" };
  switch (eff) {
    case "rascunho":
      return { tipo: "link", label: "Enviar", destaque: true };
    case "respondido":
    case "em_revisao":
      return { tipo: "link", label: "Revisar", destaque: true };
    case "vencido":
      return { tipo: "link", label: "Prorrogar" };
    case "enviado":
    case "em_andamento":
      return abriu ? { tipo: "cobrar", label: "Cobrar" } : { tipo: "reenviar", label: "Reenviar" };
    case "concluido":
      return { tipo: "link", label: "Ver resultado" };
    default:
      return { tipo: "link", label: "Ver" };
  }
}

/** Filtro de prazo: vencido, até 7 ou até 30 dias. Datas "AAAA-MM-DD". */
export function prazoConfere(filtro: string | undefined, eff: string, due: string, hoje: string): boolean {
  if (!filtro) return true;
  if (filtro === "vencido") return eff === "vencido";
  const dias = Math.round((Date.parse(due) - Date.parse(hoje)) / 86_400_000);
  if (filtro === "7") return dias >= 0 && dias <= 7;
  if (filtro === "30") return dias >= 0 && dias <= 30;
  return true;
}

/** Busca por nome sem acento e sem diferenciar maiúsculas. */
export function nomeConfere(q: string | undefined, nome: string): boolean {
  const n = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return !q?.trim() || n(nome).includes(n(q.trim()));
}

/** CSV com ";" e proteção contra fórmula (mesma regra do CSV de fornecedores). */
export function csvDe(head: string[], linhas: unknown[][]): string {
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [head.map(cell).join(";"), ...linhas.map((l) => l.map(cell).join(";"))].join("\r\n") + "\r\n";
}
