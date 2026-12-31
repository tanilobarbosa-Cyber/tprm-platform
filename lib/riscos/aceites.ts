/**
 * Aceites de risco, UX-17g8 (página 28 do desenho). Sem regra nova: quem pode assinar vem de
 * my_pending_approvals (banco: papel, dono do risco e segregação de funções). Aqui só se decide
 * em que aba cada aceite aparece. Datas em AAAA-MM-DD, no dia de São Paulo (`hoje` de lib/datas).
 */

export const ABAS_ACEITES = [
  { id: "espera", label: "Esperando você" },
  { id: "vigentes", label: "Vigentes" },
  { id: "vencem", label: "Vencem em 30 dias" },
  { id: "historico", label: "Histórico" },
] as const;
export type AbaAceites = (typeof ABAS_ACEITES)[number]["id"];

export type AceiteLista = {
  id: string;
  status: "pendente" | "aprovado" | "rejeitado" | "vencido" | "invalidado";
  valid_until: string;
};

export function emDias(hoje: string, dias: number): string {
  const [a, m, d] = hoje.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

/** Aprovado e ainda dentro da validade (o vencido que a rotina ainda não fechou vai para o Histórico). */
export function vigente(a: AceiteLista, hoje: string): boolean {
  return a.status === "aprovado" && a.valid_until.slice(0, 10) >= hoje;
}

/** Vigente que vence nos próximos 30 dias, inclusive hoje (mesma janela do aviso da 086). */
export function venceLogo(a: AceiteLista, hoje: string): boolean {
  return vigente(a, hoje) && a.valid_until.slice(0, 10) <= emDias(hoje, 30);
}

/**
 * Abas em que o aceite aparece. "Esperando você" mostra todo pedido pendente (quem não assina
 * acompanha), e o contador conta só os que esperam a assinatura desta pessoa.
 */
export function abasDoAceite(a: AceiteLista, hoje: string): AbaAceites[] {
  if (a.status === "pendente") return ["espera"];
  if (vigente(a, hoje)) return venceLogo(a, hoje) ? ["vigentes", "vencem"] : ["vigentes"];
  return ["historico"];
}

export function contar(lista: AceiteLista[], hoje: string, naFila: Set<string>): Record<AbaAceites, number> {
  const c: Record<AbaAceites, number> = { espera: 0, vigentes: 0, vencem: 0, historico: 0 };
  for (const a of lista) {
    for (const aba of abasDoAceite(a, hoje)) if (aba !== "espera") c[aba]++;
  }
  c.espera = lista.filter((a) => a.status === "pendente" && naFila.has(a.id)).length;
  return c;
}

export const SITUACAO_ACEITE: Record<AceiteLista["status"], string> = {
  pendente: "Esperando assinatura",
  aprovado: "Aprovado",
  rejeitado: "Recusado",
  vencido: "Vencido",
  invalidado: "Invalidado (o risco mudou)",
};

/** 101 (item 75): o aceite vale além do prazo de tratamento do risco. Datas do calendário, "AAAA-MM-DD". */
export function passaDoPrazo(validade: string | null, prazo: string | null): boolean {
  return !!validade && !!prazo && validade.slice(0, 10) > prazo.slice(0, 10);
}

/** 103 (R10): o aceite espera o parecer escrito do CISO antes da aprovação do comitê. */
export function esperaParecer(a: { status: string; valid_until: string; needs_ciso_opinion: boolean }, temParecer: boolean, hoje: string): boolean {
  return a.status === "pendente" && a.needs_ciso_opinion && !temParecer && a.valid_until.slice(0, 10) >= hoje;
}

export type RecusaDeAceite = {
  decided_at: string | null;
  risco: { status: string; last_reviewed_at: string | null; acoes: string[]; aceites: string[] };
};

/**
 * 103 (item 73): o aceite foi recusado e nada aconteceu com o risco depois. Sai da lista quando o risco
 * fecha, é revisado, recebe uma ação ou um pedido novo de aceite. `acoes` e `aceites` são datas de criação.
 */
export function recusaParada(r: RecusaDeAceite): boolean {
  if (!r.decided_at || r.risco.status === "encerrado" || r.risco.status === "aceito") return false;
  const depois = (d: string | null) => !!d && Date.parse(d) > Date.parse(r.decided_at!);
  return !depois(r.risco.last_reviewed_at) && !r.risco.acoes.some(depois) && !r.risco.aceites.some(depois);
}
