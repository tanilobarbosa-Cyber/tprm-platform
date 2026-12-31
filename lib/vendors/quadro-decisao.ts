/**
 * Decisão, exceção e assinatura (migração 099, regra R2). Regra pura, sem banco, para o teste
 * (tests/quadro-decisao.test.mjs). Espelha o decide_vendor e o approve_vendor_decision: a tela só
 * explica o que vai acontecer; quem barra é o banco.
 */
import type { CausaValidade } from "@/lib/vendors/decision-sheet";
import type { RiskLevel } from "@/lib/vendors/labels";

/** decision_context: o mesmo formato vai para a foto da decisão. */
export type QuadroDecisao = {
  risks_above: { id: string; title: string; category: string; residual: number; limit: number; status: string; accepted_until: string | null }[];
  findings: { id: string; code: string | null; title: string; severity: RiskLevel; is_blocker: boolean; status: string; due_date: string; current: boolean; actions: number }[];
  conflicts: { code: string; activities: number }[];
  refusals: { id: string; verdict: string; at: string | null; name: string | null; role: string | null; note: string | null }[];
  /** 101: datas que limitam a validade (decision_validity). Ausente em foto anterior à 101. */
  validity?: Validade;
  /** 101: risco de concentração dentro do limite, mas sem o plano de saída que o limite pede. */
  exit_gaps?: { id: string; title: string; residual: number; limit: number }[];
  /** 106: riscos abertos das operações (ROPA) em que o fornecedor participa. Só avisa; a alçada não muda. */
  privacy_risks?: RiscoPrivacidade[];
  /** 106: fornecedor com dado pessoal e sem papel no tratamento: o decide_vendor recusa. Só no quadro de agora. */
  role_missing?: boolean;
};

export type RiscoPrivacidade = { id: string; activity: string; category: string; residual: number; limit: number | null; above: boolean; status: string; due: string | null; accepted_until: string | null };

export type Validade = { cycle: string | null; plan: string | null; acceptance: string | null };
/** Mesma conta do decision_activate (101): vale a data que chega primeiro; no empate, a causa mais específica. */
export function validadePrevista(v: Validade, e: { exigePlano: boolean; vetado: boolean; excecaoAte?: string | null }, hoje: string): { ate: string; causa: CausaValidade } | null {
  const datas = (
    [
      ["excecao", e.excecaoAte],
      ["plano", e.exigePlano ? v.plan : null],
      ["aceite", e.vetado ? null : v.acceptance],
      ["ciclo", v.cycle],
    ] as [CausaValidade, string | null | undefined][]
  ).filter((x): x is [CausaValidade, string] => !!x[1]);
  if (datas.length === 0) return null;
  const [causa, ate] = datas.reduce((a, b) => (b[1] < a[1] ? b : a));
  return { ate: ate < hoje ? hoje : ate, causa };
}

export const QUADRO_VAZIO: QuadroDecisao = { risks_above: [], findings: [], conflicts: [], refusals: [] };

/** O quadro guardado na foto; null em decisão anterior à 099. */
export function quadroDaFoto(s: Record<string, unknown>): QuadroDecisao | null {
  if (!Array.isArray(s.vendor_findings)) return null;
  return {
    risks_above: (s.risks_above ?? []) as QuadroDecisao["risks_above"],
    findings: s.vendor_findings as QuadroDecisao["findings"],
    conflicts: (s.conflicts ?? []) as QuadroDecisao["conflicts"],
    refusals: (s.previous_refusals ?? []) as QuadroDecisao["refusals"],
    validity: s.validity as QuadroDecisao["validity"],
    exit_gaps: s.exit_gaps as QuadroDecisao["exit_gaps"],
    privacy_risks: s.privacy_risks as QuadroDecisao["privacy_risks"],
  };
}

export type Motivo = "veredito" | "risco_acima" | "tier1" | "critico";

export const MOTIVO_TEXTO: Record<Motivo, string> = {
  veredito: "é mais brando que o calculado",
  risco_acima: "há risco aberto acima do limite",
  tier1: "o fornecedor é Tier 1",
  critico: "o fornecedor é crítico",
};

/** Por que a decisão pede outra pessoa. Vetar não pede: é a decisão que protege. */
export function motivos(e: { veredito: string; maisBrando: boolean; riscosAcima: number; tier: number | null; critico: boolean }): Motivo[] {
  if (e.veredito === "vetado") return [];
  const m: Motivo[] = [];
  if (e.maisBrando) m.push("veredito");
  if (e.riscosAcima > 0) m.push("risco_acima");
  if (e.tier === 1) m.push("tier1");
  if (e.critico) m.push("critico");
  return m;
}

export function ehExcecao(m: readonly string[]): boolean {
  return m.includes("veredito") || m.includes("risco_acima");
}

/** "é mais brando que o calculado e o fornecedor é Tier 1". */
export function motivosTexto(m: readonly string[]): string {
  const t = m.map((x) => MOTIVO_TEXTO[x as Motivo] ?? x);
  return t.length < 2 ? (t[0] ?? "") : `${t.slice(0, -1).join(", ")} e ${t[t.length - 1]}`;
}

export function conflitoTexto(c: { code: string; activities: number }): string {
  const ops = c.activities === 1 ? "1 operação" : `${c.activities} operações`;
  switch (c.code) {
    case "transferencia_ropa_sim":
      return `O fornecedor respondeu que não há transferência internacional, mas a ROPA registra transferência em ${ops} com ele.`;
    case "transferencia_ropa_nao":
      return `O fornecedor respondeu que há transferência internacional, mas a ROPA não registra transferência em ${ops} com ele.`;
    case "sem_dado_pessoal_na_ropa":
      return `O cadastro diz que ele não trata dado pessoal, mas a ROPA liga ${ops} a ele.`;
    default:
      return "Há uma resposta que não bate com os registros.";
  }
}

export function situacaoDoRisco(r: { status: string; accepted_until: string | null }, fmt: (d: string) => string): string {
  if (r.accepted_until) return `Aceito até ${fmt(r.accepted_until)}.`;
  return r.status === "em_tratamento" ? "Em tratamento." : "Sem aceite em vigor.";
}

/**
 * Selo do veredito. Só decisão que valeu mostra a cor do veredito: pedido ou recusa em verde
 * "Aprovado" diria o contrário do que aconteceu.
 */
export function seloVeredito(status: string, label: string): { texto: string; neutro: boolean } {
  if (status === "recusada") return { texto: `Pedido recusado: ${label}`, neutro: true };
  if (status === "pendente") return { texto: `Pedido: ${label}`, neutro: true };
  return { texto: label, neutro: false };
}
