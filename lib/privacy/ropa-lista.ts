/**
 * Lista de Operações (ROPA), UX-17g (página 21 do desenho). Sem regra nova: a revisão anual
 * é a do indicador PRIV-07 (operação viva sem revisão em 12 meses; sem revisão conta como
 * vencida) e "falta a triagem" é a do PRIV-02 (operação viva sem triagem de RIPD concluída).
 * Datas em AAAA-MM-DD, no dia de São Paulo (quem chama passa `hoje` de lib/datas).
 */

export const ABAS_ROPA = [
  { id: "todas", label: "Todas" },
  { id: "revisar", label: "Para revisar" },
  { id: "sensivel", label: "Com dado sensível" },
] as const;
export type AbaRopa = (typeof ABAS_ROPA)[number]["id"];

export type OperacaoLista = {
  status: string; // ativa, em_revisao, encerrada
  reviewed_at: string | null;
  has_sensitive: boolean;
  has_children: boolean;
  triagem: "concluida" | "rascunho" | "nenhuma" | null; // null = papel que não lê triagem
};

const viva = (o: { status: string }) => o.status === "ativa" || o.status === "em_revisao";

/** Próxima revisão: 12 meses depois da última (PRIV-07). Sem revisão, não há data. */
export function proximaRevisao(reviewed_at: string | null): string | null {
  if (!reviewed_at) return null;
  const [a, m, d] = reviewed_at.slice(0, 10).split("-").map(Number);
  const alvo = new Date(Date.UTC(a + 1, m - 1, d));
  // 29/02 + 1 ano cai em 01/03 no Date; o fim de fevereiro é o mais próximo do "mesmo dia".
  if (alvo.getUTCMonth() !== m - 1) alvo.setUTCDate(0);
  return alvo.toISOString().slice(0, 10);
}

/** Vencida = viva e sem revisão, ou revisão de 12 meses atrás ou mais (mesma conta do PRIV-07). */
export function revisaoVencida(o: Pick<OperacaoLista, "status" | "reviewed_at">, hoje: string): boolean {
  if (!viva(o)) return false;
  const p = proximaRevisao(o.reviewed_at);
  return p === null || p <= hoje;
}

export function diasDesde(data: string, hoje: string): number {
  return Math.round((Date.parse(hoje) - Date.parse(data.slice(0, 10))) / 86_400_000);
}

export function faltaTriagem(o: Pick<OperacaoLista, "status" | "triagem">): boolean {
  return viva(o) && (o.triagem === "nenhuma" || o.triagem === "rascunho");
}

export function naAba(aba: AbaRopa, o: OperacaoLista, hoje: string): boolean {
  if (aba === "revisar") return revisaoVencida(o, hoje);
  if (aba === "sensivel") return o.has_sensitive || o.has_children;
  return true;
}

/** Texto da coluna Revisão, em destaque quando pede ação. */
export function textoRevisao(o: OperacaoLista, hoje: string, fmt: (iso: string) => string): { texto: string; alerta: boolean } {
  if (o.status === "encerrada") return { texto: "Encerrada", alerta: false };
  if (faltaTriagem(o)) return { texto: o.triagem === "rascunho" ? "Triagem em rascunho" : "Falta a triagem de RIPD", alerta: true };
  const p = proximaRevisao(o.reviewed_at);
  if (p === null) return { texto: "Nunca revisada", alerta: true };
  if (p <= hoje) {
    const n = diasDesde(p, hoje);
    return { texto: n === 0 ? "Vence hoje" : `Venceu há ${n} ${n === 1 ? "dia" : "dias"}`, alerta: true };
  }
  return { texto: fmt(p), alerta: false };
}

/** Botão da linha: a triagem vem antes da revisão; quem não pode agir só abre. */
export function acaoDaLinha(
  o: OperacaoLista,
  hoje: string,
  pode: { editar: boolean; triagem: boolean },
): { rotulo: string; ancora: string } {
  if (pode.triagem && faltaTriagem(o)) return { rotulo: o.triagem === "rascunho" ? "Continuar triagem" : "Fazer triagem", ancora: "#ripd" };
  if (pode.editar && revisaoVencida(o, hoje)) return { rotulo: "Revisar", ancora: "#editar" };
  return { rotulo: "Abrir", ancora: "" };
}
