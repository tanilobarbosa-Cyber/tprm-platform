/**
 * Tela Decisões (UX-8, item 19; página 4 do desenho): tudo o que foi decidido sobre fornecedores
 * e o que espera aprovação, num lugar só.
 *
 * Regra pura, sem banco, para o teste (tests/decisoes.test.mjs) ler direto no Node. O espelho de
 * quem aprova segue o approve_vendor_decision (100): só CISO ou comitê, comitê quando o fornecedor
 * é crítico (hoje ou quando pediram), nunca quem decidiu. A tela só escolhe o que mostrar; quem barra é o banco.
 */

export type LinhaDecisao = {
  id: string;
  vendor_id: string;
  vendor_name: string;
  is_critical: boolean;
  tier: number | null;
  assessment_id: string;
  status: string;
  verdict: string;
  computed_verdict: string;
  is_exception: boolean;
  decided_by: string;
  decided_at: string;
  valid_until: string | null;
  exception_valid_until: string | null;
  approval_reasons?: string[] | null;
};

/** Só o comitê assina: fornecedor crítico hoje ou quando a decisão foi pedida (R3, migração 100). */
export function soComite(d: { is_critical?: boolean | null; approval_reasons?: string[] | null }): boolean {
  return !!d.is_critical || !!d.approval_reasons?.includes("critico");
}

export const JANELA_VENCIMENTO = 60;

/** Quem pode aprovar esta exceção agora (o banco confere de novo). */
export function podeAprovar(d: Pick<LinhaDecisao, "status" | "decided_by" | "is_critical" | "approval_reasons">, role: string | null, userId: string): boolean {
  if (d.status !== "pendente") return false;
  if (role !== "ciso" && role !== "committee") return false;
  if (d.decided_by === userId) return false;
  return !soComite(d) || role === "committee";
}

/** Com quem a exceção está, para quem não pode aprovar. */
export function comQuem(d: Pick<LinhaDecisao, "decided_by" | "is_critical" | "approval_reasons">, userId: string): string {
  if (d.decided_by === userId) return "Você pediu; com " + (soComite(d) ? "o comitê" : "o CISO ou o comitê");
  return "Com " + (soComite(d) ? "o comitê" : "o CISO ou o comitê");
}

/** Validade que vale: a menor entre a da decisão e a da exceção. */
export function venceEm(d: Pick<LinhaDecisao, "valid_until" | "exception_valid_until">): string | null {
  const datas = [d.valid_until, d.exception_valid_until].filter((x): x is string => !!x).sort();
  return datas[0] ?? null;
}

/** Dias de calendário entre duas datas "AAAA-MM-DD" (b - a). */
export function dias(a: string, b: string): number {
  return Math.round((Date.parse(b.slice(0, 10) + "T12:00:00Z") - Date.parse(a.slice(0, 10) + "T12:00:00Z")) / 86_400_000);
}

/** "Desde hoje", "Desde ontem", "Há 3 dias". `desdeDia` é o dia (em Brasília) do pedido. */
export function haQuanto(desdeDia: string, hoje: string): string {
  const n = dias(desdeDia, hoje);
  if (n <= 0) return "Desde hoje";
  if (n === 1) return "Desde ontem";
  return `Há ${n.toLocaleString("pt-BR")} dias`;
}

export type Grupos<T extends LinhaDecisao = LinhaDecisao> = {
  /** Para quem aprova: as que ele pode aprovar. Para os outros: todas as pendentes. */
  esperando: T[];
  /** Pendentes que estão com outra pessoa (só aparece para quem aprova). */
  comOutros: T[];
  vigentes: T[];
  vencem: T[];
  historico: T[];
};

export function agrupar<T extends LinhaDecisao>(linhas: T[], role: string | null, userId: string, hoje: string): Grupos<T> {
  const aprova = role === "ciso" || role === "committee";
  const pendentes = linhas.filter((d) => d.status === "pendente").sort((a, b) => a.decided_at.localeCompare(b.decided_at));
  const vigentes = linhas
    .filter((d) => d.status === "vigente")
    .sort((a, b) => (venceEm(a) ?? "9999").localeCompare(venceEm(b) ?? "9999") || a.vendor_name.localeCompare(b.vendor_name, "pt-BR"));
  return {
    esperando: aprova ? pendentes.filter((d) => podeAprovar(d, role, userId)) : pendentes,
    comOutros: aprova ? pendentes.filter((d) => !podeAprovar(d, role, userId)) : [],
    vigentes,
    vencem: vigentes.filter((d) => {
      const v = venceEm(d);
      return !!v && dias(hoje, v) <= JANELA_VENCIMENTO;
    }),
    historico: linhas
      .filter((d) => d.status !== "pendente" && d.status !== "vigente")
      .sort((a, b) => b.decided_at.localeCompare(a.decided_at)),
  };
}

/** "Vence em 12 dias", "Vence hoje", "Venceu há 2 dias". */
export function prazoVencimento(vence: string, hoje: string): string {
  const n = dias(hoje, vence);
  if (n < 0) return n === -1 ? "Venceu ontem" : `Venceu há ${(-n).toLocaleString("pt-BR")} dias`;
  if (n === 0) return "Vence hoje";
  if (n === 1) return "Vence amanhã";
  return `Vence em ${n.toLocaleString("pt-BR")} dias`;
}
