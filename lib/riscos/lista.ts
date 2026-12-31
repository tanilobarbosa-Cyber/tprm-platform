/**
 * Lista do Registro de riscos, UX-17g6 (página 26 do desenho). Sem regra nova: as abas e a coluna
 * Resposta usam só o que a visão risk_register (025) já traz. "Acima do apetite" é o above_appetite
 * do banco, sem os que têm aceite valendo (mesma conta do RISK-03 e da Início; teste de usabilidade de 24/12/2026); "aceite que vence" é aceite aprovado com validade nos próximos 30 dias (o mesmo número que
 * o painel já mostrava); aceite vencido ou invalidado sem aceite novo segue a regra da 021.
 * UX-17g7 (Tanilo, card de 23/12/2026): quatro cartões clicáveis acima das abas e "aceito N vezes",
 * contado no histórico de risk_acceptances (aceites aprovados, vigentes ou já vencidos/invalidados).
 * Datas em AAAA-MM-DD, no dia de São Paulo (quem chama passa `hoje` de lib/datas).
 */

export const ABAS_RISCOS = [
  { id: "abertos", label: "Abertos" },
  { id: "acima", label: "Acima do apetite" },
  { id: "aceitos", label: "Aceitos" },
  { id: "acao", label: "Pedem ação" },
  { id: "encerrados", label: "Encerrados" },
] as const;
export type AbaRiscos = (typeof ABAS_RISCOS)[number]["id"];

export type RiscoLista = {
  status: "aberto" | "em_tratamento" | "aceito" | "encerrado";
  response: "tratar" | "aceitar" | "evitar" | "transferir";
  risk_owner_id: string | null;
  due_date: string | null;
  vendor_id: string | null;
  acceptance_status: "pendente" | "aprovado" | null;
  acceptance_valid_until: string | null;
  last_closed_acceptance_status: "vencido" | "invalidado" | null;
  above_appetite: boolean;
  next_review_at?: string | null;
  /** Quantas vezes o risco foi aceito com carta (aprovado alguma vez). */
  vezes_aceito?: number;
  /** 111: há ação não cancelada no risco ou num achado ligado. Nulo: a pessoa não pode saber. */
  has_plan?: boolean | null;
};

const dia = (iso: string) => iso.slice(0, 10);

export function emDias(hoje: string, dias: number): string {
  const [a, m, d] = hoje.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

/** Aceite aprovado já vencido, ou vencido/invalidado sem aceite novo (021). */
export function aceiteCaducou(r: RiscoLista, hoje: string): boolean {
  if (r.acceptance_status === "aprovado" && r.acceptance_valid_until) return dia(r.acceptance_valid_until) < hoje;
  return !r.acceptance_status && !!r.last_closed_acceptance_status && r.status === "aberto";
}

export function aceiteVenceLogo(r: RiscoLista, hoje: string): boolean {
  if (r.acceptance_status !== "aprovado" || !r.acceptance_valid_until) return false;
  const v = dia(r.acceptance_valid_until);
  return v >= hoje && v <= emDias(hoje, 30);
}

/** Aceite com carta valendo hoje. */
export function aceiteVigente(r: RiscoLista, hoje: string): boolean {
  return r.acceptance_status === "aprovado" && !!r.acceptance_valid_until && dia(r.acceptance_valid_until) >= hoje;
}

/** Acima do apetite e sem aceite valendo: a conta do RISK-03 (045), da Início e dos Indicadores. */
export function acimaSemAceite(r: RiscoLista, hoje: string): boolean {
  return r.above_appetite && !aceiteVigente(r, hoje);
}

/** Tratamento sem prazo ou com o prazo vencido (item 9). Com aceite pedido ou valendo, quem manda é a validade dele. */
export function semPrazoOuVencido(r: RiscoLista, hoje: string): boolean {
  return !r.acceptance_status && (!r.due_date || dia(r.due_date) < hoje);
}

/** A resposta é tratar e não existe ação nenhuma (item 91). Com aceite pedido ou valendo, não se aplica. */
export function semPlano(r: RiscoLista): boolean {
  return r.status !== "encerrado" && r.response === "tratar" && !r.acceptance_status && r.has_plan === false;
}

/** Pede ação de alguém: sem dono, sem plano, revisão vencida, aceite vencido ou invalidado, tratamento sem prazo ou vencido. */
export function pedeAcao(r: RiscoLista, hoje: string): boolean {
  if (r.status === "encerrado") return false;
  if (!r.risk_owner_id || aceiteCaducou(r, hoje)) return true;
  if (r.next_review_at && dia(r.next_review_at) <= hoje) return true;
  if (semPlano(r)) return true;
  return semPrazoOuVencido(r, hoje);
}

export function naAba(aba: AbaRiscos, r: RiscoLista, hoje: string): boolean {
  if (aba === "encerrados") return r.status === "encerrado";
  if (r.status === "encerrado") return false;
  if (aba === "acima") return acimaSemAceite(r, hoje);
  if (aba === "aceitos") return aceiteVigente(r, hoje);
  if (aba === "acao") return pedeAcao(r, hoje);
  return true;
}

/** Selo da linha: risco aceito de novo (a "exceção perpétua" que a auditoria procura). */
export function seloRenovado(r: RiscoLista): string | null {
  const n = r.vezes_aceito ?? 0;
  return n >= 2 ? `aceito ${n} vezes` : null;
}

export type Cartoes = { abertos: number; acima: number; aceitos: number; renovados: number; vencemLogo: number; acao: number };

export function cartoes(lista: RiscoLista[], hoje: string): Cartoes {
  const abertos = lista.filter((r) => r.status !== "encerrado");
  const aceitos = abertos.filter((r) => aceiteVigente(r, hoje));
  return {
    abertos: abertos.length,
    acima: abertos.filter((r) => acimaSemAceite(r, hoje)).length,
    aceitos: aceitos.length,
    renovados: aceitos.filter((r) => (r.vezes_aceito ?? 0) >= 2).length,
    vencemLogo: aceitos.filter((r) => aceiteVenceLogo(r, hoje)).length,
    acao: abertos.filter((r) => pedeAcao(r, hoje)).length,
  };
}

const RESPOSTA = { tratar: "Tratar", aceitar: "Aceitar", evitar: "Evitar", transferir: "Transferir" } as const;

/** Coluna Resposta: o que foi decidido e até quando. `alerta` = pede ação de alguém. */
export function textoResposta(r: RiscoLista, hoje: string, fmt: (iso: string) => string): { texto: string; alerta: boolean } {
  if (r.status === "encerrado") return { texto: "Encerrado", alerta: false };
  if (r.acceptance_status === "pendente") return { texto: "Aceite pendente de aprovação", alerta: false };
  if (r.acceptance_status === "aprovado" && r.acceptance_valid_until) {
    const v = dia(r.acceptance_valid_until);
    return v < hoje ? { texto: `Aceite vencido em ${fmt(v)}`, alerta: true } : { texto: `Aceitar até ${fmt(v)}`, alerta: false };
  }
  if (aceiteCaducou(r, hoje)) {
    return { texto: r.last_closed_acceptance_status === "vencido" ? "Aceite vencido: revisar" : "Aceite invalidado: revisar", alerta: true };
  }
  const base = RESPOSTA[r.response] ?? r.response;
  if (!r.due_date) return { texto: `${base}, sem prazo`, alerta: true };
  const p = dia(r.due_date);
  return p < hoje ? { texto: `${base}: prazo vencido em ${fmt(p)}`, alerta: true } : { texto: `${base} até ${fmt(p)}`, alerta: false };
}

/** Botão da coluna Próximo passo. Todos abrem a ficha do risco, onde cada ação mora. */
export function proximoPasso(r: RiscoLista, hoje: string): { label: string; destaque: boolean } {
  if (r.status === "encerrado") return { label: "Ver ficha", destaque: false };
  if (!r.risk_owner_id) return { label: "Definir dono", destaque: true };
  if (aceiteCaducou(r, hoje)) return { label: "Revisar aceite", destaque: true };
  if (r.acceptance_status) return { label: "Ver aceite", destaque: false };
  if (semPlano(r)) return { label: "Criar plano", destaque: true };
  // Prazo do risco nasce do achado ou do plano; a revisão não muda o prazo (review_risk, 072). Sem promessa de "Definir".
  if (semPrazoOuVencido(r, hoje)) return { label: "Ver o que falta", destaque: true };
  if (r.response === "tratar") return { label: "Ver plano", destaque: false };
  return { label: "Ver ficha", destaque: false };
}
