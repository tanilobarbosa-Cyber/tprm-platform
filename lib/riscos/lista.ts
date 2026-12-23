/**
 * Lista do Registro de riscos, UX-17g6 (página 26 do desenho). Sem regra nova: as abas e a coluna
 * Resposta usam só o que a visão risk_register (025) já traz. "Acima do apetite" é o above_appetite
 * do banco; "aceite que vence" é aceite aprovado com validade nos próximos 30 dias (o mesmo número que
 * o painel já mostrava); aceite vencido ou invalidado sem aceite novo segue a regra da 021.
 * Datas em AAAA-MM-DD, no dia de São Paulo (quem chama passa `hoje` de lib/datas).
 */

export const ABAS_RISCOS = [
  { id: "abertos", label: "Abertos" },
  { id: "acima", label: "Acima do apetite" },
  { id: "aceites", label: "Aceites que vencem" },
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

export function naAba(aba: AbaRiscos, r: RiscoLista, hoje: string): boolean {
  if (aba === "encerrados") return r.status === "encerrado";
  if (r.status === "encerrado") return false;
  if (aba === "acima") return r.above_appetite;
  if (aba === "aceites") return aceiteVenceLogo(r, hoje);
  return true;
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
  if (!r.due_date) return { label: "Definir prazo", destaque: true };
  if (r.response === "tratar") return { label: "Ver plano", destaque: false };
  return { label: "Ver ficha", destaque: false };
}

/** Total acima da tabela (pedido do Tanilo em 22/12): "N riscos, N acima do apetite". */
export function resumo(lista: RiscoLista[]): string {
  const abertos = lista.filter((r) => r.status !== "encerrado");
  const acima = abertos.filter((r) => r.above_appetite).length;
  const n = abertos.length;
  return `${n} ${n === 1 ? "risco aberto" : "riscos abertos"}, ${acima} acima do apetite`;
}
